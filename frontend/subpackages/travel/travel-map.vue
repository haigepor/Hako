<template>
	<!-- #ifdef H5 -->
	<view class="diagram" :style="{ marginTop: topInset + 'px' }">
		<view class="between diagram-head">
			<view class="diagram-title">{{ caption }}</view>
			<text v-if="routeSummary" class="diagram-route">{{ routeSummary }}</text>
		</view>
		<view v-for="(row, d) in rows" :key="d" class="diagram-day" :style="{ '--line-color': color(d) }">
			<view v-if="rows.length > 1" class="diagram-date">第 {{ d + 1 }} 天</view>
			<view v-if="row.length" class="rail" :class="{ connected: !independent }">
				<button
					v-for="(item, i) in row"
					:key="i"
					hover-class="none"
					class="station"
					:class="{ focused: activeKey && placeKey(item.place) === activeKey }"
					@click="emit('select', item.place, d, item.index)"
				>
					<view class="stop-image">
						<text class="stop-dot">{{ item.label }}</text>
					</view>
					<text class="stop-title">{{ item.place.name }}</text>
				</button>
			</view>
			<view v-else-if="!independent" class="diagram-note">这一天还没安排地点</view>
		</view>
		<view v-if="pois.length" class="poi-strip">
			<button
				v-for="poi in pois.slice(0, 6)"
				:key="poi.id"
				hover-class="none"
				class="poi-chip"
				:class="{ active: activePoiId === poi.id }"
				@click="emit('selectPoi', poi)"
			>
				{{ poi.name }}
			</button>
		</view>
		<view class="diagram-note">实景地图、腾讯 POI 搜点与多模式路线轨迹，请在微信小程序中体验。</view>
	</view>
	<!-- #endif -->
	<!-- #ifndef H5 -->
	<view class="canvas" :style="independent ? { height: 'calc(100vh - ' + trayHeight + 'px)' } : {}"
		:class="{ explore: independent, multi: days.length > 1, split, compact: trayHeight + topInset + 180 > windowHeight, expanded, itinerary: !independent, tall: tall && !expanded }">
		<map
			v-if="center"
			:id="mapId"
			class="map"
			:latitude="center.latitude"
			:longitude="center.longitude"
			:scale="14"
			:enable-rotate="false"
			:enable-overlooking="false"
			:enable-poi="picking"
			:markers="markers"
			:polyline="lines"
			@touchstart="manual"
			@regionchange="regionChanged"
			@markertap="select"
			@labeltap="select"
			@callouttap="select"
			@poitap="poiTap"
			@tap="tap"
		/>
		<view v-else class="placeholder center">添加地点后，在这里查看路线地图</view>
		<view v-if="center" class="summary">
			<view class="row controls">
				<button
					hover-class="none"
					class="ctrl-btn"
					aria-label="回到我的位置"
					@click="centerOnUser"
				>
					<hako-icon name="pin" :size="17" :color="userLocation ? theme.accent : '#52525b'" />
				</button>
				<button
					v-if="bounds.length >= 2"
					hover-class="none"
					class="ctrl-btn"
					aria-label="复位全览视野"
					@click="refit(false)"
				>
					<hako-icon name="retry" :size="16" color="#52525b" />
				</button>
				<button
					v-if="!split"
					hover-class="none"
					class="ctrl-btn"
					:aria-label="independent ? '调整地图高度' : expanded ? '收起地图' : '展开地图'"
					:aria-expanded="expanded"
					@click="independent ? emit('expand') : expanded = !expanded"
				>
					<hako-icon :name="expanded ? 'down' : 'overview'" :size="17" color="#18181b" />
				</button>
			</view>
		</view>
	</view>
	<!-- #endif -->
</template>

