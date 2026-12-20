<template>
	<view class="journey" :style="{ '--accent':theme.accent, '--soft':theme.accent+'16' }">
		<travel-map v-if="hasPlaces" :days="shown" :day-index="index" :road="road" @select="inspect" />
		<view class="sheet" :class="{ bare:!hasPlaces }">
			<view v-if="hasPlaces" class="grip" />
			<view class="between summary">
				<view class="grow">
					<view class="headline">{{ trip.title }}</view>
					<view class="row meta">
						<hako-icon name="calendar" :size="16" color="#71717a" />
						<text>{{ period(trip.startDate,days.length) }}</text>
						<view class="dot" /><text>{{ totalStops }} 站</text>
					</view>
				</view>
				<button class="chip blue" hover-class="none" @click="editTitle"><hako-icon name="edit" :size="15" :color="theme.accent" />编辑行程</button>
			</view>
			<view class="between visibility">
				<view class="row hint"><hako-icon :name="trip.spaceId ? 'users' : 'lock'" :size="16" color="#71717a" />{{ trip.spaceId ? '双人行程 · 共同编辑' : '个人行程 · 仅自己可见' }}</view>
				<button hover-class="none" v-if="!trip.spaceId && spaceId" class="row accent touch share-trip" :disabled="busy" @click="emit('shareTrip',trip)">
					<hako-icon :name="trip.sharedId ? 'users' : 'plane'" :size="16" :color="theme.accent" />{{ trip.sharedId ? '查看双人副本' : '分享给另一半' }}
				</button>
			</view>
			<button v-if="trip.spaceId && blankDays && available.length" class="row planner" :disabled="busy" hover-class="none" @click="form='itinerary'">
				<hako-icon name="calendar" :size="22" :color="theme.accent" />
				<view class="grow"><view class="strong">从想去清单排行程</view><view class="hint">{{ available.length }} 个地点可选 · {{ blankDays }} 天待安排</view></view>
				<hako-icon name="next" :size="16" color="#65728b" />
			</button>
			<scroll-view v-if="days.length > 1" class="day-tabs" scroll-x :show-scrollbar="false" :scroll-into-view="'day-' + (index > 0 ? index+1 : 0)">
				<view class="day-rail" :class="{ three:days.length === 3 }">
					<button hover-class="none" id="day-0" class="center overview" :aria-selected="index === -1" :class="{ chosen:index === -1 }" @click="selectDay(-1)">
						<hako-icon name="map" :size="17" :color="index === -1 ? '#fff' : '#71717a'" />全览
					</button>
					<button hover-class="none" v-for="(day,i) in days" :key="i" :id="'day-' + (i+1)" class="center day-tab" :style="{ '--tab-color':dayColor(theme.accent,i) }" :class="{ chosen:index === i }"
						:aria-label="'第'+(i+1)+'天，'+day.stops.length+'站'" :aria-selected="index === i" @click="selectDay(i)">
						<text>{{ nextDate(trip.startDate,i).slice(5).replace('-','/') }}</text><text class="day-count">{{ day.stops.length }}</text>
					</button>
				</view>
			</scroll-view>
			<view v-if="current && current.origin" class="hint origin">
				从 {{ current.origin.name }} 出发{{ current.loop ? ' · 结束后返回' : '' }}
			</view>
			<view v-if="hasLine && current && (road || board.roadEnabled)" class="between hint">
				<text>{{ road ? '驾车约 ' + road.minutes + ' 分钟 · ' + km(road.meters) : '' }}</text>
				<button hover-class="none" v-if="board.roadEnabled" class="accent touch small" :disabled="busy" @click="trace">查驾车路线</button>
			</view>
			<view v-for="(day,d) in shown" :key="d" class="day-list" :style="{ '--day':dayColor(theme.accent,current ? index : d) }">
				<button hover-class="none" v-if="!current" class="row day-heading touch" @click="selectDay(d)">
					<text>第{{ d+1 }}天</text>
					<text class="hint grow">{{ day.stops.length }} 站</text>
					<hako-icon name="next" :size="16" color="#a1a1aa" />
				</button>
				<view v-if="!day.stops.length && current" class="unplanned">
					<image :src="art('folded-map')" mode="aspectFit" aria-hidden="true" />
					<view class="strong">这一天还没安排地点</view>
					<view class="hint">{{ wishes.length ? '从想去清单里，按游览顺序选几站。' : '添加第一站后，就能在这里查看路线。' }}</view>
					<button class="pill" :disabled="busy" hover-class="none" @click="add"><hako-icon name="add" :size="18" color="#fff" />添加站点</button>
				</view>
				<button hover-class="none" v-else-if="!day.stops.length" class="field" @click="selectDay(d); add()">
					<text class="hint">这一天还没安排地点</text><text class="accent">添加站点</text>
				</button>
				<view v-for="(s,i) in day.stops" :key="i" class="station" :class="{ linked:i+1 < day.stops.length }">
					<view class="row stop">
						<button hover-class="none" class="row grow point" @click="inspect(s.place,d,i)">
							<text class="num">{{ i+1 }}</text>
							<view class="center photo" :style="{backgroundColor:symbol({ place:s.place,tag:'' }).color+'16'}">
								<hako-icon :name="symbol({ place:s.place,tag:'' }).icon" :color="symbol({ place:s.place,tag:'' }).color" :size="23" />
							</view>
							<view class="grow">
								<view class="strong spot-title">{{ s.place.name }}</view>
								<view class="row timing">
									<hako-icon name="time" :size="15" color="#80808a" />
									<text v-if="s.at" class="at">{{ s.at }}</text>
									<text class="stay">停留 {{ stay(s.minutes) }}</text>
								</view>
							</view>
						</button>
						<button class="center touch arrange" hover-class="none" :aria-label="((s.note || s.at) ? '编辑安排：' : '添加安排：')+s.place.name" @click="inspect(s.place,d,i)">
							<view v-if="(s.note || s.at)" class="center edit-stop"><hako-icon name="edit" :size="14" color="#52525b" />编辑</view>
							<view v-else class="center add-stop"><hako-icon name="add" :size="15" :color="theme.accent" />安排</view>
						</button>
					</view>
					<button hover-class="none" v-if="s.note" class="row memo" @click="inspect(s.place,d,i)">
						<hako-icon name="edit" :size="16" color="#60616d" />
						<text class="grow">{{ s.note }}</text>
						<hako-icon name="next" :size="14" color="#90909b" />
					</button>
					<view v-if="day.stops[i+1]" class="row connector">
						<view class="center direction"><hako-icon name="arrow" :size="14" color="#8b8b96" /></view>
						<text>直线约 {{ separation(s.place,day.stops[i+1].place) }}</text>
					</view>
				</view>
			</view>
			<view v-if="current" class="row options" :class="{ center: !current.stops.length }">
				<button hover-class="none" class="chip blue" @click="origin">住宿与起点</button>
				<button hover-class="none" v-if="current.stops.length > 1" class="chip blue" @click="suggest(false)">按距离优化</button>
				<button hover-class="none" v-if="undo" class="chip" @click="restore">撤销调整</button>
			</view>
			<hako-trip-reminder v-if="trip.spaceId" :space-id="trip.spaceId" :trip-id="trip.id" :version="trip.version" />
		</view>
		<spot-notes v-if="relatedPlace" :near="relatedPlace" topic="攻略" />
		<view v-if="!current || current.stops.length" class="row footer">
			<button hover-class="none" v-if="current && current.stops.length > 1" class="pill soft grow recommend" :disabled="busy" @click="form='consent'"><hako-icon name="star" :size="16" :color="theme.accent"/>AI 推荐顺序</button>
			<button hover-class="none" class="pill grow" :disabled="busy" @click="add"><hako-icon :name="current ? 'add' : 'calendar'" color="#fff" :size="18" />{{ current ? '添加站点' : '选择一天' }}</button>
		</view>
		<itinerary-sheet v-if="form === 'itinerary' && trip.spaceId" :key="trip.version" :trip="trip" :space-id="trip.spaceId"
			:places="available" :saving="busy" @close="close" @reload="emit('reload')" @apply="applyPlan" />
		<hako-sheet v-if="form === 'stop' && selected" :title="selected.place.name" @close="close">
			<view class="between">
				<text class="hint grow">第 {{ index+1 }} 天 · 第 {{ position+1 }} 站{{ selected.place.address ? ' · '+selected.place.address : '' }}</text>
				<button hover-class="none" v-if="spaceId" class="row accent touch small" @click="emit('wish',selected.place)">
					<hako-icon :name="mine(selected.place) ? 'bookmarkOn' : 'bookmark'" :size="16" :color="theme.accent" />{{ mine(selected.place) ? '取消想去' : '想去' }}
				</button>
			</view>
			<stop-fields :note="selected.note" :at="selected.at" :duration="duration" :signed-in="auth.signedIn" :shared="!!trip.spaceId"
				@note="selected.note=$event" @at="selected.at=$event" @duration="duration=$event" />
			<view class="row options">
				<button hover-class="none" class="chip" :disabled="position <= 0" @click="move(-1)">上移</button>
				<button hover-class="none" class="chip" :disabled="position >= current.stops.length - 1" @click="move(1)">下移</button>
				<picker v-if="days.length>1" :range="dayLabels" :value="index" @change="moveDay(Number($event.detail.value))"><view class="chip blue">移到其他天</view></picker>
			</view>
			<view class="row options">
				<button hover-class="none" class="chip danger" @click="removeStop">移除</button>
				<button hover-class="none" class="pill grow save-stop" :disabled="busy" @click="saveStop">保存安排</button>
			</view>
		</hako-sheet>

		<hako-sheet v-if="form === 'chooseDay'" title="添加到哪一天？" @close="close">
			<button hover-class="none" v-for="(d,i) in days" :key="i" class="field" @click="selectDay(i); add()">
				<text>第 {{ i+1 }} 天</text><text class="hint">{{ d.stops.length }} 站 ›</text>
			</button>
		</hako-sheet>
		<hako-sheet v-if="form === 'add'" title="选择站点" @close="close">
			<!-- #ifdef H5 -->
			<view class="hint">地图选点请在微信小程序中打开。</view>
			<travel-prompt v-if="!wishes.length" image="hearts" title="想去清单还是空的" action="去精选地图挑一站" @press="emit('browse')" />
			<!-- #endif -->
			<!-- #ifndef H5 -->
			<button hover-class="none" class="pill" @click="choose(addPoint,current.stops[0]?.place)">打开地图选点</button>
			<!-- #endif -->
			<view v-if="wishes.length" class="hint instruction">也可以按顺序点选想去的地点</view>
			<button hover-class="none" v-for="p in wishes" :key="placeKey(p)" class="between field" @click="toggle(p)">
				<text>{{ p.name }}</text><text class="accent">{{ picks.findIndex(v => placeKey(v) === placeKey(p)) + 1 || '+' }}</text>
			</button>
			<button hover-class="none" v-if="picks.length" class="pill" :disabled="busy" @click="append(picks)">添加 {{ picks.length }} 站</button>
		</hako-sheet>

		<hako-sheet v-if="form === 'origin'" title="住宿与起点" @close="close">
			<!-- #ifdef H5 -->
			<view class="hint">地图选点请在微信小程序中打开。</view>
			<view v-if="home" class="field">当前起点 · {{ home.name }}</view>
			<travel-prompt v-if="!wishes.length && !home && !current.origin" image="folded-map" title="先收藏一个起点" action="去精选地图挑选" @press="emit('browse')" />
			<button hover-class="none" v-for="p in wishes" :key="placeKey(p)" class="field" @click="setHome(p)">{{ p.name }}<text class="accent">设为起点</text></button>
			<!-- #endif -->
			<!-- #ifndef H5 -->
			<button hover-class="none" class="field" @click="choose(setHome,home || current.stops[0]?.place)">{{ home?.name || '从地图选择起点' }} ›</button>
			<!-- #endif -->
			<view v-if="home" class="between field">结束后返回起点<switch :checked="loop" :color="theme.accent" @change="loop = !loop" /></view>
			<button hover-class="none" v-if="home" class="chip" @click="home = null; loop = false">清除起点</button>
			<button hover-class="none" v-if="home || current.origin" class="pill" :disabled="busy" @click="commit({ ...current, origin:home, loop })">保存</button>
		</hako-sheet>

		<hako-sheet v-if="form === 'consent'" title="AI 推荐顺序" @close="close">
			<view class="field comparison">第 {{ index+1 }} 天 · {{ current.stops.length }} 站<view class="hint">{{ names(current) }}</view></view>
			<view class="hint">仅发送站点间距离、编号和顺序约束，不发送地名、坐标和备注。保留固定预约；AI 不可用时按直线距离比较。确认采用前不会更改行程。</view>
			<button hover-class="none" class="pill ask" :disabled="busy" @click="suggest(true)">生成建议</button>
		</hako-sheet>
		<hako-sheet v-if="form === 'compare' && proposal" title="比较路线" @close="close">
			<view class="hint">{{ byAi ? 'AI 建议' : '按直线距离优化' }} · 不移动固定预约，不含路况</view>
			<view class="field comparison">原顺序 · {{ km(proposal.before) }}<view class="hint">{{ names(current) }}</view></view>
			<view class="field comparison">建议顺序 · {{ km(proposal.after) }}<view class="hint">{{ names(proposal.day) }}</view></view>
			<button hover-class="none" v-if="proposal.same" class="pill" @click="close">保留原顺序</button>
			<button hover-class="none" v-else class="pill" :disabled="busy" @click="commit(proposal.day,true)">采用建议</button>
		</hako-sheet>

		<hako-sheet v-if="form === 'title'" title="编辑行程" @close="close">
			<input class="field" v-model="title" maxlength="48" placeholder="行程名称" />
			<picker mode="date" :value="start" @change="start = String($event.detail.value)"><view class="field">出发日期 · {{ start }}</view></picker>
			<view class="between field">天数<input class="minutes" type="number" maxlength="2" v-model="duration" /></view>
			<view v-if="trip.spaceId" class="hint">修改后需重新设置行程提醒。</view>
			<button hover-class="none" class="pill" :disabled="busy" @click="resize">保存</button>
			<button hover-class="none" class="chip danger" @click="removeTrip">删除行程</button>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, type PropType } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoTripReminder from '@/components/hako-trip-reminder/hako-trip-reminder.vue'
	import { useTheme } from '@/composables/useTheme'
	import { ApiError } from '@/api/request'
	import { travel, type Board, type Trip, type Place, type Stop, type Day, type Road, type Draft } from './api'
	import { art, path, emptyDay, period, placeKey, stop, stay, nextDate } from './guide'
	// #ifdef H5
	import TravelPrompt from './travel-prompt.vue'
	// #endif
	import { choose, toast, confirm, failure } from './actions'
	import StopFields from './stop-fields.vue'
	import { useAuthStore } from '@/stores/auth'
	import SpotNotes from './spot-notes.vue'
	import { dayColor, symbol } from './atlas-geometry'
	import TravelMap from './travel-map.vue'
	import ItinerarySheet from './itinerary-sheet.vue'

	const props = defineProps({
		trip: { type: Object as PropType<Trip>, required: true },
		spaceId: { type: String, required: true },
		board: { type: Object as PropType<Board>, required: true },
		first: { type: Number, required: true },
		wishes: { type: Array as PropType<Place[]>, required: true }
	})
	const emit = defineEmits<{
		wish: [p: Place]
		saved: [t: Trip]; reload: []; removed: []; browse: []; shareTrip:[trip:Trip]
	}>()
	const { theme } = useTheme()
	const index = ref(props.first)
	const auth = useAuthStore()
	const days = computed(() => props.trip.days)
	const blankDays = computed(() => days.value.filter(day => !day.stops.length).length)
	const totalStops = computed(() => days.value.reduce((sum,day)=>sum+day.stops.length,0))
	const available = computed(() => {
		const used = new Set(days.value.flatMap(day => day.stops.map(s => placeKey(s.place))))
		return props.wishes.filter(p => !used.has(placeKey(p)))
	})
	const dayLabels = computed(() => days.value.map((_,i) => '第 ' + (i+1) + ' 天'))
	const current = computed(() => days.value[index.value])
	const shown = computed(() => current.value ? [current.value] : days.value)
	const inspected = ref<Place>()
	const relatedPlace = computed(()=>{
		const stops = shown.value.flatMap(d=>d.stops)
		const key = inspected.value && placeKey(inspected.value)
		return stops.find(s=>placeKey(s.place)===key)?.place || stops[0]?.place
	})
	const hasPlaces = computed(() => shown.value.some(d => d.origin || d.stops.length))
	const hasLine = computed(() => shown.value.some(d => d.stops.length && path(d).length > 1))
	const busy = ref(false)
	const road = ref<Road>()
	const form = ref('')
	const selected = ref<Stop>()
	const position = ref(0)
	const picks = ref<Place[]>([])
	const title = ref(''), start = ref(''), duration = ref('')
	const home = ref<Place | null>(null), loop = ref(false)
	const undo = ref<Day>()
	const byAi = ref(false)
	const proposal = ref<{before:number; after:number; day:Day; same:boolean}>()

	function km(m: number) { return (m/1000).toFixed(1) + ' 公里' }
	function separation(a: Place,b: Place) {
		const rad = Math.PI / 180
		const h = Math.sin((a.latitude-b.latitude) * rad / 2) ** 2 +
			Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin((a.longitude-b.longitude) * rad / 2) ** 2
		const meters = Math.round(12742000 * Math.asin(Math.min(1,Math.sqrt(h))))
		return meters < 1000 ? meters + ' 米' : km(meters)
	}
	function names(day: Day) { return path(day).map(p => p.name).join(' → ') }
	function mine(p: Place) { return props.board.marks.some(m => m.mine && m.kind === 'wish' && m.target === placeKey(p)) }
	function close() { if (!busy.value) form.value = '' }
	function selectDay(day: number) {
		if (busy.value || index.value === day) return
		index.value = day
		inspected.value = undefined
		road.value = undefined
		undo.value = undefined
	}
	async function run(action: () => Promise<void>) {
		if (busy.value) return
		busy.value = true
		uni.showLoading({ title: '处理中', mask: true })
		try { await action() }
		catch (error) {
			uni.hideLoading()
			if (error instanceof ApiError && error.code === 'trip_changed') {
				if (await confirm('行程有变化','放弃本次未保存的编辑，重新查看最新安排？','刷新')) emit('reload')
			} else failure(error)
			return
		} finally { busy.value = false }
		uni.hideLoading()
	}
	function save(data: Draft, dayUndo?: Day) {
		const t = props.trip
		return run(async () => {
			const saved = await travel(t.spaceId).save(data,t)
			undo.value = dayUndo
			road.value = undefined
			form.value = ''
			if (index.value >= saved.days.length || saved.days.length === 1) index.value = 0
			emit('saved',saved)
		})
	}
	function commit(next: Day, reversible = false) {
		if (next.stops.length > 20) return toast('一天最多安排 20 站')
		const updated = days.value.map((d,i) => i === index.value ? next : d)
		return save({ ...props.trip, days: updated }, reversible ? current.value : undefined)
	}
	function applyPlan(planned:Day[]) {
		void save({ ...props.trip,days:planned })
	}
	function restore() { if (undo.value) commit(undo.value) }
	function inspect(place: Place, d: number, i: number) {
		if (!current.value) selectDay(d)
		if (i < 0) return origin()
		inspected.value = place
		position.value = i
		selected.value = { ...current.value.stops[i] }
		duration.value = String(selected.value.minutes)
		form.value = 'stop'
	}
	function changedStop() {
		const minutes = Number(duration.value)
		if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) { toast('停留时间为 1 至 1440 分钟'); return }
		if (selected.value) return { ...selected.value, minutes }
	}
	function saveStop() {
		const s = changedStop()
		if (!s) return
		const t = props.trip
		return run(async () => {
			const saved = await travel(t.spaceId).saveNote(t,index.value,position.value,s)
			undo.value = undefined
			form.value = ''
			emit('saved',saved)
		})
	}
	function move(offset: number) {
		const s = changedStop()
		if (!s) return
		const stops = [...current.value.stops]
		stops.splice(position.value,1)
		stops.splice(position.value + offset,0,s)
		commit({ ...current.value, stops })
	}
	function moveDay(day: number) {
		const s = changedStop(), t = props.trip
		if (!s || day === index.value) return
		if (days.value[day].stops.length >= 20) return toast('当天已有 20 站')
		const updated = t.days.map((d,i) => {
			if (i === day) return { ...d, stops: [...d.stops,s] }
			if (i === index.value) return { ...d, stops: d.stops.filter((_,j) => j !== position.value) }
			return d
		})
		save({ ...t, days: updated })
	}
	async function removeStop() {
		if (await confirm('移除站点？','地点备注也会一起移除。')) {
			commit({ ...current.value, stops: current.value.stops.filter((_,i) => i !== position.value) })
		}
	}
	function add() {
		if (!current.value) {
			form.value = 'chooseDay'
			return
		}
		picks.value = []
		form.value = 'add'
	}
	function toggle(place: Place) {
		const i = picks.value.findIndex(v => placeKey(v) === placeKey(place))
		if (i < 0) picks.value.push(place)
		else picks.value.splice(i,1)
	}
	function addPoint(place: Place) { append([...picks.value,place]) }
	function append(places: Place[]) {
		commit({ ...current.value, stops: [...current.value.stops,...places.map(p => stop(p))] })
	}
	function origin() {
		home.value = current.value.origin
		loop.value = current.value.loop
		form.value = 'origin'
	}
	function setHome(place: Place) { home.value = place }
	async function trace() {
		if (!await confirm('查询驾车路线','将当天途经点坐标发送给腾讯位置服务。仅作规划参考，不用于导航。','查询')) return
		const points = path(current.value)
		run(async () => { road.value = await travel(props.trip.spaceId).road(points) })
	}
	async function suggest(ai: boolean) {
		const t = props.trip
		if (!current.value) return
		close()
		await run(async () => {
			const result = await travel(t.spaceId).suggest(t,index.value,ai)
			const same = result.order.every((v,i) => v === i)
			byAi.value = result.byAi
			if (ai && !result.byAi) toast('已按直线距离优化')
			proposal.value = { ...result, same, day: { ...current.value, stops: result.order.map(i => current.value.stops[i]) } }
			form.value = 'compare'
		})
	}
	function editTitle() {
		title.value = props.trip.title
		start.value = props.trip.startDate
		duration.value = String(days.value.length)
		form.value = 'title'
	}
	async function resize() {
		const count = Number(duration.value)
		if (!title.value.trim() || !Number.isInteger(count) || count < 1 || count > 30) return toast('填写名称与 1 至 30 天的天数')
		if (days.value.slice(count).some(d => d.stops.length || d.origin)) return toast('请先移走超出天数的地点和起点')
		save({ title: title.value.trim(), startDate: start.value, days: Array.from({ length: count },(_,i) => days.value[i] || emptyDay()) })
	}
	async function removeTrip() {
		const t = props.trip
		if (await confirm('删除这次旅行？',t.spaceId ? '两人的行程和提醒都将删除，关联的纪念日保留。' : '删除个人行程和其中的备注，不影响已分享的双人副本。','删除')) {
			run(async () => { await travel(t.spaceId).remove(t); emit('removed') })
		}
	}
