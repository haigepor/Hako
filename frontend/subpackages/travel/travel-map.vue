<template>
	<!-- #ifdef H5 -->
	<view class="diagram">
		<view class="diagram-title">{{ caption }}</view>
		<view v-for="(row,d) in rows" :key="d" class="diagram-day" :style="{ '--line-color': color(d) }">
			<view v-if="rows.length > 1" class="diagram-date">第 {{ d+1 }} 天</view>
			<view v-if="row.length" class="rail" :class="{ connected: !independent }">
				<button hover-class="none" v-for="(item,i) in row" :key="i" class="station" @click="emit('select',item.place,d,item.index)">
					<view class="stop-image">
						<text class="stop-dot">{{ item.label }}</text>
					</view>
					<text class="stop-title">{{ item.place.name }}</text>
				</button>
			</view>
			<view v-else-if="!independent" class="diagram-note">这一天还没安排地点</view>
		</view>
		<view class="diagram-note">查看地图或选点，请在微信小程序中打开。</view>
	</view>
	<!-- #endif -->
	<!-- #ifndef H5 -->
	<view class="canvas" :class="{ expanded, itinerary:!independent }">
		<map v-if="center" id="journey" :enable-rotate="false" :enable-overlooking="false" :enable-poi="picking" @touchstart="manual" @regionchange="regionChanged" class="map" :latitude="center.latitude" :longitude="center.longitude"
			:scale="14" :markers="markers" :polyline="lines"
			@markertap="select" @labeltap="select" @callouttap="select" @poitap="poiTap" @tap="tap" />
		<view v-else class="placeholder center">添加地点后，在这里查看地图</view>
		<route-labels v-if="frame" :labels="labels" :arrows="arrows" @select="inspect" />
		<view v-if="center" class="summary">
			<view class="legend"><view class="key" :style="{ backgroundColor:color(0) }">{{ independent ? '想去' : days.length>1 ? '全览' : 'DAY '+(dayIndex+1) }}</view>{{ total }} {{ independent ? '处' : '站' }}</view>
			<button hover-class="none" class="expand" :aria-label="expanded ? '收起地图' : '展开地图'" :aria-expanded="expanded" @click="expanded = !expanded">
				<hako-icon :name="expanded ? 'down' : 'overview'" :size="21" />
			</button>
		</view>
	</view>
	<!-- #endif -->
</template>