<script setup lang="ts">
	import { computed, getCurrentInstance, nextTick, onMounted, onUnmounted, ref, watch, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { chooseOverlapping } from './actions'
	import { centered, dayColor, frameForBounds, fromRegion, routePins, mapMarkers, symbol, type Frame, type MapPin } from './atlas-geometry'
	import { useTheme } from '@/composables/useTheme'
	import type { Day, Place, Point } from './api'
	import { path, placeKey } from './guide'
	import { formatDistance, formatDuration, type PoiPlace, type RoutePlan } from './qqmap'

	const props = defineProps({
		days: { type: Array as PropType<Day[]>, required: true },
		route: Object as PropType<RoutePlan>,
		pois: { type: Array as PropType<PoiPlace[]>, default: () => [] },
		independent: Boolean,
		trayHeight: { type: Number, default: 0 },
		topInset: { type: Number, default: 0 },
		picking: Boolean,
		split: Boolean,
		tall: Boolean,
		dayIndex: { type: Number, default: 0 },
		activeKey: { type: String, default: '' },
		activePoiId: { type: String, default: '' },
		fallbackCenter: Object as PropType<Point | null>,
		userLocation: Object as PropType<Point | null>,
		draftPin: Object as PropType<Point | null>,
		mapId: { type: String, default: 'travel-map' }
	})

	const emit = defineEmits<{
		pick: [point: Point & { name?: string }]
		select: [place: Place, day: number, index: number]
		selectPoi: [poi: PoiPlace]
		locate: []
		expand: []
	}>()

	const { theme } = useTheme()
	const windowHeight = uni.getWindowInfo().windowHeight
	const expanded = ref(false)
	function color(i: number) { return dayColor(theme.value.accent, Math.max(0, props.dayIndex) + i) }
	const total = computed(() => props.days.reduce((sum, day) => sum + day.stops.length, 0))
	const routeColor = computed(() => theme.value.accent)
	const routeSummary = computed(() => {
		if (!props.route || props.independent || !props.route.meters) return ''
		return `${formatDuration(props.route.minutes)} · ${formatDistance(props.route.meters)}`
	})
	const caption = computed(() => {
		const count = total.value
		if (props.independent) return '想去 · ' + count + ' 处'
		const day = props.days.length > 1 ? props.days.length + ' 天' : '第 ' + (props.dayIndex + 1) + ' 天'
		return day + ' · ' + count + ' 站'
	})

	// #ifdef H5
	const rows = computed(() => props.days.map(day => path(day).map((place, i) => {
		const returning = day.origin && day.loop && i === day.stops.length + 1
		const index = returning ? -1 : day.origin ? i - 1 : i
		return { place, index, label: returning ? '返' : index < 0 ? '起' : String(index + 1) }
	})))
	// #endif

	// #ifndef H5
	const POI_ID_BASE = 100000
	const USER_MARKER_ID = 999998
	const DRAFT_MARKER_ID = 999999

	const locations = computed(() => props.days.flatMap((d, day) => {
		const items = d.stops.map((s, index) => ({ day, index, place: s.place }))
		if (d.origin) items.unshift({ day, index: -1, place: d.origin })
		return items
	}).map((s, i) => ({ ...s, id: i + 1 })))

	function markerLabel(day: number, index: number) {
		const n = index < 0 ? '起' : String(index + 1)
		if (props.days.length > 1) return 'D' + (day + 1) + '·' + n
		return index >= 0 && index < 9 ? '\u2009' + n + '\u2009' : n
	}

	const owner = getCurrentInstance()?.proxy
	const size = ref<{ width: number; height: number }>()
	const manualView = ref<Frame>()
	const frame = computed(() => {
		if (!size.value) return
		if (manualView.value) return manualView.value
		const [ne, sw] = bounds.value
		return ne && sw ? frameForBounds(size.value, ne, sw) : undefined
	})

	const activeLocationId = computed(() => {
		if (!props.activeKey) return 0
		return locations.value.find(item => placeKey(item.place) === props.activeKey)?.id ?? 0
	})

	const pins = computed(() => frame.value
		? routePins(frame.value, locations.value, activeLocationId.value, props.days.length > 1 ? 64 : 36)
		: [])

	const bounds = computed(() => {
		const points: Point[] = [
			...locations.value.map(({ place }) => ({ latitude: place.latitude, longitude: place.longitude })),
			...props.pois.map(p => ({ latitude: p.latitude, longitude: p.longitude })),
			...(props.route?.points || [])
		]
		if (props.draftPin) points.push(props.draftPin)
		if (!points.length) return []
		let north = -90
		let south = 90
		let east = -180
		let west = 180
		for (const p of points) {
			if (p.latitude > north) north = p.latitude
			if (p.latitude < south) south = p.latitude
			if (p.longitude > east) east = p.longitude
			if (p.longitude < west) west = p.longitude
		}
		// 全览已有地图控件的留白，避免二次扩边后把不同天的站点挤在一起。
		const overview = props.days.length > 1
		const dy = Math.max(0.0014, (north - south) * (overview ? 0.08 : 0.36))
		const dx = Math.max(0.0014, (east - west) * (overview ? 0.08 : 0.38))
		return [
			{ latitude: Math.min(90, north + dy * 1.5), longitude: Math.min(180, east + dx) },
			{ latitude: Math.max(-90, south - dy), longitude: Math.max(-180, west - dx) }
		]
	})

	const defaultCenter: Point = { latitude: 39.9042, longitude: 116.4074 }
	const center = ref<Point | null>(
		locations.value[0]?.place
		?? props.pois[0]
		?? (props.picking ? (props.fallbackCenter ?? defaultCenter) : null)
	)

	watch(() => props.fallbackCenter, next => {
		if (!locations.value.length && !props.pois.length && !dragging && props.picking && next) {
			center.value = next
		}
	})

	let context: UniNamespace.MapContext | undefined
	let timer: ReturnType<typeof setTimeout>
	let revision = 0
	let layout = 0
	let dragging = false
	let fitting = false

	function ensureContext() {
		if (center.value) context = uni.createMapContext(props.mapId, owner)
		else context = undefined
		return context
	}

	function cancelRead() {
		revision++
		clearTimeout(timer)
	}

	function focusPoint(target: Point) {
		const ctx = context || ensureContext()
		if (!ctx) return
		cancelRead()
		dragging = false
		fitting = true
		const delta = 0.004
		ctx.includePoints({
			points: [
				{ latitude: Math.min(90, target.latitude + delta), longitude: Math.min(180, target.longitude + delta) },
				{ latitude: Math.max(-90, target.latitude - delta), longitude: Math.max(-180, target.longitude - delta) }
			],
			padding: [props.topInset + 32, 42, 42, 42],
			complete() { read() }
		})
	}

	let followLocation = false
	watch(() => props.userLocation, point => {
		if (point && followLocation) {
			followLocation = false
			void nextTick(() => focusPoint(point))
		}
	})
	function centerOnUser() {
		if (props.userLocation) focusPoint(props.userLocation)
		else {
			followLocation = true
			emit('locate')
		}
	}

	function refit(keepFocus = true) {
		cancelRead()
		const key = ++layout
		dragging = false
		if (!locations.value.length && !props.pois.length && !props.picking) {
			center.value = null
			context = undefined
			return
		}
		const wasEmpty = !center.value
		if (!center.value) {
			center.value = locations.value[0]?.place ?? props.pois[0] ?? props.fallbackCenter ?? defaultCenter
		}
		manualView.value = undefined
		fitting = true
		const runFit = () => {
			if (key !== layout) return
			const ctx = ensureContext()
			uni.createSelectorQuery().in(owner).select('.canvas').boundingClientRect(rect => {
				if (key !== layout || !rect || Array.isArray(rect) || !rect.width || !rect.height) return
				size.value = { width: rect.width, height: rect.height }
				if (!ctx || bounds.value.length < 2) {
					fitting = false
					return
				}
				const selected = props.pois.find(p => p.id === props.activePoiId)
				if (keepFocus && selected && props.independent) return focusPoint(selected)
				if (keepFocus && activeLocationId.value) return focusPoint(locations.value[activeLocationId.value - 1].place)
				ctx.includePoints({
					points: bounds.value,
					padding: props.days.length > 1 ? [24, 80, 36, 40] : [props.topInset + 24, 24, 24, 24],
					complete() { if (key === layout) read() }
				})
			}).exec()
		}
		if (wasEmpty) void nextTick(runFit)
		else runFit()
	}

	function read(settled = false) {
		cancelRead()
		const key = revision
		const ctx = context || ensureContext()
		if (!ctx) return
		timer = setTimeout(() => {
			ctx.getRegion({
				success({ southwest, northeast }) {
					if (key !== revision || !size.value) return
					const next = fromRegion(size.value, southwest, northeast)
					if (!next) return
					if (fitting && !settled && frame.value && Math.abs(next.zoom - frame.value.zoom) > 1) {
						read(true)
						return
					}
					fitting = false
					manualView.value = next
				}
			})
		}, settled ? 450 : 100)
	}

	function manual() {
		dragging = true
		fitting = false
	}

	function regionChanged(e: { type?: string; detail?: { type?: string } }) {
		if ((e.detail?.type ?? e.type) === 'begin') cancelRead()
		else read()
	}

	onMounted(() => {
		ensureContext()
		refit()
	})

	onUnmounted(() => {
		layout++
		cancelRead()
	})

	watch(
		[expanded, () => props.trayHeight, () => props.split, () => props.tall, () => bounds.value.map(p => p.latitude.toFixed(4) + ',' + p.longitude.toFixed(4)).join(';')],
		() => refit(),
		{ flush: 'post' }
	)

	watch(() => props.pois.length, (count, previous) => {
		if (previous && !count && props.independent && !bounds.value.length && props.fallbackCenter) {
			focusPoint(props.fallbackCenter)
		}
	}, { flush: 'post' })

	watch(() => props.activeKey, key => {
		if (!key) return
		const item = locations.value.find(loc => placeKey(loc.place) === key)
		if (item) focusPoint(item.place)
	})

	watch(() => props.activePoiId, id => {
		if (!id) return
		const poi = props.pois.find(item => item.id === id)
		if (poi) focusPoint(poi)
	})

	const markers = computed(() => {
		if (!size.value) return []
		const base: MapPin[] = pins.value.map(({ id, point, members }) => {
			const { day, index, place } = members[0].spot
			const group = members.length > 1
			const sameDay = members.every(m => m.spot.day === day)
			const prefix = sameDay && props.days.length > 1 ? 'D' + (day + 1) + '·' : ''
			const active = !group && activeLocationId.value === id
			return {
				id,
				point,
				name: group ? '' : place.name,
				group,
				active,
				kind: 'stop' as const,
				color: sameDay ? color(day) : '#3f3f46',
				number: group
					? prefix + members.length + (props.independent ? '处' : '站')
					: markerLabel(day, index)
			}
		})
		for (let i = 0; i < props.pois.length; i++) {
			const poi = props.pois[i]
			base.push({
				id: POI_ID_BASE + i,
				point: { latitude: poi.latitude, longitude: poi.longitude },
				name: poi.name,
				group: false,
				active: props.activePoiId === poi.id,
				kind: 'poi' as const,
				icon: symbol({ tag: poi.category, place: poi }).icon,
				color: '#ea580c',
				number: ''
			})
		}
		if (props.userLocation) {
			base.push({
				id: USER_MARKER_ID,
				point: props.userLocation,
				name: '',
				group: false,
				active: false,
				kind: 'user' as const,
				color: '#006fee',
				number: ''
			})
		}
		if (props.draftPin) {
			base.push({
				id: DRAFT_MARKER_ID,
				point: props.draftPin,
				name: '',
				group: false,
				active: true,
				kind: 'stop' as const,
				color: theme.value.accent,
				number: '新选点'
			})
		}
		return mapMarkers(frame.value || centered(size.value, center.value || defaultCenter, 14), base)
	})

	const lines = computed(() => {
		if (props.independent) return []
		if (props.route && props.route.points.length > 1) {
			const walking = props.route.mode === 'walking'
			return [{
				points: props.route.points,
				color: routeColor.value,
				width: props.route.partialFallback ? 5 : 6,
				dottedLine: walking,
				arrowLine: !walking,
				borderWidth: 1,
				borderColor: '#ffffff'
			}]
		}
		return props.days.map((d, i) => ({
			points: path(d).map(({ latitude, longitude }) => ({ latitude, longitude })),
			color: color(i) + 'ca',
			width: 4,
			arrowLine: true,
			borderWidth: 1,
			borderColor: '#ffffff'
		})).filter(line => line.points.length > 1)
	})

	function select(e: { detail?: { markerId?: number }; markerId?: number }) {
		const id = e.detail?.markerId ?? e.markerId
		if (id === undefined || id === DRAFT_MARKER_ID || id === USER_MARKER_ID) return
		if (id >= POI_ID_BASE && id < USER_MARKER_ID) {
			const poi = props.pois[id - POI_ID_BASE]
			if (poi) emit('selectPoi', poi)
			return
		}
		const pin = pins.value.find(p => p.id === id)
		if (!pin || pin.members.length === 1) return inspect(id)
		chooseOverlapping(
			pin.members.map(({ spot }) => ({
				id: spot.id,
				name: markerLabel(spot.day, spot.index) + '  ' + spot.place.name
			})),
			inspect
		)
	}

	function inspect(id: number) {
		if (id === DRAFT_MARKER_ID || id === USER_MARKER_ID) return
		const item = locations.value[id - 1]
		if (item) emit('select', item.place, item.day, item.index)
	}

	function tap(e: { detail: Point }) {
		const { latitude, longitude } = e.detail
		if (props.picking && Number.isFinite(latitude) && Number.isFinite(longitude)) {
			emit('pick', { latitude, longitude })
		}
	}

	function poiTap(e: { detail?: { name?: string; latitude?: number; longitude?: number } }) {
		const detail = e.detail
		if (!props.picking || !detail || !Number.isFinite(detail.latitude) || !Number.isFinite(detail.longitude)) return
		emit('pick', {
			latitude: detail.latitude!,
			longitude: detail.longitude!,
			name: detail.name?.trim() || ''
		})
	}

	defineExpose({ focusPoint, refit })
	// #endif
</script>

<style scoped>
	/* #ifdef H5 */
	.diagram { padding: 16px 16px 20px; background: linear-gradient(155deg, #dcedff, #e8f7f5); color: #1c2e46; border-radius: 18px; }
	.diagram-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
	.diagram-title { font-size: 15px; font-weight: 600; }
	.diagram-route { font-size: 12.5px; font-weight: 600; color: var(--accent); background: #ffffffcc; padding: 3px 10px; border-radius: 999px; }
	.diagram-day { margin-top: 12px; }
	.diagram-date { font-size: 13px; color: var(--line-color); font-weight: 600; }
	.rail { display: flex; overflow-x: auto; padding: 6px 0; }
	.rail .station { display: flex; flex: 1 0 min(110px, 33.333%); min-width: 84px; overflow: visible; flex-direction: column; align-items: center; position: relative; margin: 0; padding: 0; color: inherit; background: none; border-radius: 0; text-align: center; }
	.station::after { border: 0; }
	.station.focused .stop-dot { transform: scale(1.16); box-shadow: 0 0 0 4px #ffffffcc; }
	.connected .station:not(:last-child)::before { content: ''; position: absolute; left: 50%; width: 100%; top: 28px; border-top: 2px solid var(--line-color); opacity: .55; }
	.stop-dot { display: block; position: relative; min-width: 28px; height: 28px; background: var(--line-color); color: white; border-radius: 50%; border: 3px solid #fff; font-size: 14px; line-height: 28px; font-weight: 600; }
	.stop-image { position: relative; display: flex; align-items: center; height: 58px; }
	.stop-title { width: calc(100% - 8px); margin-top: 8px; font-size: 14px; font-weight: 550; line-height: 20px; white-space: normal; overflow-wrap: anywhere; }
	.poi-strip { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
	.poi-chip { background: #ffffff; color: #ea580c; border-radius: 999px; padding: 4px 10px; font-size: 12px; font-weight: 500; margin: 0; border: 1px solid #fed7aa; }
	.poi-chip.active { background: #ea580c; color: #ffffff; border-color: #ea580c; }
	.poi-chip::after { border: none; }
	.diagram-note { font-size: 12.5px; color: #536983; line-height: 20px; text-align: center; margin-top: 9px; }
	/* #endif */
	.canvas {
		position: relative; z-index: 0; overflow: hidden; height: 34vh; min-height: 248px;
		border-radius: 22px; background: #e8eef4;
		border: 1px solid rgba(24, 24, 27, 0.05);
		box-shadow: 0 3px 16px rgba(24, 24, 27, 0.05);
	}
	.map, .placeholder { width: 100%; height: 100%; }
	.placeholder { display: flex; align-items: center; justify-content: center; font-size: 14px; color: #71717a; }
	.itinerary { height: 28vh; min-height: 186px; border-radius: 18px; box-shadow: none; border: none; }
	.tall { height: 37vh; min-height: 268px; }
	.expanded { height: 62vh; }
	.canvas.split { height: 26vh; min-height: 148px; }
	.summary { position: absolute; bottom: 12px; right: 12px; z-index: 4; display: flex; align-items: center; justify-content: space-between; gap: 8px; pointer-events: none; }
	.ctrl-btn {
		display: flex; align-items: center; border-radius: 999px;
		background: rgba(255, 255, 255, 0.94); backdrop-filter: blur(12px);
		border: 1px solid rgba(24, 24, 27, 0.06);
		color: #18181b; font-weight: 600; font-size: 12.5px;
		box-shadow: 0 2px 10px rgba(24, 24, 27, 0.10); margin: 0;
	}
	.canvas.explore { border: 0; border-radius: 0; min-height: 0; box-shadow: none; }
	.explore .summary { bottom: 28px; }
	.explore .controls, .multi .controls { flex-direction: column; }
	.multi .summary { right: 10px; top: 0; bottom: 0; }
	.explore.compact .controls { flex-direction: row; }
	.controls { display: flex; gap: 6px; pointer-events: auto; }
	.ctrl-btn { height: 44px; width: 44px; padding: 0; justify-content: center; flex: none; }
	.ctrl-btn::after { border: none; }
</style>