</script>

<style scoped>
	@import './travel.css';
	.ask { margin-top: 16px; }
	.journey { background: white; min-height: 84vh; padding-bottom: calc(92px + env(safe-area-inset-bottom)); }
	.sheet { position:relative; padding:8px 16px 20px; margin-top:-8px; background:#fff; border-radius:26px 26px 0 0; box-shadow:0 -5px 18px #213e641c; }
	.sheet.bare { padding-top:20px; margin:0; box-shadow:none; }
	.grip { width:36px; height:4px; border-radius:4px; background:#e4e4e7; margin:0 auto 12px; }
	.summary { gap:12px; margin-bottom:16px; }
	.visibility { margin:-9px 0 10px; min-height:34px; }
	.visibility .hint,.share-trip { gap:5px; font-size:13px; }
	.share-trip { font-weight:600; }
	.journey .headline { font-size:22px; font-weight:700; line-height:1.32; color:#18181b; }
	.meta { flex-wrap:wrap; gap:4px; margin-top:5px; font-size:13px; line-height:20px; color:#71717a; font-variant-numeric:tabular-nums; }
	.meta text:last-child { white-space:nowrap; }
	.meta .dot { width:3px; height:3px; flex:none; background:#b4b4bc; border-radius:50%; margin:0 3px; }
	.journey .summary .chip { gap:5px; padding:0 12px; font-size:14px; font-weight:600; align-self:flex-start; }
	.journey .blue,.journey .soft { background:var(--soft); }
	.journey .planner { width: 100%; border-radius: 16px; background: #f4f6fa; margin: 12px 0; padding: 12px 14px; gap: 12px; text-align: left; }
	.journey .chip { min-height: 44px; gap: 4px; }
	.day-tabs { white-space:nowrap; margin:0 0 14px; border-radius:26px; background:#f4f4f5; }
	.day-rail { display:flex; padding:4px; gap:2px; }
	.day-rail .overview,.day-rail .day-tab { flex:1 0 94px; height:44px; color:#52525b; font-size:15px; font-weight:500; border-radius:24px; gap:7px; }
	.day-rail .overview { flex-basis:76px; --tab-color:var(--accent); }
	.day-rail.three .day-tab { flex-basis:84px; gap:5px; }
	.day-rail.three .overview { flex-basis:68px; }
	.day-rail .chosen { background:var(--tab-color); color:white; font-weight:650; box-shadow:0 2px 6px #1e385423; }
	.day-count { min-width:20px; height:20px; line-height:20px; box-sizing:border-box; padding:0 4px; text-align:center; border-radius:10px; background:#e4e4e7; color:#606069; font-size:12px; font-weight:600; }
	.chosen .day-count { color:white; background:#ffffff36; }
	.origin { margin:8px 0; }
	.day-list { --rail:36px; }
	.day-list + .day-list { margin-top:16px; padding-top:8px; border-top:1px solid #ededf0; }
	.day-list .day-heading { width:100%; gap:8px; text-align:left; color:var(--day); font-size:17px; font-weight:650; margin-bottom:4px; }
	.day-heading .hint { font-weight:400; }
	.station { position:relative; }
	.station.linked::before { content:''; position:absolute; top:32px; bottom:-32px; left:11px; width:2px; background:#e4e4e7; }
	.journey .stop { gap:8px; min-height:64px; }
	.journey .point { position:relative; gap:12px; text-align:left; padding:4px 0 4px var(--rail); }
	.num { position:absolute; left:0; top:50%; transform:translateY(-50%); width:24px; line-height:24px; text-align:center; font-size:13px; font-weight:650; border-radius:50%; background:var(--day); box-shadow:0 0 0 3px white; color:white; }
	.photo { flex:none; width:50px; height:50px; border-radius:15px; overflow:hidden; }
	.spot-title,.memo text { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; }
	.spot-title { font-size:17px; line-height:1.35; color:#18181b; }
	.timing { gap:4px; color:#71717a; font-size:13px; line-height:19px; margin-top:5px; flex-wrap:wrap; }
	.at { color:var(--day); font-weight:600; margin-right:2px; }
	.stay { white-space:nowrap; }
	.arrange { flex:none; }
	.arrange view { min-height:32px; padding:0 11px; border-radius:18px; font-size:13px; font-weight:550; gap:4px; }
	.add-stop { background:var(--soft); color:var(--accent); }
	.edit-stop { background:#f4f4f5; color:#52525b; }
	.journey .memo { margin:5px 0 0 var(--rail); min-height:44px; background:#f5f5f7; color:#45454e; text-align:left; padding:10px 12px; border-radius:14px; font-size:14px; line-height:22px; gap:8px; }
	.memo text { white-space:pre-line; overflow-wrap:anywhere; }
	.connector { position:relative; min-height:36px; padding-left:var(--rail); gap:12px; font-size:13px; color:#71717a; }
	.direction { position:absolute; left:0; width:24px; height:20px; background:white; border-radius:50%; transform:rotate(90deg); }
	.connector::after { content:''; flex:1; height:1px; background:#f0f0f2; }
	.options { margin: 12px 0; flex-wrap: wrap; }
	.journey .field.comparison { display: block; line-height: 1.8; }
	.instruction { margin: 14px 0; }
	.unplanned { text-align: center; margin: 24px auto 12px; }
	.unplanned image { width: 144px; height: min(18vh,144px); margin: 0 auto 6px; }
	.unplanned .strong { font-size: 18px; }
	.unplanned .hint { margin: 6px 0 18px; font-size: 14px; }
	.unplanned .pill { width: 170px; margin: auto; }
	.journey .footer { gap: 8px; }
	.journey .footer .pill { white-space: nowrap; font-size: 15px; padding: 0 14px; }
	.minutes { width: 70px; text-align: right; }
	@media (max-width: 359px) {
		.journey .footer .pill { padding: 0 9px; gap: 4px; font-size: 14px; }
		.journey .chip { padding: 0 9px; }
		.journey .headline { font-size:20px; }
		.journey .summary .chip { padding:0 10px; font-size:13px; }
		.meta { gap:4px; font-size:13px; }
		.day-list { --rail:32px; }
		.journey .point { gap:9px; }
		.photo { width:48px; height:48px; border-radius:13px; }
		.spot-title { font-size:16px; }
		.arrange view { padding:0 8px; }
	}
</style>
