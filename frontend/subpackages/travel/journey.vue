<template>
	<view class="journey" :style="{ '--accent': theme.accent, '--tint': theme.tint, '--soft': theme.accent + '16' }">
		<view class="summary">
			<image class="landscape" :src="tripScene(trip)" mode="aspectFill" />
			<view class="summary-shade" />
			<view class="trip-info">
				<view class="headline ink">{{ trip.title }}</view>
				<view class="row eyebrow-line">
					<hako-icon :name="trip.spaceId ? 'users' : 'lock'" :size="15" color="#183c61" />
					<text>{{ trip.spaceId ? '双人行程' : '个人行程' }}</text>
					<text>·</text>
					<text>{{ period(trip.startDate,days.length) }}</text>
				</view>
			</view>
		</view>
		<view class="sheet">
			<view class="route-heading row">
				<text class="strong">{{ !current ? '全部路线' : days.length === 1 ? '当日路线' : '第 ' + (index + 1) + ' 天' }}</text>
				<text class="grow hint">{{ current ? current.stops.length : totalStops }} 站</text>
				<button v-if="hasPlaces" class="center map-toggle" hover-class="none" :aria-expanded="showMap" @click="showMap = !showMap">
					<hako-icon name="map" :size="16" :color="theme.accent" />{{ showMap ? '收起' : '地图' }}
				</button>
				<button class="center edit-trip-btn" hover-class="none" @click="editTitle"><hako-icon name="edit" :size="15" :color="theme.accent" />编辑行程</button>
			</view>
			<view v-if="!trip.spaceId && spaceId" class="between visibility">
				<view class="row hint"><hako-icon name="lock" :size="14" color="#71717a" />仅自己可见</view>
				<button hover-class="none" class="row accent touch share-trip" :disabled="busy" @click="emit('shareTrip',trip)">
					<hako-icon :name="trip.sharedId ? 'users' : 'plane'" :size="15" :color="theme.accent" />{{ trip.sharedId ? '查看双人副本' : '分享给另一半' }}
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
			<view v-if="hasPlaces && showMap" class="map-frame">
				<travel-map :days="shown" :day-index="index" :road="road" @select="inspect" />
			</view>
			<button hover-class="none" v-if="current && current.origin" class="between origin-bar" @click="origin">
				<view class="row grow origin-copy">
					<hako-icon name="pin" :size="15" :color="theme.accent" />
					<text class="ellipsis">从 {{ current.origin.name }} 出发{{ current.loop ? ' · 结束后返回' : '' }}</text>
				</view>
				<text class="accent small origin-edit">修改 ›</text>
			</button>
			<view v-if="road && current" class="hint estimate">驾车约 {{ road.minutes }} 分钟 · {{ km(road.meters) }}</view>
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
							<text class="num">{{ String(i+1).padStart(2,'0') }}</text>
							<place-thumb :place="s.place" :size="64" />
							<view class="grow">
								<view class="strong spot-title"><text v-if="s.at" class="at">{{ s.at }} · </text>{{ s.place.name }}</view>
								<view class="timing">停留 {{ stay(s.minutes) }}</view>
								<view v-if="s.note" class="memo-text">{{ s.note }}</view>
							</view>
						</button>
						<button class="center touch arrange" hover-class="none" :aria-label="((s.note || s.at) ? '编辑安排：' : '添加安排：')+s.place.name" @click="inspect(s.place,d,i)">
							<hako-icon name="edit" :size="18" color="#667d95" />
						</button>
					</view>
					<view v-if="day.stops[i+1]" class="row connector">
						<view class="row dist-chip">
							<hako-icon name="down" :size="13" color="#8197ab" />
							<text>直线约 {{ separation(s.place,day.stops[i+1].place) }}</text>
						</view>
					</view>
				</view>
			</view>
			<view v-if="current" class="row options" :class="{ center: !current.stops.length }">
				<button hover-class="none" class="chip" @click="origin"><hako-icon name="pin" :size="15" />住宿与起点</button>
				<button hover-class="none" v-if="current.stops.length > 1" class="chip" @click="suggest(false)"><hako-icon name="swap" :size="15" />按距离优化</button>
				<button hover-class="none" v-if="hasLine && board.roadEnabled" class="chip" :disabled="busy" @click="trace">查驾车路线</button>
				<button hover-class="none" v-if="undo" class="chip" @click="restore">撤销调整</button>
			</view>
			<hako-trip-reminder v-if="trip.spaceId" :space-id="trip.spaceId" :trip-id="trip.id" :version="trip.version" :title="trip.title" />
		</view>
		<spot-notes v-if="relatedPlace" :near="relatedPlace" :places="shownPlaces" topic="攻略" />
		<view v-if="!current || current.stops.length" class="row footer">
			<button hover-class="none" v-if="current && current.stops.length > 1" class="pill soft grow recommend" :disabled="busy" @click="form='consent'"><hako-icon name="glints" :size="17" :color="theme.accent"/>AI 推荐顺序</button>
			<button hover-class="none" class="pill grow" :disabled="busy" @click="add"><hako-icon :name="current ? 'add' : 'calendar'" color="#fff" :size="18" />{{ current ? '添加站点' : '选择一天' }}</button>
		</view>
		<itinerary-sheet v-if="form === 'itinerary' && trip.spaceId" :key="trip.version" :trip="trip" :space-id="trip.spaceId"
			:places="available" :saving="busy" @close="close" @reload="emit('reload')" @apply="applyPlan" />
		<hako-sheet travel v-if="form === 'stop' && selected" :title="selected.place.name" @close="close">
			<view class="between stop-meta-row">
				<place-thumb :place="selected.place" :size="44" />
				<view class="grow">
					<picker :disabled="busy || current.stops.length < 2" :range="stationNames" :value="position" @change="move(Number($event.detail.value) - position)">
						<view class="row stop-index">第 {{ index+1 }} 天 · 第 {{ position+1 }} 站<hako-icon v-if="current.stops.length > 1" name="down" :size="14" :color="theme.accent" /></view>
					</picker>
					<view v-if="selected.place.address" class="stop-addr">{{ selected.place.address }}</view>
				</view>
				<view class="row stop-head-actions">
					<button hover-class="none" class="center head-pill" :style="{ color: theme.accent }" @click="openLocation(selected.place)">
						<hako-icon name="pin" :size="13" :color="theme.accent" /><text>位置</text>
					</button>
					<button hover-class="none" v-if="spaceId" class="center head-pill" :class="{ marked: mine(selected.place) }" :style="mine(selected.place) ? { color: theme.accent, backgroundColor: theme.tint } : undefined" @click="emit('wish',selected.place)">
						<hako-icon :name="mine(selected.place) ? 'bookmarkOn' : 'bookmark'" :size="13" :color="mine(selected.place) ? theme.accent : '#52525b'" /><text>{{ mine(selected.place) ? '已想去' : '想去' }}</text>
					</button>
				</view>
			</view>
			<stop-fields :note="selected.note" :at="selected.at" :duration="duration" :signed-in="auth.signedIn" :shared="!!trip.spaceId"
				:previous="current.stops[position-1]" :next="current.stops[position+1]"
				@note="selected.note=$event" @at="selected.at=$event" @duration="duration=$event" />
			<view class="row order-row">
				<button hover-class="none" class="center order-btn" :disabled="busy || position <= 0" @click="move(-1)"><view class="up"><hako-icon name="down" :size="14" /></view>上移</button>
				<button hover-class="none" class="center order-btn" :disabled="busy || position >= current.stops.length - 1" @click="move(1)"><hako-icon name="down" :size="14" />下移</button>
				<picker v-if="days.length>1" :range="dayLabels" :value="index" @change="moveDay(Number($event.detail.value))"><view class="center order-btn move-day"><hako-icon name="swap" :size="14" :color="theme.accent" />移到其他天</view></picker>
			</view>
			<view class="row sticky-sheet-actions">
				<button hover-class="none" class="center sheet-remove" @click="removeStop">移除</button>
				<button hover-class="none" class="center grow sheet-save" :disabled="busy" @click="saveStop">保存安排</button>
			</view>
		</hako-sheet>

		<hako-sheet travel v-if="form === 'chooseDay'" title="添加到哪一天？" @close="close">
			<button hover-class="none" v-for="(d,i) in days" :key="i" class="field" @click="selectDay(i); add()">
				<view class="row grow">
					<place-thumb v-if="d.stops.length" :place="d.stops[0].place" />
					<view class="grow">
						<view class="strong">第 {{ i+1 }} 天 · {{ nextDate(trip.startDate,i).slice(5) }}</view>
						<view class="hint ellipsis">{{ d.stops.length ? names(d) : '待安排' }}</view>
					</view>
				</view>
				<text class="hint">{{ d.stops.length }} 站 ›</text>
			</button>
		</hako-sheet>
		<hako-sheet travel v-if="form === 'add'" title="选择站点" @close="close">
			<view class="hint day-caption">第 {{ index+1 }} 天 · {{ nextDate(trip.startDate,index) }}</view>
			<!-- #ifdef H5 -->
			<view class="hint">地图选点请在微信小程序中打开。</view>
			<travel-prompt v-if="!wishes.length" image="hearts" title="想去清单还是空的" action="去精选地图挑一站" @press="emit('browse')" />
			<!-- #endif -->
			<!-- #ifndef H5 -->
			<button hover-class="none" class="pill soft" @click="choose(addPoint, pickAnchor)">
				<hako-icon name="pin" :color="theme.accent" :size="17" />在微信地图中选点
			</button>
			<!-- #endif -->
			<view v-if="wishes.length" class="strong instruction">从想去清单按顺序勾选</view>
			<scroll-view v-if="wishes.length" scroll-y class="pick-list">
				<button hover-class="none" v-for="p in wishes" :key="placeKey(p)" class="between field" :class="{ added: inCurrentDay(p) }" :disabled="inCurrentDay(p)" @click="toggle(p)">
					<place-thumb :place="p" />
					<view class="grow wish-pick-copy">
						<view class="ellipsis">{{ p.name }}</view>
						<view v-if="p.address" class="hint ellipsis">{{ p.address }}</view>
					</view>
					<text v-if="inCurrentDay(p)" class="hint">已在当天</text>
					<text v-else-if="pickNumbers[placeKey(p)]" class="center pick-badge">{{ pickNumbers[placeKey(p)] }}</text>
					<view v-else class="center pick-badge available"><hako-icon name="add" :size="16" :color="theme.accent" /></view>
				</button>
			</scroll-view>
			<button hover-class="none" v-if="picks.length" class="pill" :disabled="busy" @click="append(picks)">添加 {{ picks.length }} 站</button>
		</hako-sheet>

		<hako-sheet travel v-if="form === 'origin'" title="住宿与起点" @close="close">
			<view class="hint day-caption">第 {{ index+1 }} 天 · {{ nextDate(trip.startDate,index) }}</view>
			<!-- #ifdef H5 -->
			<view class="hint">地图选点请在微信小程序中打开。</view>
			<view v-if="home" class="field">当前起点 · {{ home.name }}</view>
			<travel-prompt v-if="!wishes.length && !otherOrigins.length && !home && !current.origin" image="folded-map" title="先收藏一个起点" action="去精选地图挑选" @press="emit('browse')" />
			<!-- #endif -->
			<!-- #ifndef H5 -->
			<button hover-class="none" class="between field" @click="choose(setHome, home || pickAnchor)">
				<view class="row grow origin-pick">
					<place-thumb v-if="home" :place="home" :size="52" />
					<hako-icon v-else name="pin" :size="18" :color="theme.accent" />
					<view class="grow">
						<view class="strong ellipsis">{{ home?.name || '从微信地图选择起点 / 酒店' }}</view>
						<view v-if="home" class="hint ellipsis">当前起点{{ home.address ? ' · ' + home.address : '' }}</view>
					</view>
				</view>
				<text class="accent">{{ home ? '重选' : '选点' }} ›</text>
			</button>
			<!-- #endif -->
			<template v-if="otherOrigins.length">
				<view class="hint instruction">沿用本次行程的住宿 / 起点</view>
				<button hover-class="none" v-for="item in otherOrigins" :key="placeKey(item.place)" class="between field" @click="setHome(item.place)">
					<place-thumb :place="item.place" />
					<text class="grow ellipsis">{{ item.place.name }}</text>
					<text class="accent">第 {{ item.day + 1 }} 天 · 沿用</text>
				</button>
			</template>
			<template v-if="wishes.length">
				<view class="strong instruction">从想去清单选择起点</view>
				<scroll-view scroll-y class="origin-wishes">
					<button hover-class="none" v-for="p in wishes" :key="placeKey(p)" class="between field" @click="setHome(p)">
						<place-thumb :place="p" />
						<text class="grow ellipsis">{{ p.name }}</text><text class="chip blue">设为起点</text>
					</button>
				</scroll-view>
			</template>
			<view v-if="home" class="between field">结束后返回起点<switch :checked="loop" :color="theme.accent" @change="onLoopChange" /></view>
			<button hover-class="none" v-if="home" class="center touch clear-origin hint" @click="home = null; loop = false">清除起点</button>
			<button hover-class="none" v-if="home || current.origin" class="pill" :disabled="busy" @click="commit({ ...current, origin:home, loop })">保存</button>
		</hako-sheet>

		<hako-sheet travel v-if="form === 'consent'" title="AI 推荐顺序" @close="close">
			<view class="field comparison">第 {{ index+1 }} 天 · {{ current.stops.length }} 站<view class="hint">{{ names(current) }}</view></view>
			<view class="row advice"><hako-icon name="shield" :size="18" :color="theme.accent" /><text class="grow">只发送站点编号、距离和顺序约束，不发送地名、坐标和备注。</text></view>
			<view class="row advice"><hako-icon name="time" :size="18" :color="theme.accent" /><text class="grow">保留固定预约。AI 不可用时按直线距离比较。</text></view>
			<view class="row advice"><hako-icon name="glints" :size="18" :color="theme.accent" /><text class="grow">先查看建议，确认采用后才会更改行程。</text></view>
			<button hover-class="none" class="pill ask" :disabled="busy" @click="suggest(true)"><hako-icon name="glints" color="#fff" :size="18" />{{ busy ? '正在比较…' : '生成建议' }}</button>
		</hako-sheet>
		<hako-sheet travel v-if="form === 'compare' && proposal" title="比较路线" @close="close">
			<view class="hint">{{ byAi ? 'AI 建议' : '按直线距离优化' }} · 不移动固定预约，不含路况</view>
			<view v-if="proposal.before > proposal.after" class="gain">
				<view class="strong">少走 {{ distanceSaved(proposal.before - proposal.after) }}</view>
				<view class="hint">按直线距离估算</view>
			</view>
			<view class="field comparison"><view class="between strong">原顺序<text>{{ km(proposal.before) }}</text></view><view class="hint">{{ names(current) }}</view></view>
			<view class="field comparison suggested"><view class="between strong accent">建议顺序<text>{{ km(proposal.after) }}</text></view><view class="hint">{{ names(proposal.day) }}</view></view>
			<button hover-class="none" v-if="proposal.same" class="pill" @click="close">保留原顺序</button>
			<button hover-class="none" v-else class="pill" :disabled="busy" @click="commit(proposal.day,true)">采用建议</button>
		</hako-sheet>

		<hako-sheet travel v-if="form === 'title'" title="编辑行程" @close="close">
			<view class="strong small">行程名称</view>
			<view class="row field">
				<hako-icon name="edit" :size="17" :color="theme.accent" />
				<input class="grow" v-model="title" maxlength="48" placeholder="行程名称" />
			</view>
			<view class="strong small">出发日期</view>
			<picker mode="date" :value="start" @change="start = String($event.detail.value)">
				<view class="row field">
					<hako-icon name="calendar" :size="17" :color="theme.accent" />
					<text class="grow">{{ start }}</text><hako-icon name="down" :size="16" />
				</view>
			</picker>
			<view class="between field">行程天数<view class="row"><input class="minutes" type="number" maxlength="2" v-model="duration" />天</view></view>
			<view v-if="trip.spaceId" class="hint">修改后需重新设置行程提醒。</view>
			<button hover-class="none" class="pill ask" :disabled="busy" @click="resize">保存</button>
			<button hover-class="none" class="center touch danger remove-trip" @click="removeTrip">删除行程</button>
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
	import { art, path, emptyDay, period, placeKey, stop, stay, nextDate, separation } from './guide'
	// #ifdef H5
	import TravelPrompt from './travel-prompt.vue'
	// #endif
	import { choose, toast, confirm, failure, openLocation } from './actions'
	import StopFields from './stop-fields.vue'
	import { reordered } from './route-edit'
	import { useAuthStore } from '@/stores/auth'
	import SpotNotes from './spot-notes.vue'
	import { dayColor } from './atlas-geometry'
	import { tripScene } from './breeze'
	import PlaceThumb from './place-thumb.vue'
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
	const showMap = ref(props.first === -1)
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
	const pickAnchor = computed(() => {
		const stops = current.value?.stops || []
		return stops[stops.length - 1]?.place || current.value?.origin || days.value.flatMap(d => d.stops)[0]?.place
	})
	const currentKeys = computed(() => new Set((current.value?.stops || []).map(s => placeKey(s.place))))
	function inCurrentDay(place: Place) { return currentKeys.value.has(placeKey(place)) }
	const otherOrigins = computed(() => {
		const seen = new Set<string>()
		const list: { day: number; place: Place }[] = []
		const activeKey = home.value ? placeKey(home.value) : ''
		for (let i = 0; i < days.value.length; i++) {
			const origin = days.value[i].origin
			if (!origin || i === index.value) continue
			const key = placeKey(origin)
			if (key === activeKey || seen.has(key)) continue
			seen.add(key)
			list.push({ day: i, place: origin })
		}
		return list
	})
	const shown = computed(() => current.value ? [current.value] : days.value)
	const inspected = ref<Place>()
	const shownPlaces = computed(() => shown.value.flatMap(day => day.stops.map(stop => stop.place)))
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
	const stationNames = computed(() => current.value?.stops.map((s,i) => '第 ' + (i+1) + ' 站 · ' + s.place.name) ?? [])
	const picks = ref<Place[]>([])
	const pickNumbers = computed(() => Object.fromEntries(picks.value.map((place,i) => [placeKey(place),i+1])))
	const title = ref(''), start = ref(''), duration = ref('')
	const home = ref<Place | null>(null), loop = ref(false)
	const undo = ref<Day>()
	const byAi = ref(false)
	const proposal = ref<{before:number; after:number; day:Day; same:boolean}>()

	function distanceSaved(m: number) { return m < 1000 ? Math.round(m) + ' 米' : km(m) }
	function km(m: number) { return (m/1000).toFixed(1) + ' 公里' }
	function names(day: Day) { return path(day).map(p => p.name).join(' → ') }
	function mine(p: Place) { return props.board.marks.some(m => m.mine && m.kind === 'wish' && m.target === placeKey(p)) }
	function close() { if (!busy.value) form.value = '' }
	function selectDay(day: number) {
		if (busy.value || index.value === day) return
		index.value = day
		if (day === -1) showMap.value = true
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
		if (!offset || busy.value) return
		const stops = [...current.value.stops]
		stops[position.value] = s
		commit({ ...current.value, stops: reordered(stops,position.value,position.value + offset) }, true)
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
		if (inCurrentDay(place)) return
		const i = picks.value.findIndex(v => placeKey(v) === placeKey(place))
		if (i < 0) picks.value.push(place)
		else picks.value.splice(i,1)
	}
	function addPoint(place: Place) {
		if (inCurrentDay(place)) return toast('该地点已在当天行程中')
		const key = placeKey(place)
		const merged = picks.value.some(v => placeKey(v) === key) ? [...picks.value] : [...picks.value, place]
		append(merged)
	}
	function append(places: Place[]) {
		commit({ ...current.value, stops: [...current.value.stops,...places.map(p => stop(p))] })
	}
	function origin() {
		home.value = current.value.origin
		loop.value = current.value.loop
		form.value = 'origin'
	}
	function setHome(place: Place) { home.value = place }
	function onLoopChange(e: Event) {
		const detail = (e as unknown as { detail?: { value?: boolean } }).detail
		loop.value = detail ? Boolean(detail.value) : !loop.value
	}
	async function trace() {
		if (!await confirm('查询驾车路线','将当天途经点坐标发送给腾讯位置服务。仅作规划参考，不用于导航。','查询')) return
		const points = path(current.value)
		run(async () => {
			road.value = await travel(props.trip.spaceId).road(points)
			showMap.value = true
		})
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
	.origin-bar {
		width: 100%; margin: 8px 0 6px; padding: 9px 11px; gap: 10px;
		background: #f2f7fc; border: 1px solid #dfeaf6; border-radius:16px; font-size: 12.5px; color: #475569;
		box-sizing: border-box;
	}
	.origin-copy { gap: 6px; min-width: 0; }
	.origin-edit { flex: none; font-weight: 550; }
	.ask { margin-top: 16px; }
	.stop-meta-row { gap:10px; margin-bottom:18px; }
	.stop-index { min-height:32px; gap:4px; font-size:14px; font-weight:600; color:#27272a; }
	.stop-addr { margin-top:3px; font-size:12px; line-height:17px; color:#71717a; }
	.stop-head-actions { gap:4px; flex:none; }
	.head-pill { height:44px; padding:0 8px; gap:3px; border-radius:20px; background:#f5f7fa; border:6px solid transparent; border-width:6px 0; background-clip:padding-box; font-size:12px; font-weight:550; color:#3f3f46; box-sizing:border-box; }
	.order-row { margin-top:14px; gap:8px; }
	.order-btn { flex:1; height:44px; padding:0 8px; gap:4px; border-radius:14px; background:#f5f7fa; font-size:13px; color:#3f3f46; }
	.order-btn.move-day { color:var(--accent); background:var(--tint); font-weight:600; }
	.sticky-sheet-actions {
		position: sticky; bottom: calc(0px - max(20px, env(safe-area-inset-bottom) + 10px)); z-index: 3;
		gap: 10px; margin: 12px calc(0px - clamp(16px, 5vw, 20px)) calc(0px - max(20px, calc(env(safe-area-inset-bottom) + 10px)));
		padding: 12px clamp(16px, 5vw, 20px) max(14px, calc(env(safe-area-inset-bottom) + 8px));
		background: #ffffff; border-top: 1px solid #dfeaf6;
	}
	.sheet-remove {
		height: 44px; padding: 0 18px; border-radius:24px; flex: none;
		background: #fff1f3;
		color: #be123c; font-size: 14px; font-weight: 600;
	}
	.sheet-save {
		height: 44px; border-radius:24px;
		background: var(--accent); color: #ffffff; font-size: 15px; font-weight: 600;
	}
	.pick-list { max-height: 36vh; }
	.origin-wishes { max-height: 28vh; }
	.origin-pick { gap: 8px; min-width: 0; }
	.wish-pick-copy { min-width: 0; text-align: left; }
	.field.added { opacity: 0.56; }
	.pick-badge { flex:none; font-size:13px; font-weight:600; width:25px; height:25px; border-radius:50%; background:var(--accent); color:white; }
	.pick-badge.available { background:var(--tint); }
	.journey { background: #f2f7fc; min-height: 84vh; padding-bottom: calc(92px + env(safe-area-inset-bottom)); }
	.sheet { position:relative; padding:14px 16px 20px; margin-top:-24px; background:white; border-radius:26px 26px 0 0; }
	.summary { position:relative; display:flex; align-items:flex-end; min-height:clamp(220px,61vw,275px); padding:102px 20px 53px; box-sizing:border-box; background:#e1f3ff; }
	.landscape,.summary-shade { position:absolute; inset:0; width:100%; height:100%; }
	.summary-shade { background:linear-gradient(98deg,#dcefffed,#dcefffab 40%,transparent 82%),linear-gradient(#d4ecff80,transparent 45%); }
	.trip-info { position:relative; max-width:88%; }
	.eyebrow-line { margin-top:12px; gap:5px; font-size:13px; line-height:18px; color:#153958; font-weight:550; flex-wrap:wrap; }
	.route-heading { min-height:44px; margin:0 0 12px; }
	.route-heading .strong { font-size:19px; }
	.edit-trip-btn,.map-toggle { min-height:36px; padding:0 12px; gap:4px; border-radius:22px; background:var(--tint); color:var(--accent); font-size:13px; font-weight:600; }
	.map-toggle { background:white; padding:0 6px; }
	.map-frame { margin:0 0 16px; overflow:hidden; border-radius:16px; }
	.estimate { margin:0 0 14px; }
	.gain { margin:20px 0; }
	.gain .strong { font-size:25px; color:#153958; margin-bottom:8px; }
	.journey .comparison:not(.suggested) { background:white; border:1px solid #deeaf5; }
	.comparison .hint { margin-top:8px; }
	.comparison .strong text { font-size:17px; font-variant-numeric:tabular-nums; }
	.advice { margin:14px 0; align-items:flex-start; gap:11px; font-size:14px; line-height:1.65; color:#3c536e; }
	.up { transform:rotate(180deg); }
	.day-caption { margin:-3px 0 14px; }
	.clear-origin { margin:auto; }
	.journey .order-row { justify-content:space-between; gap:4px; }
	.journey .comparison.suggested { box-shadow: inset 0 0 0 1px var(--accent); background:var(--tint); }
	.journey .pick-list .field,.journey .origin-wishes .field { padding:8px 0; background:white; border-bottom:1px solid #edf3fa; border-radius:0; margin:0; gap:12px; }
	.pick-list,.origin-wishes { margin:8px 0 15px; }
	.visibility { margin:-6px 0 12px; min-height:34px; }
	.visibility .hint,.share-trip { gap:5px; font-size:12.5px; }
	.share-trip { font-weight:600; }
	.journey .headline { font-size:32px; line-height:1.3; padding-bottom:8px; text-shadow:0 1px 6px #ecfaff; }
	.journey .planner { width: 100%; border-radius:16px; background: #f2f7fc; border: 1px solid #dfeaf6; margin: 12px 0; padding: 11px 13px; gap: 12px; text-align: left; }
	.journey .chip { min-height: 36px; height: 36px; border-radius:24px; padding: 0 10px; font-size: 13px; font-weight: 500; gap: 4px; }
	.day-tabs { white-space:nowrap; margin:0 0 14px; border-radius:16px; background:#f2f7fc; border:1px solid #dfeaf6; }
	.day-rail { display:flex; padding:3px; gap:3px; }
	.day-rail .overview,.day-rail .day-tab { flex:1 0 92px; height:38px; color:#465d72; font-size:14px; font-weight:500; border-radius:8px; gap:6px; }
	.day-rail .overview { flex-basis:74px; --tab-color:#15263b; }
	.day-rail.three .day-tab { flex-basis:82px; gap:5px; }
	.day-rail.three .overview { flex-basis:66px; }
	.day-rail .chosen { background:var(--tab-color); color:white; font-weight:600; box-shadow:0 1px 4px rgba(15, 23, 42, .14); }
	.day-count { min-width:19px; height:19px; line-height:19px; box-sizing:border-box; padding:0 4px; text-align:center; border-radius:5px; background:#dfeaf6; color:#465d72; font-size:11.5px; font-weight:600; font-variant-numeric:tabular-nums; }
	.chosen .day-count { color:white; background:#ffffff30; }
	.day-list { --rail:36px; }
	.day-list + .day-list { margin-top:16px; padding-top:10px; border-top:1px solid #dfeaf6; }
	.day-list .day-heading { width:100%; gap:8px; text-align:left; color:#15263b; font-size:16px; font-weight:650; margin-bottom:4px; }
	.day-heading .hint { font-weight:400; }
	.station { position:relative; }
	.station.linked::before { content:''; position:absolute; top:36px; bottom:-32px; left:12px; border-left:1px dashed #a4c3df; }
	.journey .stop { gap:8px; min-height:60px; }
	.journey .point { position:relative; gap:11px; text-align:left; padding:4px 0 4px var(--rail); }
	.num {
		position:absolute; left:0; top:50%; transform:translateY(-50%);
		width:24px; height:24px; line-height:24px; text-align:center;
		font-size:11.5px; font-weight:700; font-variant-numeric:tabular-nums;
		border-radius:50%; background:var(--day);
		box-shadow:0 0 0 3px white; color:white; box-sizing:border-box;
	}
	.spot-title,.memo-text { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; }
	.spot-title { font-size:15.5px; font-weight:600; line-height:1.35; color:#15263b; }
	.timing { gap:4px; color:#627389; font-size:12px; line-height:18px; margin-top:4px; flex-wrap:wrap; }
	.at { color:var(--accent); font-weight:650; font-variant-numeric:tabular-nums; }
	.stay { white-space:nowrap; }
	.arrange { flex:none; width:44px; margin-right:-8px; }
	.memo-text { margin-top:4px; line-height:19px; font-size:13px; color:#3d576f; }
	.connector { position:relative; min-height:32px; padding-left:var(--rail); }
	.dist-chip { font-size:12px; line-height:18px; color:#73869a; font-variant-numeric:tabular-nums; gap:5px; }
	.options { margin: 14px 0 8px; gap: 7px; flex-wrap: wrap; }
	.remove-trip { width: 100%; margin-top: 8px; font-weight: 500; }
	.journey .field.comparison { display: block; padding:14px; margin:14px 0; line-height: 1.8; }
	.instruction { margin: 14px 0; }
	.unplanned { text-align: center; margin: 24px auto 12px; }
	.unplanned image { width: 144px; height: min(18vh,144px); margin: 0 auto 6px; }
	.unplanned .strong { font-size: 18px; }
	.unplanned .hint { margin: 6px 0 18px; font-size: 14px; }
	.unplanned .pill { width: 170px; margin: auto; border-radius:24px; }
	.journey .footer { gap: 8px; border-top: 1px solid #dfeaf6; box-shadow: none; }
	.journey .footer .pill { white-space: nowrap; font-size: 14px; height: 44px; border-radius:24px; padding: 0 14px; }
	.journey .footer .pill.soft { background: #ffffff; border: 1px solid #dfeaf6; color: #15263b; }
	.minutes { width: 70px; text-align: right; }
	@media (max-width: 359px) {
		.journey .footer .pill { padding: 0 9px; gap: 4px; font-size: 13.5px; }
		.journey .chip { padding: 0 9px; }
		.journey .headline { font-size:26px; }
		.edit-trip-btn { padding:0 8px; }
		.route-heading .strong { font-size:17px; }
		.day-list { --rail:32px; }
		.journey .point { gap:9px; }
		.spot-title { font-size:15px; }
	}
</style>
