<template>
	<view class="atlas-window" :style="{ '--accent': theme.accent, '--halo': theme.accent+'30' }">
		<!-- #ifndef H5 -->
		<map id="atlas" class="map" :latitude="startPoint.latitude" :longitude="startPoint.longitude" :scale="startZoom"
			:enable-rotate="false" :enable-overlooking="false" :enable-poi="false"
			:markers="markers" :polyline="lines" @regionchange="regionChanged"
			@markertap="markerTap" @labeltap="markerTap" @callouttap="markerTap" @tap="mapTap" />
		<!-- #endif -->
		<!-- #ifdef H5 -->
		<view class="map sketch"
			@mousedown="begin($event)" @mousemove="drag($event)" @mouseup="end" @mouseleave="end"
			@touchstart="begin($event.touches[0])" @touchmove.stop.prevent="drag($event.touches[0])"
			@touchend="end" @touchcancel="end" @wheel.prevent="zoom($event.deltaY < 0 ? 1 : -1)">
			<view class="range" :style="{left:rings.x+'px',top:rings.y+'px'}">
				<view v-for="ring in rings.bands" :key="ring.size" class="band" :style="{width:ring.size+'px',height:ring.size+'px'}">
					<text v-if="ring.label">{{ ring.label }}</text>
				</view>
			</view>
			<view class="compass">N<view /></view>
			<view v-for="(line,i) in segments" :key="i" class="segment" :style="line" />
			<button hover-class="none" v-for="pin in numbered" :key="pin.id" class="pin" :class="{ active: pin.active, group: pin.members.length > 1 }"
				:style="{ left: pin.x + 'px', top: pin.y + 'px' }"
				:aria-label="pin.members.length > 1 ? '展开 ' + pin.members.length + ' 个地点' : pin.members[0].spot.place.name"
				@click.stop="activate(pin.id)">
				<text class="badge" :class="{ dot: !pin.text }">{{ pin.text }}</text>
			</button>
			<text class="caption">直线距离示意</text>
		</view>
		<route-labels v-if="route.length" :labels="labels" :arrows="arrows" @select="activate" />
		<view v-if="!route.length" class="annotations">
			<view v-for="label in places.labels" :key="label.id" class="leader" :class="{ focused:label.active }" :style="{
				left: label.x+'px', top: label.y+'px', width: label.length+'px', transform: 'rotate('+label.angle+'rad)'
			}" />
			<view v-for="dot in places.dots" :key="dot.id" class="dot" :class="{ focused: dot.active, planned: !!dot.number }"
				:style="{ left: dot.x+'px', top: dot.y+'px', backgroundColor: dot.active || dot.number ? theme.accent : '#4785bb' }"
				@click.stop="selectPlace(dot.id)">{{ dot.number || '' }}</view>
			<button v-for="tag in places.labels" :key="tag.id" class="place-label" hover-class="none"
				:class="{ rich:tag.rich, highlight:tag.highlight, focused:tag.active }" :aria-pressed="tag.active" :aria-label="tag.title"
				:style="{ left:tag.rect.x+'px', top:tag.rect.y+'px', width:tag.rect.width+'px', height:tag.rect.height+'px' }"
				@click.stop="selectPlace(tag.id)">
				<view v-if="tag.pointer" class="pointer" :style="{ left:tag.offset+'px' }" />
				<image class="mark" mode="aspectFit" :src="'/subpackages/travel/static/pin-' + tag.icon + '.png'" />
				<view class="label-copy">
					<view class="label-title">{{ tag.title }}</view>
					<view v-if="tag.subtitle" class="subtitle">{{ tag.subtitle }}</view>
				</view>
			</button>
		</view>
		<!-- #endif -->
		<view class="tools" :class="{ compact: frame.height - inset < 268 }">
			<button class="wish" hover-class="none" :aria-selected="saved" @click.stop="emit('toggleSaved')">
				<hako-icon :name="saved ? 'bookmarkOn' : 'bookmark'" :size="19" :color="saved ? theme.accent : '#344156'" />
				<text>{{ saved ? '全部' : '想去' }}</text>
			</button>
			<button hover-class="none" aria-label="定位到我的位置" @click.stop="locateMe">
				<hako-icon name="pin" :size="20" :color="userLocation ? theme.accent : '#71717a'" />
			</button>
			<button hover-class="none" aria-label="复位地图视野" @click.stop="reset">
				<hako-icon name="overview" :size="22" :color="theme.accent" />
			</button>
			<button hover-class="none" aria-label="放大地图" :disabled="frame.zoom >= maxZoom" @click.stop="zoom(1)"><hako-icon name="add" /></button>
			<button hover-class="none" aria-label="缩小地图" :disabled="frame.zoom <= 5" @click.stop="zoom(-1)"><hako-icon name="minus" /></button>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { computed, getCurrentInstance, onMounted, onUnmounted, ref, watch, type PropType } from 'vue'
	import { chooseOverlapping } from './actions'
	import RouteLabels from './route-labels.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import type { Spot } from './atlas'
	import type { Point } from './api'
	import { type RoutePlan } from './qqmap'
	import { centered, corners, districtView, directionArrows, stationLabels, fit, fitPoints, fromRegion, mapMarkers, placeMarkers, placePins, routePins, maxZoom, screenPoint, type Frame } from './atlas-geometry'

	const props = defineProps({
		center: { type: Object as PropType<Point>, required: true },
		spots: { type: Array as PropType<Spot[]>, required: true },
		selected: { type: Number, required: true },
		chosen: { type: Array as PropType<number[]>, required: true },
		route: { type: Array as PropType<Spot[]>, required: true },
		routePlan: { type: Object as PropType<RoutePlan>, default: undefined },
		userLocation: { type: Object as PropType<Point | null>, default: null },
		fitKey: { type: Number, required: true },
		panel: { type:String, required:true },
		inset: { type:Number, required:true },
		saved: Boolean
	})
	const emit = defineEmits<{ select: [id: number]; toggleSaved: []; locate: [] }>()
	const { theme } = useTheme()
	const owner = getCurrentInstance()?.proxy
	// 从全城搜索进入时，原生底图首次挂载就使用目标坐标，避免初始化覆盖 includePoints。
	const initial = props.spots.find(spot => spot.id === props.selected)
	const startPoint = initial?.place ?? props.center
	const startSize = { width:390, height:360 }
	const startZoom = initial ? districtView(startSize,props.spots,startPoint)?.zoom ?? 14 : 12
	const frame = ref(centered(startSize,startPoint,startZoom))
	const visible = computed(() => props.route.length ? props.route : props.spots)
	const pins = computed(() => routePins(frame.value,props.route,props.selected))
	// #ifdef H5
	const stations = computed(()=>pins.value.map(({id,x,y,name,text,members})=>({
		id,x,y,name,number:text,color:theme.value.accent,photo:members[0].spot.photo
	})))
	const labels = computed(()=>stationLabels(frame.value,stations.value,[props.route.map(s=>s.place)],props.inset))
	const numbered = computed(()=>pins.value.filter(p=>!labels.value.some(l=>l.id===p.id)))
	const arrows = computed(()=>directionArrows(frame.value,[{points:props.route.map(s=>s.place),color:theme.value.accent}],labels.value))
	const places = computed(() => placePins(frame.value,props.spots,props.selected,props.inset,props.chosen))
	// #endif
	let zoomTimer: ReturnType<typeof setTimeout>
	let pendingZoom: number | undefined
	function cancelZoom() {
		clearTimeout(zoomTimer)
		pendingZoom = undefined
	}
	function zoom(step: number) {
		// 连续点按只做一次原生镜头动画，避免旧的视野回调打断下一次缩放。
		pendingZoom = Math.max(5, Math.min(maxZoom, Math.round(pendingZoom ?? frame.value.zoom) + step))
		clearTimeout(zoomTimer)
		zoomTimer = setTimeout(() => {
			const view = frame.value
			const zoom = pendingZoom
			if (zoom === undefined) return
			const spot = visible.value.find(s => s.id === props.selected)
			if (spot) return show(centered(view, spot.place, zoom))
			const offset = (props.inset - 20) / 2
			const y = view.y + offset * (2**-view.zoom - 2**-zoom)
			move({ ...view, y, zoom })
		}, 90)
	}
	function selectPlace(id: number) {
		if (id === props.selected) return focus()
		if (Date.now() >= ignoreTapUntil) emit('select',id)
	}
	let mounted = false
	let ignoreTapUntil = 0

	function move(next: Frame) {
		cancelZoom()
		frame.value = next
		// #ifndef H5
		// 只有用户操作或外部指令改变原生地图。regionchange 只读取视野，不回写中心或缩放。
		const request = ++moveVersion
		regionVersion++
		target = next
		clearTimeout(regionTimer)
		context.includePoints({
			// 原生地图会向下取整；留少量余量，避免边界误差导致缩小两级。
			points: corners({ ...next, zoom:next.zoom + .12 }), padding: [0,0,0,0],
			complete() { if (request === moveVersion) readRegion() }
		})
		// #endif
	}
	// 搜索栏覆盖地图上缘，将目标精准放在可见区域 [inset, height - 20] 的垂直正中。
	function show(next:Frame) {
		const visibleCenter = (props.inset + Math.max(props.inset + 40, next.height - 20)) / 2
		const shift = visibleCenter - next.height / 2
		next.y -= shift / 2**next.zoom
		move(next)
	}
	function reset() {
		const size = { width:frame.value.width, height:Math.max(90,frame.value.height-props.inset-24) }
		const extra = props.routePlan?.points?.length ? props.routePlan.points : []
		const fitted = extra.length
			? fitPoints(size, [...visible.value.map(s => s.place), ...extra], props.center)
			: fit(size, visible.value, props.center)
		show({ ...fitted, height:frame.value.height })
	}
	let followLocation = false
	watch(() => props.userLocation, point => {
		if (point && followLocation) locateMe()
	})
	function locateMe() {
		followLocation = !props.userLocation
		if (props.userLocation) {
			show(centered(frame.value, props.userLocation, Math.max(14, frame.value.zoom)))
		} else {
			emit('locate')
		}
	}
	function mapTap() {
		if (props.selected && Date.now() >= ignoreTapUntil) emit('select', 0)
	}
	function focus() {
		const spot = visible.value.find(s => s.id === props.selected)
		if (!spot) return
		const local = districtView(frame.value,visible.value,spot.place)
		show(centered(frame.value,spot.place,Math.max(local?.zoom ?? 14,frame.value.zoom)))
	}
	function activate(id: number) {
		if (Date.now() < ignoreTapUntil) return
		const pin = pins.value.find(p => p.id === id)
		if (!pin) return
		if (pin.members.length === 1) return emit('select',id)
		const items = pin.members.map(m => m.spot)
		const area = fit(frame.value,items,props.center)
		if (frame.value.zoom >= maxZoom - .5) return chooseOverlapping(
			items.map(s=>({ id:s.id, name:s.place.name })),selectPlace
		)
		area.zoom = Math.min(maxZoom, Math.max(frame.value.zoom + 1,area.zoom))
		move(area)
	}

	let beforeFocus: Frame | undefined
	let measurement = 0
	function measure(action: 'start' | 'focus' | 'fit' | 'resize' | 'restore') {
		const key = ++measurement
		uni.createSelectorQuery().in(owner).select('.atlas-window').boundingClientRect(rect => {
			if (!mounted || measurement !== key || !rect || Array.isArray(rect) || !rect.width || !rect.height) return
			frame.value = { ...frame.value, width: rect.width, height: rect.height }
			if (action === 'focus' || (action === 'start' && props.selected)) {
				if (action === 'start') {
					beforeFocus = districtView(frame.value,props.spots,props.center) ?? centered(frame.value,props.center)
				}
				focus()
			} else if (action === 'restore' && beforeFocus) {
				move({ ...beforeFocus, width:rect.width, height:rect.height })
				beforeFocus = undefined
			} else if (props.route.length || (action === 'fit' && props.spots.length < 10)) reset()
			else if (action === 'start' || action === 'fit') {
				// 街区地图比城市范围小得多；偏离目录中心的地图也需要首屏可见。
				const bounds = fit(frame.value,props.spots,props.center)
				const local = districtView(frame.value,props.spots,props.center)
				if (local) show(local)
				else if (action === 'fit' || bounds.zoom > 13 || !visible.value.some(spot => {
					const { x,y } = screenPoint(frame.value,spot.place)
					return x > 0 && x < frame.value.width && y > props.inset && y < frame.value.height
				})) reset()
				else show({ ...frame.value })
			}
			// #ifndef H5
			else readRegion()
			// #endif
		}).exec()
	}
	onMounted(() => {
		mounted = true
		// #ifndef H5
		context = uni.createMapContext('atlas',owner)
		// #endif
		measure('start')
	})
	onUnmounted(() => {
		mounted = false
		cancelZoom()
		// #ifndef H5
		clearTimeout(regionTimer)
		// #endif
	})
	watch([() => props.fitKey,() => props.selected,() => props.panel], ([key,selected],[before,prior]) => {
		if (!mounted) return
		if (selected && !prior) beforeFocus = { ...frame.value }
		if (selected && selected !== prior) measure('focus')
		else if (key !== before) {
			beforeFocus = undefined
			measure('fit')
		} else if (prior && !selected) measure('restore')
		else measure('resize')
	}, { flush: 'post' })

	watch(() => props.routePlan, plan => {
		if (mounted && plan?.points.length && !props.selected) reset()
	}, { flush: 'post' })
	// #ifndef H5
	const USER_MARKER_ID = 999998
	let context: UniNamespace.MapContext
	let regionTimer: ReturnType<typeof setTimeout>
	let regionVersion = 0
	let moveVersion = 0
	let target: Frame | undefined
	function readRegion(settled = false) {
		if (!mounted) return
		const version = ++regionVersion
		clearTimeout(regionTimer)
		regionTimer = setTimeout(() => {
			context.getRegion({ success({ southwest,northeast }) {
				if (!mounted || version !== regionVersion) return
				const next = fromRegion(frame.value,southwest,northeast)
				if (!next) return
				// includePoints 的 complete 可能早于镜头动画结束，此时 getRegion 仍是上一个地点。
				// 等范围中心和缩放接近本次目标再采用；部分开发者工具不再触发 end，补读一次。
				if (target) {
					const offset = Math.hypot(target.x-next.x,target.y-next.y) * 2**target.zoom
					if (offset > 12 || Math.abs(target.zoom-next.zoom) > 1) {
						if (!settled) { readRegion(true); return }
					}
				}
				target = undefined
				const old = frame.value
				if (Math.abs(next.zoom-old.zoom) < .001 &&
					Math.hypot(next.x-old.x,next.y-old.y) * 2**old.zoom < .5) return
				frame.value = next
			} })
		},settled ? 450 : 80)
	}
	function regionChanged(event: { type?: string; causedBy?:string; detail?: { type?: string; causedBy?:string } }) {
		const cause = event.detail?.causedBy ?? event.causedBy
		if (cause === 'drag' || cause === 'scale' || cause === 'gesture') {
			cancelZoom()
			target = undefined
			moveVersion++
		}
		if ((event.detail?.type ?? event.type) === 'begin') {
			clearTimeout(regionTimer)
			regionVersion++
		} else if (mounted) readRegion()
	}
	function markerTap(event: { detail?: { markerId?: number }; markerId?: number }) {
		const id = event.detail?.markerId ?? event.markerId
		if (id === undefined || id === USER_MARKER_ID) return
		if (props.route.length) activate(id)
		else selectPlace(id)
	}
	const markers = computed(() => {
		const accent = theme.value.accent
		const userPin = props.userLocation ? [{
			id: USER_MARKER_ID, point: props.userLocation, name: '', color: '#006fee', kind: 'user' as const
		}] : []
		if (!props.route.length) {
			return [
				...placeMarkers(frame.value,props.spots,props.selected,props.inset,props.chosen,accent),
				...(userPin.length ? mapMarkers(frame.value, userPin, props.inset) : [])
			]
		}
		return mapMarkers(frame.value,[
			...pins.value.map(pin => ({
				id:pin.id, point:pin.point, name:pin.name, active:pin.active,
				number:pin.text, color:accent, group:pin.members.length > 1
			})),
			...userPin
		],props.inset)
	})
	const lines = computed(() => {
		if (props.route.length < 2) return []
		if (props.routePlan && props.routePlan.points.length > 1) {
			const walking = props.routePlan.mode === 'walking'
			const modeColor = theme.value.accent
			return [{
				points: props.routePlan.points,
				color: modeColor,
				width: props.routePlan.partialFallback ? 5 : 6,
				dottedLine: walking,
				arrowLine: !walking,
				borderColor: '#ffffff',
				borderWidth: 1
			}]
		}
		return [{
			points: props.route.map(({ place }) => ({ latitude: place.latitude, longitude: place.longitude })),
			color: theme.value.accent+'ca', width: 3, arrowLine:true, borderColor: '#ffffff', borderWidth: 1
		}]
	})
	// #endif

	// #ifdef H5
	// H5 未接入街道底图。用当前地点的纬度计算局部比例尺，距离圈和标点共用投影。
	const rings = computed(() => {
		const area = frame.value
		const origin = props.spots.find(spot => spot.id === props.selected)?.place ?? props.center
		const meters = 40075016.7 * Math.cos(origin.latitude*Math.PI/180) / (256 * 2**area.zoom)
		const target = meters * Math.min(area.width,area.height) * .24
		const base = 10**Math.floor(Math.log10(target))
		const step = [1,2,5,10].map(n=>n*base).reduce((a,b) => Math.abs(a-target)<Math.abs(b-target) ? a : b)
		const center = screenPoint(area,origin)
		const bands = [1,2].map(n => {
			const distance = step * n
			const radius = distance / meters
			const label = distance < 1000 ? distance+' m' : distance/1000+' km'
			return { size: 2 * radius, label: center.y + radius < area.height - 24 ? label : '' }
		})
		return { ...center, bands }
	})
	const segments = computed(() => {
		const points = props.route.map(s => screenPoint(frame.value,s.place))
		return points.slice(1).map((end,i) => {
			const start = points[i]
			const dx = end.x-start.x, dy = end.y-start.y
			return {
				left: start.x + 'px', top: start.y + 'px', width: Math.hypot(dx,dy) + 'px',
				transform: 'rotate(' + Math.atan2(dy,dx) + 'rad)'
			}
		})
	})

	type Pointer = { clientX: number; clientY: number }
	let start: (Pointer & Frame) | undefined
	function begin(p: Pointer) {
		cancelZoom()
		start = { ...frame.value, clientX: p.clientX, clientY: p.clientY }
	}
	function drag(p: Pointer) {
		if (!start) return
		const dx = p.clientX - start.clientX, dy = p.clientY - start.clientY
		if (Math.abs(dx) + Math.abs(dy) < 4) return
		ignoreTapUntil = Date.now() + 200
		frame.value.x = start.x - dx / 2**start.zoom
		frame.value.y = start.y - dy / 2**start.zoom
	}
	function end() { start = undefined }
	// #endif