<script setup lang="ts">
	import { computed, getCurrentInstance, onMounted, onUnmounted, ref, watch, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import RouteLabels from './route-labels.vue'
	import { chooseOverlapping } from './actions'
	import { dayColor, frameForBounds, fromRegion, routePins, stationLabels, directionArrows, type Frame } from './atlas-geometry'
	import { useTheme } from '@/composables/useTheme'
	import type { Day, Place, Point, Road } from './api'
	import { path } from './guide'

	const props = defineProps({
		days: { type: Array as PropType<Day[]>, required: true },
		road: Object as PropType<Road>,
		independent: Boolean,
		picking: Boolean,
		dayIndex: { type:Number, default:0 },
		fallbackCenter: Object as PropType<Point | null>,
		draftPin: Object as PropType<Point | null>
	})
	const emit = defineEmits<{ pick: [point: Point & { name?: string }]; select: [place: Place, day: number, index: number] }>()
	const { theme } = useTheme()
	const expanded = ref(false)
	function color(i:number) { return dayColor(theme.value.accent,Math.max(0,props.dayIndex)+i) }
	const total = computed(()=>props.days.reduce((sum,day)=>sum+day.stops.length,0))
	const caption = computed(()=>{
		const count = total.value
		if (props.independent) return '想去 · '+count+' 处'
		const day = props.days.length > 1 ? props.days.length+' 天' : '第 '+(props.dayIndex+1)+' 天'
		return day+' · '+count+' 站'
	})
	// #ifdef H5
	const rows = computed(() => props.days.map(day => path(day).map((place,i) => {
		const returning = day.origin && day.loop && i === day.stops.length + 1
		const index = returning ? -1 : day.origin ? i-1 : i
		return { place, index, label: returning ? '返' : index < 0 ? '起' : String(index+1) }
	})))
	// #endif
	// #ifndef H5
	const locations = computed(() => props.days.flatMap((d, day) => {
		const items = d.stops.map((s,index) => ({ day, index, place: s.place }))
		if (d.origin) items.unshift({ day, index: -1, place: d.origin })
		return items
	}).map((s,i)=>({ ...s,id:i+1 })))
	function markerLabel(day: number, index: number) {
		const n = index < 0 ? '起' : String(index+1)
		if (props.days.length > 1) return 'D' + (day+1) + '·' + n
		// 数字比汉字窄，左右各留一个窄空格，保持单、双位数标签等宽。
		return index >= 0 && index < 9 ? '\u2009' + n + '\u2009' : n
	}
	const owner = getCurrentInstance()?.proxy
	const size = ref<{width:number;height:number}>()
	const manualView = ref<Frame>()
	const moving = ref(false)
	const frame = computed(()=>{
		if (moving.value || !size.value) return
		if (manualView.value) return manualView.value
		const [ne,sw] = bounds.value
		return ne && sw ? frameForBounds(size.value,ne,sw) : undefined
	})
	const visiblePins = computed(()=>frame.value ? routePins(frame.value,locations.value,0,props.days.length>1 ? 56 : 17) : [])
	const pins = computed(()=>{
		if (!size.value) return []
		const visible = visiblePins.value
		const grouped = new Set(visible.flatMap(pin=>pin.members.map(m=>m.spot.id)))
		// 视野外的编号仍保留原生锚点，拖入新区域时不必等下一次 getRegion。
		const outside = locations.value.filter(s=>!grouped.has(s.id)).map(spot=>({
			id:spot.id, point:spot.place, members:[{spot}]
		}))
		return [...visible,...outside]
	})
	const stations = computed(()=>visiblePins.value.map(({id,x,y,name,members})=>{
		const {day,index} = members[0].spot
		return { x,y,id,name,color:color(day), photo:'', number:markerLabel(day,index).trim() }
	}))
	const labels = computed(()=>frame.value ? stationLabels(frame.value,stations.value,props.independent ? [] : props.days.map(path)) : [])
	const arrows = computed(()=>frame.value && !props.independent && !props.road
		? directionArrows(frame.value,props.days.map((day,i)=>({ points:path(day), color:color(i) })),labels.value) : [])
	const bounds = computed(() => {
		const points = [...locations.value.map(({place})=>({ latitude:place.latitude, longitude:place.longitude })), ...(props.road?.points || [])]
		if (!points.length) return []
		const lat = points.map(p => p.latitude)
		const lng = points.map(p => p.longitude)
		const north = Math.max(...lat), south = Math.min(...lat), east = Math.max(...lng), west = Math.min(...lng)
		// include-points 只按坐标缩放，不包含气泡宽高；给两侧留出半个站名、上方多留一行。
		const dy = Math.max(.001,(north - south) * .36)
		const dx = Math.max(.001,(east - west) * .38)
		return [
			{ latitude: Math.min(90,north+dy*1.5), longitude: Math.min(180,east+dx) },
			{ latitude: Math.max(-90,south-dy), longitude: Math.max(-180,west-dx) }
		]
	})
	// 经纬度只负责初始化。切天与展开都用同一条取景指令，避免中心变化覆盖缩放。
	const defaultCenter: Point = { latitude: 39.9042, longitude: 116.4074 }
	const draftMarkerId = 999999
	const center = ref<Point | null>(locations.value[0]?.place ?? (props.picking ? (props.fallbackCenter ?? defaultCenter) : null))
	watch(() => props.fallbackCenter, next => {
		if (!locations.value.length && !dragging && props.picking && next) center.value = next
	})
	let context: UniNamespace.MapContext
	let timer: ReturnType<typeof setTimeout>
	let revision = 0
	let dragging = false
	function cancelRead() {
		revision++
		clearTimeout(timer)
	}
	function refit() {
		cancelRead()
		const key = revision
		dragging = false
		moving.value = false
		manualView.value = undefined
		uni.createSelectorQuery().in(owner).select('.canvas').boundingClientRect(rect=>{
			if (key !== revision || !rect || Array.isArray(rect) || !rect.width || !rect.height) return
			size.value = { width:rect.width,height:rect.height }
			if (bounds.value.length<2) return
			context.includePoints({ points:bounds.value, padding:[0,0,0,0] })
		}).exec()
	}
	function read() {
		cancelRead()
		const key = revision
		timer = setTimeout(()=>{
			context.getRegion({ success({southwest,northeast}) {
				if (key !== revision || !size.value) return
				manualView.value = fromRegion(size.value,southwest,northeast) || undefined
			}, complete() { if (key===revision) moving.value = false } })
		},120)
	}
	function manual() { dragging = true }
	// 自动取景后 getRegion 可能仍是上一天的视野。只在用户拖动或缩放后读回。
	function regionChanged(e:{ type?:string; detail?:{type?:string} }) {
		if (!dragging) return
		if ((e.detail?.type ?? e.type)==='begin') {
			cancelRead()
			moving.value = true
		} else read()
	}
	onMounted(()=>{
		context = uni.createMapContext('journey',owner)
		refit()
	})
	onUnmounted(cancelRead)
	watch([expanded,bounds],refit,{ flush:'post' })
	const markers = computed(() => {
		const base = pins.value.filter(pin=>!labels.value.some(l=>l.id===pin.id)).map(({id,point,members}) => {
			const { day,index } = members[0].spot
			const group = members.length > 1
			const sameDay = members.every(m=>m.spot.day===day)
			const tint = sameDay ? color(day) : '#34445b'
			const prefix = sameDay && props.days.length>1 ? 'D'+(day+1)+'·' : ''
			return {
				id, latitude: point.latitude, longitude: point.longitude,
				iconPath: '/subpackages/travel/static/anchor.png', width:36, height:36, anchor:{ x:.5, y:.5 },
				label:{
					content: group ? prefix+members.length+(props.independent ? '处' : '站') : markerLabel(day,index),
					color: group ? tint : '#ffffff', fontSize:14, bgColor: group ? '#ffffff' : tint,
					borderColor: group ? tint : '#ffffff', borderWidth:2,
					borderRadius:18, padding:6, anchorX:0, anchorY:-16, textAlign:'center'
				}
			}
		})
		if (props.draftPin) {
			base.push({
				id: draftMarkerId, latitude: props.draftPin.latitude, longitude: props.draftPin.longitude,
				iconPath: '/subpackages/travel/static/anchor.png', width: 36, height: 36, anchor: { x: .5, y: .5 },
				label: {
					content: '新选点', color: '#ffffff', fontSize: 13, bgColor: theme.value.accent,
					borderColor: '#ffffff', borderWidth: 2,
					borderRadius: 18, padding: 6, anchorX: 0, anchorY: -16, textAlign: 'center'
				}
			})
		}
		return base
	})
	const lines = computed(() => props.independent ? [] : props.days.map((d,i) => ({
		points: props.road?.points || path(d).map(({ latitude, longitude }) => ({ latitude, longitude })),
		color: props.road ? color(i) : color(i)+'ca', width: props.road ? 6 : 3, borderWidth: 1, borderColor: '#ffffff'
	})).filter(line => line.points.length > 1))
	function select(e: { detail: { markerId: number } }) {
		const pin = pins.value.find(p=>p.id===e.detail.markerId)
		if (!pin || pin.members.length===1) return inspect(e.detail.markerId)
		chooseOverlapping(pin.members.map(({spot})=>({
			id:spot.id, name:markerLabel(spot.day,spot.index)+'  '+spot.place.name
		})),inspect)
	}
	function inspect(id:number) {
		if (id === draftMarkerId) return
		const item = locations.value[id - 1]
		if (item) emit('select',item.place,item.day,item.index)
	}
	function tap(e: { detail: Point }) {
		const { latitude,longitude } = e.detail
		if (props.picking && Number.isFinite(latitude) && Number.isFinite(longitude)) emit('pick',{ latitude,longitude })
	}
	function poiTap(e: { detail?: { name?: string; latitude?: number; longitude?: number } }) {
		const detail = e.detail
		if (!props.picking || !detail || !Number.isFinite(detail.latitude) || !Number.isFinite(detail.longitude)) return
		emit('pick', { latitude: detail.latitude!, longitude: detail.longitude!, name: detail.name?.trim() || '' })
	}
	// #endif
</script>

<style scoped>
	/* #ifdef H5 */
	.diagram { padding: 16px 16px 24px; background: linear-gradient(155deg,#dcedff,#e3f7f7); color: #1c2e46; }
	.diagram-title { text-align: center; font-size: 15px; font-weight: 600; }
	.diagram-day { margin-top: 12px; }
	.diagram-date { font-size: 13px; color: var(--line-color); font-weight: 600; }
	.rail { display: flex; overflow-x: auto; padding: 6px 0; }
	.rail .station { display: flex; flex: 1 0 min(110px, 33.333%); min-width: 84px; overflow: visible; flex-direction: column; align-items: center; position: relative; margin: 0; padding: 0; color: inherit; background: none; border-radius: 0; text-align: center; }
	.station::after { border: 0; }
	.connected .station:not(:last-child)::before { content: ''; position: absolute; left: 50%; width: 100%; top: 28px; border-top: 2px solid var(--line-color); opacity: .55; }
	.stop-dot { display: block; position: relative; min-width: 28px; height: 28px; background: var(--line-color); color: white; border-radius: 50%; border: 3px solid #fff; font-size: 14px; line-height: 28px; font-weight: 600; }
	.stop-image { position:relative; display:flex; align-items:center; height:58px; }
	.stop-title { width: calc(100% - 8px); margin-top: 8px; font-size: 14px; font-weight: 550; line-height: 20px; white-space: normal; overflow-wrap: anywhere; }
	.diagram-note { font-size: 13px; color: #536983; line-height: 20px; text-align: center; margin-top: 9px; }
	/* #endif */
	.canvas { position: relative; z-index: 0; overflow: hidden; height: 30vh; min-height: 230px; border-radius: 18px; background: #e4eff5; }
	.map,.placeholder { width: 100%; height: 100%; }
	.placeholder { display: flex; align-items: center; justify-content: center; font-size: 14px; color: #445974; }
	.itinerary { height:29vh; min-height:224px; border-radius:0; }
	.expanded { height: 65vh; }
	.summary { position:absolute; top:12px; left:12px; right:12px; z-index:4; display:flex; align-items:center; justify-content:space-between; pointer-events:none; }
	.legend,.summary .expand { display:flex; align-items:center; gap:6px; border-radius:22px; background:white; color:#1b2940; font-weight:600; font-size:13px; box-shadow:0 2px 10px #25385724; padding:0 13px; line-height:38px; margin:0; }
	.summary .expand { pointer-events:auto; height:44px; width:44px; padding:0; justify-content:center; }
	.summary .legend { padding-left:5px; gap:8px; }
	.key { padding:0 11px; font-size:12px; letter-spacing:.5px; line-height:28px; border-radius:17px; color:white; }
	.expand::after { border: none; }
</style>