</script>

<style scoped>
	:host { display: block; width: 100%; height: 100%; }
	.atlas-window,.map { position: relative; width: 100%; height: 100%; overflow: hidden; }
	.atlas-window { background: #e6f1f4; }
	.annotations { position: absolute; inset: 0; pointer-events: none; z-index: 3; overflow: hidden; transition: opacity 160ms ease; }
	.leader { position: absolute; background: rgba(255, 255, 255, .94); height: 2px; transform-origin: left center; box-shadow: 0 1px 3px rgba(15, 23, 42, .18); }
	.annotations .dot {
		position: absolute; width: 10px; height: 10px; border-radius: 50%;
		border: 2px solid #ffffff; transform: translate(-50%,-50%);
		box-shadow: 0 2px 6px rgba(15, 23, 42, .22), 0 0 0 1px rgba(15, 23, 42, .06);
		pointer-events: auto; transition: transform 160ms ease;
	}
	.annotations .dot::after { content: ''; position: absolute; inset: -8px; }
	.leader.focused { background: var(--accent); height: 2.5px; box-shadow: 0 0 0 1.5px #ffffff; }
	.annotations .dot.focused {
		width: 14px; height: 14px; background: var(--accent); border: 2.5px solid #ffffff;
		box-shadow: 0 0 0 6px var(--halo), 0 3px 10px rgba(15, 23, 42, .26);
	}
	.annotations .dot.planned {
		width: 24px; height: 24px; border-width: 2px; text-align: center;
		color: #ffffff; font-size: 12px; line-height: 20px; font-weight: 700;
		z-index: 1; box-shadow: 0 3px 8px rgba(15, 23, 42, .22);
	}
	.annotations .place-label {
		pointer-events: auto; display: flex; align-items: center; justify-content: center; gap: 5px;
		position: absolute; padding: 0 10px 0 8px; margin: 0; border-radius: 22px;
		background: rgba(255, 255, 255, .97); color: #18181b;
		line-height: 1.25; font-size: 12.5px; font-weight: 600; box-sizing: border-box;
		border: 1px solid rgba(24, 24, 27, .1);
		box-shadow: 0 3px 10px rgba(15, 23, 42, .11), 0 1px 2px rgba(15, 23, 42, .05);
	}
	.place-label::after { border: 0; }
	.annotations .highlight {
		background: #fff5f7; color: #be123c;
		border: 1px solid #fecdd3;
		box-shadow: 0 3px 10px rgba(190, 18, 60, .14);
	}
	.annotations .rich {
		font-size: 13px; gap: 6px; padding: 0 10px 0 8px; border-radius: 22px;
		border: 1px solid rgba(24, 24, 27, .09);
		box-shadow: 0 5px 14px rgba(15, 23, 42, .14), 0 1px 2px rgba(15, 23, 42, .06);
	}
	.annotations .place-label.focused {
		overflow: visible; background: var(--accent); font-size: 13.5px;
		padding: 0 12px 0 8px; gap: 6px; border: 1.5px solid #ffffff; color: #ffffff;
		border-radius: 22px;
		box-shadow: 0 8px 20px rgba(15, 23, 42, .26); z-index: 3;
	}
	.focused .pointer {
		position: absolute; bottom: -5px; width: 10px; height: 10px; border-radius: 2px;
		transform: translateX(-50%) rotate(45deg); background: var(--accent);
		border-right: 1.5px solid #ffffff; border-bottom: 1.5px solid #ffffff;
	}
	.focused .label-title { font-weight: 700; }
	.mark { flex:none; width:28px; height:28px; margin-left:-5px; }
	.label-copy { flex: 1; min-width: 0; text-align: left; }
	.label-title { font-weight: 600; color: inherit; }
	.label-title,.subtitle { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
	.subtitle { font-size: 11.5px; font-weight: 400; color: #71717a; margin-top: 1px; }
	.tools { position: absolute; bottom: 20px; right: 13px; z-index: 8; }
	.atlas-window .tools button {
		display: flex; align-items: center; justify-content: center;
		width: 44px; height: 44px; padding: 0; margin: 0 0 8px;
		border-radius: 50%; background: rgba(255, 255, 255, .96);
		border: 1px solid rgba(24, 24, 27, .07);
		box-shadow: 0 4px 12px rgba(15, 23, 42, .12);
	}
	.atlas-window .tools .wish { font-size: 11px; font-weight: 500; color: #3f3f46; flex-direction: column; gap: 2px; height: 52px; border-radius: 16px; line-height: 1.15; }
	.tools button::after,.sketch .pin::after { border: none; }
	.tools button[disabled] { opacity: .5; }
	.atlas-window .tools button:nth-child(4) { margin-bottom:0; border-radius: 22px 22px 0 0; }
	.atlas-window .tools button:nth-child(5) { border-radius: 0 0 22px 22px; margin-bottom: 0; border-top: 1px solid #edf1f6; }
	.tools.compact button:nth-child(n+4) { display:none; }
	/* #ifdef H5 */
	.sketch { touch-action:none; user-select:none; cursor:grab; background:radial-gradient(#6296b129 1px,transparent 1.2px) 0 0/22px 22px,radial-gradient(ellipse at 5% 10%,#e0f3ea,transparent 63%),radial-gradient(ellipse at 98% 94%,#d9edff,transparent 68%),#f4f7fb; }
	.range,.band { position: absolute; pointer-events: none; }
	.band { inset: 0 auto auto 0; transform: translate(-50%,-50%); border: 1px solid #80a7c440; border-radius: 50%; }
	.band:first-child { background:#ffffff70; border-color:#82acdc60; }
	.band text { position: absolute; bottom: 0; left: 50%; transform: translate(-50%,50%); font-size: 11px; font-weight: 550; letter-spacing: .3px; color: #486483; background:#eff5fc; padding: 1px 6px; border-radius: 8px; }
	.compass { position:absolute; bottom:42px; left:24px; display:flex; flex-direction:column; align-items:center; gap:4px; font-weight:600; font-size:11px; line-height:1; color:#425979; }
	.compass view { width:14px; height:20px; background:linear-gradient(90deg,#53749a 50%,#94b0d0 50%); clip-path:polygon(50% 0,100% 100%,50% 75%,0 100%); }
	.sketch:active { cursor: grabbing; }
	.sketch .pin { position: absolute; display: flex; align-items: center; justify-content: center; transform: translate(-50%,-50%); z-index: 2; min-width: 44px; height: 44px; padding: 0; margin: 0; color: white; background: transparent; border-radius: 0; overflow: visible; }
	.sketch .active { z-index: 4; }
	.badge { box-shadow: 0 2px 6px #29465f30; background: var(--accent); border-radius: 24px; font-weight: 600; font-size: 14px; line-height: 28px; border: 2px solid white; white-space: nowrap; }
	.badge { min-width: 18px; text-align: center; padding: 0 5px; }
	.group .badge { color: var(--accent); background: white; border-color: var(--accent); }
	.badge.dot { min-width: 0; width: 12px; height: 12px; padding: 0; }
	.active .badge { box-shadow: 0 0 0 6px #ffffff98,0 3px 9px #29465f50; }
	.active .dot { width: 18px; height: 18px; }
	.segment { position: absolute; transform-origin: left center; border-top: 3px solid var(--accent); pointer-events: none; }
	.caption { position: absolute; bottom: 13px; left: 12px; padding: 3px 7px; border-radius: 22px; background: #ffffffcf; font-size: 12px; color: #526678; pointer-events: none; }
	/* #endif */
</style>
