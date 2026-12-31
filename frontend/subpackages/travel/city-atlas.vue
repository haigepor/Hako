<template>
	<view class="travel atlas" :class="{ reading }" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view class="map-frame">
			<view v-show="!reading" class="map-stage">
				<atlas-canvas :center="summary.center" :panel="panel" :inset="inset" :spots="points" :selected="selected" :chosen="chosen"
					:route="line" :route-plan="routePlan" :user-location="userLocation" :fit-key="fitKey" :saved="mode === 'saved' && !term" @select="select"
					@toggle-saved="change(mode === 'saved' && !term ? 'all' : 'saved')" @locate="emit('locate')" />
			</view>
			<view v-if="reading" class="spot-panorama">
				<swiper v-if="gallery.length" class="gallery" :current="slide" :duration="220" @change="slide = $event.detail.current">
					<swiper-item v-for="(src,i) in gallery" :key="src">
						<image class="hero-photo" mode="aspectFill" :src="src" :data-src="src" @error="photoFailed" @click="previewDetail(i)" />
					</swiper-item>
				</swiper>
				<image v-else :src="fallbackCover" class="hero-photo" mode="aspectFill" aria-hidden="true" />
				<text v-if="gallery.length > 1" class="photo-count">{{ slide + 1 }} / {{ gallery.length }}</text>
			</view>
			<view class="floating" :class="{ raised: scrolled }" :style="{ paddingTop: top+'px' }">
				<view class="row toolbar" :style="{ paddingRight: toolbarRight + 'px' }">
					<button hover-class="none" class="center back" aria-label="返回" @click="handleBack"><hako-icon name="back" :size="21" /></button>
					<view v-if="!reading" class="row query grow">
						<hako-icon name="search" :size="17" color="#71717a" />
						<input v-model="query" class="grow" maxlength="40" placeholder="搜索图内地点" confirm-type="search" @focus="returnToMap" />
						<button hover-class="none" v-if="query" class="touch center clear" aria-label="清空搜索" @click="query = ''"><hako-icon name="x" :size="16"/></button>
					</view>
				</view>
			</view>
			<scroll-view v-if="!current && layers.length > 1" scroll-x class="layers" :style="{ top: top + 44 + 'px' }"
				:show-scrollbar="false" :scroll-into-view="mode==='all' ? 'start' : 'layer-'+mode">
				<view id="start" class="spacer" /><button hover-class="none" v-for="layer in layers" :key="layer.id" :id="'layer-'+layer.id" class="layer" :aria-selected="!term && mode===layer.id"
					:class="{ active: !term && mode===layer.id }" @click="change(layer.id)">
					{{ layer.short || layer.name }}<text v-if="layer.count" class="layer-count">{{ layer.count }}处</text>
				</button>
			</scroll-view>
		</view>
		<view class="tray" :class="[panel,{ overview:!current, route:planning && !current }]">
			<view @touchstart="startY = $event.touches[0].clientY" @touchend="swipe($event.changedTouches[0].clientY)">
				<button v-if="!reading" hover-class="none" class="center grip" :aria-label="panel === 'closed' ? '显示地点' : '收起地点'" @click="togglePanel"><view /></button>
				<view v-if="current" class="editorial-head">
					<view class="between focus-eyebrow">
						<view class="row grow eyebrow-left">
							<hako-icon :name="symbol(current).icon" :size="13" :color="symbol(current).color" />
							<text class="eyebrow-text ellipsis">{{ locationText }}</text>
							<text v-if="status(current)" class="wish-badge" :style="{ backgroundColor: theme.accent + '14', color: theme.accent }">{{ status(current) }}</text>
						</view>
						<view class="row eyebrow-right">
							<button hover-class="none" class="row locate-link" :style="{ color: theme.accent }" @click="openLocation(current.place)">
								<hako-icon name="plane" :size="13" :color="theme.accent" />导航
							</button>
							<button v-if="!reading" hover-class="none" class="center close-place" aria-label="关闭地点详情" @click="select(0)">
								<view class="center close-place-box"><hako-icon name="x" :size="15" color="#52525b" /></view>
							</button>
						</view>
					</view>
					<view class="between">
						<view class="focus-name grow" :class="{ ink:reading }">{{ current.place.name }}</view>
						<button v-if="!reading" hover-class="none" class="row read-more" @click="reading = true">
							详情<hako-icon name="next" :size="14" :color="theme.accent" />
						</button>
					</view>
					<view v-if="tipTags.length" class="row tip-tags">
						<text v-for="tag in tipTags" :key="tag" class="tip-tag">{{ tag }}</text>
					</view>
				</view>
				<view v-else class="between title-row">
					<button hover-class="none" class="row touch grow" @click="panel = panel === 'expanded' ? 'preview' : 'expanded'">
						<text class="strong ellipsis">{{ caption }}</text><text class="hint" :class="{ total:planning }">{{ points.length }} {{ line.length || planning ? '站' : '处' }}</text>
						<view :class="{ flipped:panel !== 'expanded' }" class="center"><hako-icon name="down" :size="14" color="#6d7886" /></view>
					</button>
					<button hover-class="none" v-if="term" class="row touch accent small basket" @click="citySearch = true"><hako-icon name="search" :color="theme.accent" :size="16" />搜全城</button>
					<button hover-class="none" v-else-if="!planning || panel === 'closed'" class="row touch accent small basket" @click="change(planning ? 'all' : 'plan')">
						<hako-icon :name="planning ? 'map' : 'case'" :size="17" :color="theme.accent" />
						{{ planning ? '继续选点' : '我的路线' }}<text v-if="!planning && chosen.length" class="center count">{{ chosen.length }}</text>
					</button>
					<view v-else-if="points.length" class="row hint duration"><hako-icon name="time" :size="15" color="#71717a" />停留共 {{ routeStay }}</view>
				</view>
			</view>
			<button hover-class="none" v-if="failed" class="hint accent touch" @click="emit('refresh')">收藏同步失败，点此刷新</button>
			<template v-if="current">
				<view v-if="gallery.length && !reading" class="hero-photo-wrap">
					<view v-for="(src,i) in gallery.slice(0,3)" :key="src" class="tile" @click="previewDetail(i)">
						<image :src="tileSource(src,i)" :data-src="tileSource(src,i)" class="hero-photo" mode="aspectFill" @error="photoFailed" />
						<text v-if="i === 2 && gallery.length > 3" class="extra-photos">+{{ gallery.length - 3 }}</text>
					</view>
				</view>
				<scroll-view v-if="extraTips.length" :scroll-y="!reading" class="detail">
					<view v-for="tip in extraTips" :key="tip" class="tip">{{ tip }}</view>
				</scroll-view>
				<button hover-class="none" class="arrangement-card" :class="{ filled: !!(arrangement && !notesFailed && !syncingNotes) }" :disabled="syncingNotes" @click="editNote">
					<view class="between arrangement-head">
						<view class="row arrangement-title">
							<view class="center arrangement-icon" :style="{ backgroundColor: arrangement ? theme.accent + '14' : '#f1f0ec' }">
								<hako-icon name="time" :size="14" :color="arrangement ? theme.accent : '#71717a'" />
							</view>
							<text class="strong">{{ notesFailed ? '安排同步失败' : syncingNotes ? '正在同步安排…' : arrangement ? '时间与备注' : '添加时间与地点备注' }}</text>
						</view>
						<view class="row arrangement-cta" :style="{ color: theme.accent }">
							<text>{{ notesFailed ? '重试' : arrangement ? '编辑' : '去填写' }}</text>
							<hako-icon name="next" :size="13" :color="theme.accent" />
						</view>
					</view>
					<template v-if="arrangement && !notesFailed && !syncingNotes">
						<view v-if="visitTime" class="row arrangement-badges">
							<view v-if="arrangement.at" class="row time-chip" :style="{ backgroundColor: theme.accent + '12', color: theme.accent }">
								<hako-icon name="time" :size="12" :color="theme.accent" />
								<text>{{ arrangement.at }}</text>
							</view>
							<view class="row stay-chip">
								<text>停留 {{ stay(arrangement.minutes) }}</text>
							</view>
						</view>
						<view v-if="arrangement.note" class="arrangement-memo">{{ arrangement.note }}</view>
					</template>
					<view v-else-if="!notesFailed && !syncingNotes" class="arrangement-empty">记录预约时间、预计停留、拍照机位或避坑提醒</view>
				</button>
				<view class="row actions spot-actions">
					<button hover-class="none" class="center touch shortcut" :aria-label="marked(current,true) ? '取消想去' : '想去'" :aria-pressed="marked(current,true)" :class="{ accent:marked(current,true) }" :style="marked(current,true) ? { borderColor: theme.accent + '66', backgroundColor: theme.accent + '0d', color: theme.accent } : undefined" :disabled="busy || failed" @click="emit('wish',current.place)">
						<hako-icon :name="marked(current,true) ? 'bookmarkOn' : 'bookmark'" :color="marked(current,true) ? theme.accent : '#3f3f46'" :size="17" />
						<text>{{ marked(current,true) ? '已想去' : '想去' }}</text>
					</button>
					<button hover-class="none" v-if="chosen.includes(selected) && !planning" class="center grow choose-btn" @click="change('plan')">
						看路线<text class="center count">{{ chosen.length }}</text>
					</button>
					<button hover-class="none" v-else class="center grow choose-btn" :class="{ removing:planning }" :disabled="syncingNotes" @click="pick(current)">
						<hako-icon :name="planning ? 'minus' : 'add'" :color="planning ? '#52525b' : theme.accent" :size="16" />
						{{ planning ? '移出路线' : '先排路线' }}
					</button>
					<button hover-class="none" class="center grow calendar-btn" :disabled="syncingNotes" @click="save([current])">
						<hako-icon name="calendar" :size="16" color="#fff" />
						<text>加入行程</text>
					</button>
				</view>
				<button v-if="!reading" hover-class="none" class="between notes-jump" @click="showNotes">
					<view class="row notes-jump-copy">
						<hako-icon name="book" :size="14" :color="theme.accent" />
						<text class="notes-jump-text">查看相关攻略与笔记</text>
					</view>
					<hako-icon name="down" :size="13" color="#a1a1aa" />
				</button>
			</template>
			<template v-else-if="panel !== 'closed'">
				<button hover-class="none" v-if="chosen.length && !planning && !term" class="between route-dock" :style="{ backgroundColor: theme.accent + '10', borderColor: theme.accent + '28' }" @click="change('plan')">
					<view class="row route-dock-copy">
						<view class="center dock-badge" :style="{ backgroundColor: theme.accent }">{{ chosen.length }}</view>
						<text class="strong">已选 {{ chosen.length }} 站路线草稿</text>
					</view>
					<view class="row dock-go" :style="{ color: theme.accent }">
						<text>查看路线</text>
						<hako-icon name="next" :size="14" :color="theme.accent" />
					</view>
				</button>
				<scroll-view v-if="dayPlan" scroll-x :show-scrollbar="false" class="dates">
					<button hover-class="none" v-for="(_,i) in atlas.days" :key="i" class="day" :class="{ blue:i===day }" @click="switchDay(i)">第{{ i+1 }}天</button>
				</scroll-view>
				<view v-if="line.length >= 2" class="route-modes">
					<view class="row mode-bar">
						<button hover-class="none" class="center mode-chip" :class="{ active: !routeMode }" @click="setRouteMode(null)">直线</button>
						<button hover-class="none" v-for="m in TRAVEL_MODES" :key="m.id" class="center mode-chip"
							:class="{ active: routeMode === m.id }" :disabled="routeLoading" @click="setRouteMode(m.id)">
							<text>{{ m.label }}</text>
						</button>
					</view>
					<view v-if="routeLoading" class="hint route-status">正在通过腾讯位置服务规划路线…</view>
					<view v-else-if="routePlan" class="row route-status">
						<text class="strong accent">{{ modeLabel(routePlan.mode) }}约 {{ formatDuration(routePlan.minutes) }} · {{ formatDistance(routePlan.meters) }}</text>
						<text v-if="routePlan.transitSummary" class="hint ellipsis grow">{{ routePlan.transitSummary }}</text>
						<text v-else-if="routePlan.partialFallback" class="hint">部分路段按直线估算</text>
					</view>
					<view v-else-if="routeError" class="row hint route-status"><text class="grow">{{ routeError }}</text><button hover-class="none" class="accent touch" @click="routeMode && setRouteMode(routeMode)">重试</button></view>
				</view>
				<view v-if="mode==='saved' && !term" class="row">
					<button hover-class="none" v-for="(name,i) in ['全部','我想去','另一半','都想去']" :key="name" class="chip" :class="{blue:i===owner}" @click="owner = i; reset()">{{ name }}</button>
				</view>
				<scroll-view v-if="points.length" :key="mode+'-'+day+'-'+term+'-'+owner+'-'+panel" class="list" :class="{ strip, ordered:line.length }" :style="planning ? { height:routeHeight } : {}" :scroll-x="strip" :scroll-y="!strip" :show-scrollbar="false" @scrolltolower="limit += 25">
					<view v-for="(spot,i) in points.slice(0,limit)" :key="spot.id" class="row item">
						<view v-if="planning && i" class="leg">{{ legText(i - 1, points[i-1].place, spot.place) }}</view>
						<button hover-class="none" class="row grow place" @click="select(spot.id)">
							<view v-if="line.length" class="number center">{{ String(i+1).padStart(2,'0') }}</view>
							<view v-if="planning || !line.length" class="thumb">
								<place-thumb :place="spot.place" :cover="spotPhoto(spot)" :size="strip ? 54 : 52" />
							</view>
							<view class="grow">
								<view class="place-name">{{ spot.place.name }}</view>
								<template v-if="planning">
									<view class="hint ellipsis">{{ routeStops[i].timing }}</view>
									<view v-if="routeStops[i].note" class="memo-line ellipsis">{{ routeStops[i].note }}</view>
								</template>
								<view v-else-if="status(spot) || spot.tips.length" class="hint ellipsis">{{ status(spot) || spot.tips[0] }}</view>
							</view>
						</button>
						<picker v-if="planning && points.length > 1" :disabled="syncingNotes" :value="i" :range="routePositions" @change="move(i, Number($event.detail.value))">
							<view class="touch center reorder" :aria-label="'调整第' + (i+1) + '站顺序'"><hako-icon name="swap" :size="17" /></view>
						</picker>
						<button hover-class="none" class="center touch plus" :disabled="syncingNotes" :aria-label="chosen.includes(spot.id) ? '移出路线' : '先排路线'" @click="pick(spot)">
							<view class="center plus-icon" :class="{ added: !planning && chosen.includes(spot.id) }">
								<hako-icon :name="planning ? 'minus' : chosen.includes(spot.id) ? 'check' : 'add'" :color="theme.accent" :size="18"/>
							</view>
						</button>
					</view>
				</scroll-view>
				<view v-else class="center blank">
					<image :src="art('folded-map')" mode="aspectFit" />
					<view>
						<view>{{ term ? '图鉴里没有找到这个地点' : planning ? '先选几个想去的地方' : '这个清单还没有地点' }}</view>
						<view class="row blank-actions">
							<button v-if="term" hover-class="none" class="touch accent small" @click="openExternalSearch">用腾讯实景搜“{{ query.trim() }}” ›</button>
							<button hover-class="none" class="touch accent small" @click="change('all')">浏览地图 ›</button>
						</view>
					</view>
				</view>
				<view v-if="dayPlan" class="row actions">
					<button hover-class="none" class="pill soft grow" @click="save(points)">只用当天</button>
					<button hover-class="none" class="pill grow full-plan" @click="allDays">使用整条路线</button>
				</view>
				<view v-else-if="planning && points.length" class="row actions">
					<button hover-class="none" class="pill grow soft" :style="{ backgroundColor:theme.accent+'14' }" @click="change('all')"><hako-icon name="add" :size="18" :color="theme.accent" />继续选点</button>
					<button hover-class="none" class="pill grow make" :disabled="syncingNotes" @click="save(points)"><hako-icon name="calendar" :size="18" color="#fff" />加入行程 · {{ points.length }} 站</button>
				</view>
			</template>
			<button hover-class="none" v-if="!current && notesFailed" class="accent touch small" @click="memo.load">安排同步失败，点此重试</button>
		</view>
		<hako-sheet travel v-if="citySearch" :title="summary.city+' · '+(query.trim() || '探索地点')" @close="citySearch = false">
			<view class="row search-source-tabs">
				<button hover-class="none" class="center grow source-tab" :class="{ active: searchSource === 'atlas' }" @click="searchSource = 'atlas'">图鉴地点</button>
				<button hover-class="none" class="center grow source-tab" :class="{ active: searchSource === 'qqmap' }" @click="searchSource = 'qqmap'">腾讯实景搜点</button>
			</view>
			<spot-matches v-if="searchSource === 'atlas'" :city-id="summary.cityId" :query="query.trim()" compact />
			<place-picker v-else :initial-keyword="query.trim()" :region="summary.city" :center="summary.center" action-text="加入行程" @select="pickExternalPlace" />
		</hako-sheet>
		<hako-sheet travel v-if="editing && current" :title="current.place.name" @close="editing=undefined">
			<stop-fields :note="editing.note" :at="editing.at" :duration="duration" :signed-in="signedIn"
				:previous="neighbors.previous" :next="neighbors.next"
				@note="editing.note=$event" @at="editing.at=$event" @duration="duration=$event" />
			<button hover-class="none" class="pill save-stop sheet-submit" :disabled="syncingNotes" @click="saveNote">保存安排</button>
		</hako-sheet>
	</view>
	<spot-notes :detail="reading" @map="reading = false" :city-id="summary.cityId" :city="summary.city" :map-id="summary.id"
		:topic="topic" :name="current?.place.name" :tag="current?.tag" @cover="onNoteCover" @notes="ingestCovers" />
</template>

<script setup lang="ts">
	import { computed, getCurrentInstance, onUnmounted, shallowRef, ref, watch, type PropType } from 'vue'
	import { useTheme } from '@/composables/useTheme'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { getPhotoIndex, photoUrl, spotThumbnail, type Atlas, type MapSummary, type Spot } from './atlas'
	import PlaceThumb from './place-thumb.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import StopFields from './stop-fields.vue'
	import { reordered } from './route-edit'
	import { useStopNotes } from './stop-notes'
	import type { Board, Place, Day, Stop } from './api'
	import type { Note } from './discover'
	import SpotMatches from './spot-matches.vue'
	import SpotNotes from './spot-notes.vue'
	import PlacePicker from './place-picker.vue'
	import { symbol } from './atlas-geometry'
	import AtlasCanvas from './atlas-canvas.vue'
	import { failedPhotoUrl, fallbackCover, forgetCover, placeCover, rememberCover } from './breeze'
	import { art, placeKey, stop, stay, emptyDay, separation } from './guide'
	import { openLocation, toast } from './actions'
	import {
		formatDistance,
		formatDuration,
		formatQQMapError,
		planRoute,
		TRAVEL_MODES,
		type RoutePlan,
		type TravelMode
	} from './qqmap'

	const props = defineProps({
		summary:{ type:Object as PropType<MapSummary>, required:true },
		atlas:{ type:Object as PropType<Atlas>, required:true },
		board:{ type:Object as PropType<Board>, required:true },
		userLocation:{ type:Object as PropType<{ latitude: number; longitude: number } | null>, default:null },
		initial:{ type:String, required:true }, spotId:Number, busy:Boolean, failed:Boolean, scrolled:Boolean
	})
	const emit = defineEmits<{ back:[]; wish:[place:Place]; plan:[days:Day[], title:string]; refresh:[]; locate:[] }>()
	const { theme } = useTheme()
	const layers: { id: string; name: string; short?: string; count?: number }[] = [{id:'all',name:'全部地点'}]
	const groups = props.atlas.layers.map(layer => ({
		...layer, count: props.atlas.spots.filter(spot => spot.layers.includes(layer.id)).length
	})).filter(group => group.count > 0 && group.count < props.atlas.spots.length)
	for (const group of groups) {
		const { name, count } = group
		const same = groups.filter(item => item.name === name)
		const layer = { id: 'group-' + group.id, name }
		if (same.length === 1) {
			layers.push(layer)
			continue
		}
		// 同名图层可能包含不同地点，只缩短按钮文案，保留名称和原始筛选 ID。
		const title = name.startsWith(props.summary.city) ? name.slice(props.summary.city.length) : name
		const short = title.replace(/分布$/, '').trim() || name
		const tied = same.filter(item => item.count === count)
		layers.push({ ...layer, short: tied.length > 1 ? short + ' ' + (tied.indexOf(group) + 1) : short, count })
	}
	const daysTitle = props.atlas.days.length+' 日游'
	if (props.atlas.days.length) layers.push({id:'days',name:daysTitle})
	if (props.atlas.route.length) layers.push({id:'line',name:'串游'})
	const byId = new Map(props.atlas.spots.map(s => [s.id,s]))
	for (const spot of props.atlas.spots) {
		if (spot.photo) rememberCover(spot.place,spot.photo)
	}
	// 补图只更新照片，不重建图层、镜头或路线草稿。
	const photoCounts = shallowRef<Map<number, number>>()
	let disposed = false
	onUnmounted(() => { disposed = true })
	const { id: mapId, cityId } = props.summary
	void getPhotoIndex(mapId, cityId).then(counts => {
		if (disposed) return
		photoCounts.value = counts
		for (const [id] of counts) {
			const spot = byId.get(id)
			if (spot && !spot.photo) rememberCover(spot.place, photoUrl(mapId,cityId,id,true))
		}
	}).catch(() => {
		// 补图服务不可用时保留首屏地图自带的图片。
	})
	const mode = ref(layers.find(l=>l.id===props.initial || l.id==='group-'+props.initial)?.id || 'all')
	const day = ref(Math.max(0, props.atlas.days.findIndex(stations=>stations.includes(props.spotId || 0))))
	const query = ref('')
	const citySearch = ref(false)
	const searchSource = ref<'atlas' | 'qqmap'>('atlas')
	const routeMode = ref<TravelMode | null>(null)
	const routePlan = ref<RoutePlan>()
	const routeLoading = ref(false)
	const routeError = ref('')
	let routeTicket = 0
	const term = computed(()=>query.value.trim().toLowerCase())
	const reading = ref(false)
	const selected = ref(props.spotId && byId.has(props.spotId) ? props.spotId : 0)
	const current = computed(()=>byId.get(selected.value))
	const memo = useStopNotes('map-'+props.summary.cityId+'-'+props.summary.id)
	const { pending:syncingNotes, failed:notesFailed, signedIn } = memo
	const editing = ref<Stop>()
	const duration = ref('')
	watch([selected,memo.notes],()=>{ editing.value=undefined })
	const arrangement = computed(() => memo.notes.value['spot:'+selected.value])
	const visitTime = computed(() => {
		const row = arrangement.value
		return row ? [row.at,row.minutes+' 分钟'].filter(Boolean).join(' · ') : ''
	})
	function planned(spot:Spot) {
		return memo.apply('spot:'+spot.id,stop(spot.place))
	}
	function editNote() {
		if (notesFailed.value) return memo.load()
		if (!current.value || syncingNotes.value) return
		editing.value = planned(current.value)
		duration.value = String(editing.value.minutes)
	}
	async function saveNote() {
		if (!editing.value) return
		const data = { ...editing.value, minutes:Number(duration.value) }
		if (await memo.save('spot:'+selected.value,data)) editing.value=undefined
	}
	const chosen = computed(()=>memo.draft.value.spots.filter(id=>byId.has(id)))
	const fitKey = ref(0)
	const panel = ref<'closed'|'preview'|'expanded'>('expanded')
	const startY = ref(0)
	const broken = ref(new Set<string>())
	const matchedCovers = ref<Record<number,string>>({})
	function onNoteCover(url: string) {
		if (url && selected.value && !available(matchedCovers.value[selected.value])) {
			matchedCovers.value = { ...matchedCovers.value, [selected.value]: url }
			if (current.value && !current.value.photo) rememberCover(current.value.place,url)
		}
	}
	function ingestCovers(notes: Note[]) {
		if (!notes.length) return
		const updates: Record<number, string> = {}
		let changed = false
		for (const spot of props.atlas.spots) {
			if (spotPhoto(spot)) continue
			const key = spot.place.name.trim()
			if (key.length < 3) continue
			const hit = notes.find(n => n.cover && (n.title.includes(key) || n.location.split(/[,，]/)[0].includes(key)))
			if (hit?.cover) {
				updates[spot.id] = hit.cover
				rememberCover(spot.place,hit.cover)
				changed = true
			}
		}
		if (changed) matchedCovers.value = { ...matchedCovers.value, ...updates }
	}
	function available(url?: string) {
		return url && !broken.value.has(url) ? url : ''
	}
	function spotPhoto(spot: Spot) {
		const src = spot.photo || photoUrl(mapId,cityId,spot.id,!!photoCounts.value?.has(spot.id))
		return available(src) || available(placeCover(spot.place)) || available(matchedCovers.value[spot.id])
	}
	function markBroken(spot: Spot, url: string) {
		broken.value.add(url)
		if (url === placeCover(spot.place)) forgetCover(spot.place)
	}
	const slide = ref(0)
	const gallery = computed(() => {
		const spot = current.value
		if (!spot) return []
		const count = photoCounts.value?.get(spot.id)
		if (!count) {
			const cover = spotPhoto(spot)
			return cover ? [cover] : []
		}
		const base = photoUrl(mapId,cityId,spot.id,true)
		return Array.from({ length: count }, (_,i) => i ? base + '&slide=' + i : base).filter(available)
	})
	watch(selected, () => { slide.value = 0 })
	watch(gallery, urls => { slide.value = Math.max(0, Math.min(slide.value, urls.length - 1)) })
	const tipTags = computed(() => {
		const first = current.value?.tips[0]
		if (!first) return []
		return first.split(/[、，,·]/).map(s => s.trim()).filter(Boolean).slice(0, 4)
	})
	const extraTips = computed(() => (current.value?.tips || []).slice(1))
	function previewDetail(index: number) {
		const urls = gallery.value
		if (urls[index]) uni.previewImage({ urls, current: urls[index] })
	}
	function tileSource(src: string, i: number) {
		return i ? available(spotThumbnail(src)) || src : src
	}
	function photoFailed(event: Event) {
		const url = failedPhotoUrl(event)
		if (current.value && gallery.value.includes(url)) markBroken(current.value, url)
		else if (url) broken.value.add(url)
	}
	const instance = getCurrentInstance()?.proxy
	let top = 39
	let toolbarRight = 16
	// #ifdef MP-WEIXIN
	const capsule = uni.getMenuButtonBoundingClientRect()
	const { windowWidth } = uni.getWindowInfo()
	// 旅行页在宽屏居中，胶囊坐标则相对整个窗口。
	const pageRight = (windowWidth + Math.min(windowWidth, 480)) / 2
	toolbarRight = Math.max(16, pageRight - capsule.left + 8)
	top = capsule.top + capsule.height/2 - 22
	// #endif
	const inset = computed(() => top + 44 + (!current.value && layers.length > 1 ? 50 : 0))
	function returnToMap() {
		if (props.scrolled) uni.pageScrollTo({ scrollTop: 0, duration: 0 })
	}
	function showNotes() {
		uni.createSelectorQuery().in(instance).select('.atlas').boundingClientRect(rect=>{
			if (rect && !Array.isArray(rect) && rect.height) uni.pageScrollTo({ scrollTop:rect.height - top - 48, duration:250 })
		}).exec()
	}
	function togglePanel() {
		if (selected.value) return select(0)
		panel.value = panel.value === 'closed' ? 'preview' : 'closed'
	}
	function swipe(y:number) {
		if (reading.value) return
		const delta = y-startY.value
		if (Math.abs(delta)<30) return
		if (selected.value) {
			if (delta>0) select(0)
			else showNotes()
		} else if (delta<0) panel.value = 'expanded'
		else panel.value = panel.value === 'expanded' ? 'preview' : 'closed'
	}
	const limit = ref(25)
	const owner = ref(0)
	const dayPlan = computed(()=>!term.value && mode.value==='days')
	const planning = computed(()=>!term.value && mode.value==='plan')
	const marks = computed(()=>new Set(props.board.marks.filter(m=>m.kind==='wish').map(m=>Number(m.mine)+':'+m.target)))
	function marked(s:Spot,mine:boolean) { return marks.value.has(Number(mine)+':'+placeKey(s.place)) }
	function status(s:Spot) {
		const mine=marked(s,true), other=marked(s,false)
		return mine && other ? '两人都想去' : other ? '另一半想去' : mine ? '我想去' : ''
	}
	const locationText = computed(() => {
		const spot = current.value
		if (!spot) return ''
		const layer = props.atlas.layers.find(l => spot.layers.includes(l.id) && l.name !== props.summary.title &&
			!/^(?:(?:路线|图层|分组)\s*\d*|攻略|全部地点)$/.test(l.name))
		const address = spot.place.address.trim()
		const location = address && address !== spot.place.name ? address : props.summary.city
		const title = layer?.name || props.summary.title
		return [location, title.startsWith(location) ? title.slice(location.length) : title].filter(Boolean).join(' · ')
	})
	function resolve(ids:number[]) { return ids.map(id=>byId.get(id)!) }
	const points = computed(()=>{
		if (term.value) return props.atlas.spots.filter(s=>s.place.name.toLowerCase().includes(term.value))
		if (mode.value==='all') return props.atlas.spots
		if (dayPlan.value) return resolve(props.atlas.days[day.value])
		if (planning.value) return resolve(chosen.value)
		if (mode.value==='line') return resolve(props.atlas.route)
		if (mode.value==='saved') return props.atlas.spots.filter(s=>{
			const mine=marked(s,true), other=marked(s,false)
			return [mine||other,mine,other,mine&&other][owner.value]
		})
		const groupId = mode.value.replace(/^group-/,'')
		return props.atlas.spots.filter(s=>s.layers.includes(groupId))
	})
	const line = computed(()=>!term.value && (dayPlan.value || planning.value || mode.value==='line') ? points.value : [])
	const lineKey = computed(() => line.value.map(s => s.id).join(','))
	watch(lineKey, () => {
		routeTicket++
		routePlan.value = undefined
		routeError.value = ''
		if (routeMode.value && line.value.length >= 2) void computeRoute(routeMode.value)
		else routeLoading.value = false
	})
	function modeLabel(mode: TravelMode) {
		return TRAVEL_MODES.find(m => m.id === mode)?.label || '路线'
	}
	async function computeRoute(mode: TravelMode) {
		const stations = line.value
		if (stations.length < 2) return
		const ticket = ++routeTicket
		routeLoading.value = true
		routeError.value = ''
		try {
			const plan = await planRoute(stations.map(s => s.place), mode)
			if (ticket !== routeTicket) return
			routePlan.value = plan
		} catch (error) {
			if (ticket !== routeTicket) return
			routePlan.value = undefined
			routeError.value = formatQQMapError(error)
		} finally {
			if (ticket === routeTicket) routeLoading.value = false
		}
	}
	function setRouteMode(mode: TravelMode | null) {
		routeMode.value = mode
		routeTicket++
		routePlan.value = undefined
		routeError.value = ''
		if (!mode) {
			routeLoading.value = false
			return
		}
		void computeRoute(mode)
	}
	function legText(idx: number, from: Place, to: Place) {
		const leg = routePlan.value?.legs[idx]
		if (leg && !leg.fallback && routePlan.value) {
			return `${modeLabel(routePlan.value.mode)}约 ${formatDuration(leg.minutes)} · ${formatDistance(leg.meters)}`
		}
		return '直线约 ' + separation(from, to)
	}
	function pickExternalPlace(place: Place) {
		citySearch.value = false
		emit('plan', [{ ...emptyDay(), stops: [stop(place)] }], place.name + '之旅')
	}
	function openExternalSearch() {
		searchSource.value = 'qqmap'
		citySearch.value = true
	}
	const routeStops = computed(()=>points.value.map(spot=>{
		const { at,minutes,note } = planned(spot)
		return { minutes,note,timing:[at,stay(minutes)].filter(Boolean).join(' · ') }
	}))
	const routeStay = computed(()=>{
		const total = routeStops.value.reduce((sum,s)=>sum+s.minutes,0)
		return total > 60 && total % 60 ? Math.floor(total/60)+' 小时 '+total%60+' 分' : stay(total)
	})
	const routeHeight = computed(()=>'min('+Math.max(0,points.value.length*98-26)+'px,'+(panel.value==='expanded' ? '38vh' : '22vh')+')')
	const strip = computed(()=>panel.value==='preview' && !line.value.length && points.value.length>1)
	const topic = computed(()=>{
		const map = props.summary
		const title = layers.find(layer=>layer.id===mode.value && mode.value.startsWith('group-'))?.name || map.title
		const subject = map.title.replace(map.city,'').replace(/(?:[一二三四五六七八九十0-9]+[日天]|半日|游玩|周边|旅游|以及|地图|路线|攻略|玩法|必玩|景点|分布).*$/,'').trim()
		if (subject.length >= 2 && !/热门|汇总|打卡|机位|拍照|美食/.test(subject) && props.atlas.spots.some(s=>s.place.name.includes(subject))) return subject
		return title.match(/机位|摄影|拍照/) ? '拍照' : title.match(/美食|小吃|景点|住宿|亲子|徒步|露营|夜景|公园|博物馆|骑行/)?.[0]
			|| (map.category === '综合' ? '攻略' : map.category)
	})
	const caption = computed(()=>{
		if (term.value) return '搜索结果'
		if (dayPlan.value) return props.summary.city+daysTitle
		if (planning.value) return '我的路线'
		if (mode.value==='saved') return '想去清单'
		if (mode.value==='line') return '全城串游'
		return mode.value==='all' ? props.summary.title : layers.find(l=>l.id===mode.value)?.name
	})
	function reset() {
		if (reading.value) returnToMap()
		reading.value = false
		selected.value = 0
		panel.value = term.value || mode.value === 'all' ? 'expanded' : 'preview'
		limit.value = 25
		fitKey.value++
	}
	function change(id:string) {
		mode.value = id
		query.value = ''
		owner.value = 0
		reset()
	}
	function switchDay(i:number) { day.value=i; reset() }
	watch(term,reset)
	watch(points,items=>{
		if (selected.value && !items.some(item=>item.id===selected.value)) reset()
	})
	function handleBack() {
		if (editing.value) { editing.value = undefined; return }
		if (citySearch.value) { citySearch.value = false; return }
		if (reading.value) {
			reading.value = false
			returnToMap()
			return
		}
		if (selected.value) { select(0); return }
		if (query.value.trim()) { query.value = ''; return }
		if (planning.value || mode.value === 'saved') { change('all'); return }
		emit('back')
	}
	function select(id:number) {
		if (reading.value) returnToMap()
		reading.value = false
		selected.value = id
		if (id && panel.value === 'closed') panel.value = 'preview'
	}
	async function pick(spot:Spot) {
		if (!ready()) return
		const ids = chosen.value.slice()
		const pos = ids.indexOf(spot.id)
		if (pos>=0) ids.splice(pos,1)
		else {
			if (chosen.value.length>=20) return toast('一天最多 20 站，请先保存这条路线')
			ids.push(spot.id)
		}
		if (!await memo.saveDraft(ids)) return
		if (planning.value) reset()
		else if (selected.value===spot.id && pos>=0) select(0)
	}
	const routePositions = computed(() => points.value.map((spot,i) => '第 ' + (i+1) + ' 站 · ' + spot.place.name))
	const neighbors = computed(() => {
		const order = planning.value || dayPlan.value ? points.value : resolve(chosen.value)
		const i = order.findIndex(spot => spot.id === selected.value)
		return {
			previous: i > 0 ? planned(order[i-1]) : undefined,
			next: i >= 0 && order[i+1] ? planned(order[i+1]) : undefined
		}
	})
	async function move(from:number, to:number) {
		if (from === to || !ready()) return
		if (await memo.saveDraft(reordered(chosen.value,from,to))) toast('已移至第 ' + (to+1) + ' 站')
	}
	function ready() {
		if (notesFailed.value) void memo.load()
		else if (syncingNotes.value) toast('正在同步安排')
		else return true
		return false
	}
	function makeDay(stations:Spot[]):Day {
		return { ...emptyDay(), stops:stations.map(planned) }
	}
	function save(stations:Spot[]) {
		if (!ready()) return
		emit('plan',[makeDay(stations)], stations.length===1 ? stations[0].place.name+'之旅' : props.summary.city+'一日游')
	}
	function allDays() {
		if (!ready()) return
		emit('plan',props.atlas.days.map(ids=>makeDay(resolve(ids))),props.summary.city+daysTitle)
	}
</script>

<style scoped>
	@import './travel.css';
	.atlas { display:flex; flex-direction:column; height:100vh; }
	.map-stage,.spot-panorama { width:100%; height:100%; }
	.atlas.reading { height:auto; background:white; }
	.reading .map-frame { flex:none; height:clamp(224px,70vw,40vh); }
	.reading .tray { margin-top:-25px; padding:18px 18px 4px; }
	.atlas .read-more { flex:none; color:var(--accent); height:32px; gap:2px; font-size:13px; font-weight:600; }
	.atlas.reading .focus-name { font-size:25px; line-height:1.35; margin:4px 0 6px; padding-bottom:6px; }
	.atlas.reading .detail { max-height:none; }
	.reading .detail .tip { font-size:15px; line-height:1.75; color:#384f67; }
	.atlas.reading .spot-actions {
		position:fixed; z-index:7; bottom:0; left:0; right:0; margin:0 auto; max-width:480px;
		box-sizing:border-box; padding:12px 16px max(12px,env(safe-area-inset-bottom));
		background:white; border-top:1px solid #e4ecf5;
	}
	.map-frame { position:relative; flex:1; min-height:120px; background:#dee9ef; overflow:hidden; }
	.floating {
		position:fixed; z-index:9; top:0; left:0; right:0; max-width:480px; margin:auto;
		padding-bottom:4px; pointer-events:none; background:linear-gradient(rgba(255,255,255,.9),transparent);
		transition:background-color 160ms ease,box-shadow 160ms ease;
	}
	.floating.raised { background:#fff; box-shadow:0 1px 0 #1921350d,0 3px 12px #19213509; pointer-events:auto; }
	.atlas .raised .back,.raised .query { box-shadow:none; }
	.raised .query { background:#f2f4f8; }
	.toolbar { padding-left:16px; gap:8px; }
	.atlas .back,.query,.atlas .layer {
		background: rgba(255, 255, 255, 0.94);
		backdrop-filter: blur(12px);
		border: 1px solid rgba(24, 24, 27, 0.06);
		border-radius: 999px;
		box-shadow: 0 2px 10px rgba(24, 24, 27, 0.10);
		pointer-events: auto;
	}
	.back { height: 44px; width: 44px; flex: none; }
	.layers { position: absolute; z-index: 4; left: 0; width: 100%; white-space: nowrap; height: 48px; mask-image: linear-gradient(90deg,#000 92%,transparent); }
	.atlas .layer { display: inline-flex; align-items: center; justify-content: center; padding: 0 13px; height: 44px; margin: 2px 6px 2px 0; border: 5px solid transparent; border-width: 5px 0; background-clip: padding-box; font-size: 13px; font-weight: 550; color: #3f3f46; }
	.spacer { display: inline-block; width: 16px; }
	.layer-count { margin-left: 4px; font-size: 11.5px; font-weight: 500; color: #71717a; }
	.layer.active .layer-count { color: rgba(255, 255, 255, 0.88); }
	.atlas .layer:last-child { margin-right: 16px; }
	.atlas .layer.active { background-color: #18181b; color: #ffffff; font-weight: 650; }
	.tray { flex: none; position: relative; z-index: 5; padding: 0 16px env(safe-area-inset-bottom); background: #ffffff; border-radius: 28px 28px 0 0; margin-top: 0; box-shadow: 0 -4px 20px rgba(24, 24, 27, 0.05); }
	.tray.overview { padding-bottom: max(12px, env(safe-area-inset-bottom)); }
	.atlas .grip { width: 100%; height: 18px; }
	.grip view { width: 36px; height: 4px; border-radius: 999px; background: #e4e4e7; }
	.title-row { margin: -2px 0 6px; }
	.title-row .strong { font-size: 17px; color: #18181b; min-width: 0; }
	.title-row .hint,.basket { flex: none; }
	.atlas .basket { gap: 4px; font-weight: 600; padding: 0 11px; border-radius: 999px; background: var(--tint); min-height: 32px; }
	.count { background: var(--accent); min-width: 18px; line-height: 18px; font-size: 11.5px; color: #fff; border-radius: 999px; }
	.flipped { transform: rotate(180deg); }
	.dates { white-space: nowrap; margin-bottom: 6px; }
	.atlas .day { display: inline-block; border-radius: 999px; font-size: 13.5px; line-height: 32px; padding: 0 13px; }
	.list { height: min(18vh, 160px); }
	.expanded .list { height: min(36vh, 340px); }
	.item { border-bottom: 1px solid #f4f4f5; min-height: 60px; gap: 0; }
	.atlas .place { text-align: left; padding: 8px 0; min-height: 52px; gap: 11px; }
	.place-name { font-weight: 650; color: #18181b; white-space: normal; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
	.place .thumb { display: flex; width: 52px; height: 52px; border-radius: 14px; flex: none; }
	.strip { white-space: nowrap; height: 76px; }
	.strip .item { display: inline-flex; width: 82%; margin-right: 10px; background: #f4f4f5; border: 1px solid rgba(24, 24, 27, 0.04); border-radius: 16px; vertical-align: top; padding: 5px 4px 5px 10px; box-sizing: border-box; }
	.strip .thumb { width: 54px; height: 54px; border-radius: 10px; }
	.strip .place-name { -webkit-line-clamp: 1; }
	.place .hint { margin-top: 3px; }
	.number,.plus-icon { width: 28px; height: 28px; border-radius: 50%; background: var(--accent); color: white; font-size: 12.5px; font-weight: 650; }
	.plus-icon { background: #f4f4f5; transition: background-color 160ms ease; }
	.plus-icon.added { background: var(--tint); box-shadow: inset 0 0 0 1px var(--accent); }
	.ordered .item { position: relative; border: none; }
	.ordered .item:not(:last-child)::after { content: ''; position: absolute; left: 13px; bottom: -14px; height: 28px; border-left: 1.5px dashed #d4d4d8; }
	.route .title-row .strong { font-size: 19px; color: #18181b; font-weight: 700; }
	.route .total { background: var(--tint); color: var(--accent); padding: 2px 9px; border-radius: 999px; }
	.route .duration { gap: 4px; color: #71717a; }
	.route .item { height: 72px; }
	.route .item + .item { margin-top: 26px; }
	.route .leg { position: absolute; top: -23px; left: 34px; font-size: 12px; color: #71717a; line-height: 20px; }
	.route .place { gap: 9px; }
	.route .place-name { font-size: 15.5px; -webkit-line-clamp: 1; }
	.route .place .hint { margin-top: 2px; line-height: 18px; }
	.route .memo-line { font-size: 13px; line-height: 18px; color: #52525b; }
	.route .number { flex: none; width: 24px; height: 24px; }
	.route .item:not(:last-child)::after { left: 11px; bottom: -46px; height: 66px; border-color: #d4d4d8; }
	.route .plus-icon { background: #f4f4f5; }
	.route .actions { border-top: 1px solid #f4f4f5; padding-top: 12px; margin-top: 5px; }
	.route .make { flex:1.25; }
	@media(max-width:359px) {
		.route .place .thumb { display:none; }
	}
	.plus,.reorder { width:44px; }
	.blank { gap:14px; min-height:100px; }
	.blank image { height:74px; width:74px; }
	.detail { max-height:10vh; margin-top:6px; }
	.atlas .save-stop { margin-top:14px; width:100%; border-radius:24px; height:46px; }
	.editorial-head { padding: 2px 0 6px; }
	.focus-eyebrow { gap: 8px; margin-bottom: 4px; }
	.eyebrow-left { gap: 6px; min-width: 0; }
	.eyebrow-text { font-size: 12px; color: #71717a; letter-spacing: .01em; }
	.eyebrow-right { gap: 6px; flex: none; }
	.wish-badge { flex: none; padding: 1px 7px; border-radius: 999px; font-size: 11px; font-weight: 600; line-height: 18px; }
	.locate-link { flex: none; gap: 3px; font-size: 12px; font-weight: 600; height: 28px; padding: 0 10px; border-radius: 999px; background: var(--tint); }
	.close-place { width: 32px; height: 32px; flex: none; }
	.close-place-box { width: 28px; height: 28px; border-radius: 50%; background: #f4f4f5; }
	.focus-name { font-size: 21px; font-weight: 700; line-height: 1.26; letter-spacing: -.015em; color: #18181b; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
	.tip-tags { flex-wrap: wrap; gap: 6px; margin-top: 8px; }
	.tip-tag {
		padding: 3px 9px; border-radius: 999px;
		background: #f4f4f5;
		font-size: 12px; line-height: 16px; color: #52525b; font-weight: 500;
	}
	.hero-photo-wrap {
		margin-top: 10px; width: 100%; height: min(42vw, 19vh, 190px);
		border-radius: 16px; overflow: hidden;
		background: #f4f4f5;
	}
	.hero-photo-wrap { display: flex; gap: 3px; box-sizing: border-box; }
	.tile { position: relative; flex: 1; min-width: 0; height: 100%; }
	.tile:first-child { flex: 1.28; }
	.spot-panorama { position: relative; overflow: hidden; }
	.gallery,.hero-photo { width: 100%; height: 100%; display: block; }
	.photo-count,.extra-photos { position: absolute; color: #fff; background: rgba(24, 24, 27, 0.56); font-weight: 600; pointer-events: none; }
	.photo-count { bottom: 39px; right: 17px; border-radius: 999px; padding: 4px 11px; font-size: 12px; font-variant-numeric: tabular-nums; }
	.extra-photos { inset: 0; display: flex; justify-content: center; align-items: center; font-size: 20px; }
	.arrangement-card {
		display: block; width: 100%; text-align: left;
		margin-top: 10px; padding: 12px 13px; border-radius: 16px;
		background: #f4f4f5;
		box-sizing: border-box;
	}
	.arrangement-card.filled { background: var(--tint); }
	.arrangement-head { gap: 8px; }
	.arrangement-title { gap: 7px; font-size: 13px; color: #18181b; }
	.arrangement-icon { width: 24px; height: 24px; border-radius: 999px; flex: none; }
	.arrangement-cta { gap: 2px; font-size: 12px; font-weight: 600; flex: none; }
	.arrangement-badges { gap: 6px; margin-top: 8px; flex-wrap: wrap; }
	.time-chip, .stay-chip {
		height: 24px; padding: 0 9px; border-radius: 999px;
		font-size: 11.5px; font-weight: 600; gap: 4px;
		font-variant-numeric: tabular-nums;
	}
	.stay-chip { background: #ffffff; color: #52525b; font-weight: 500; }
	.arrangement-memo {
		margin-top: 7px; font-size: 13px; line-height: 1.5; color: #3f3f46;
		display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
		white-space: pre-line;
	}
	.arrangement-empty { margin-top: 5px; font-size: 12px; line-height: 17px; color: #71717a; }
	.notes-jump {
		width: 100%; min-height: 36px; margin: 2px 0 8px; padding: 6px 12px;
		border-radius: 999px; background: #f4f4f5; box-sizing: border-box;
	}
	.notes-jump-copy { gap: 6px; font-size: 12px; color: #52525b; min-width: 0; }
	.notes-jump-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.route-dock {
		width: 100%; margin: 2px 0 10px; padding: 10px 13px;
		border-radius: 16px; border: 1px solid transparent; box-sizing: border-box;
	}
	.route-dock-copy { gap: 8px; font-size: 13.5px; color: #18181b; }
	.dock-badge { min-width: 22px; height: 22px; padding: 0 6px; border-radius: 999px; color: #ffffff; font-size: 12px; font-weight: 700; box-sizing: border-box; }
	.dock-go { gap: 2px; font-size: 13px; font-weight: 600; flex: none; }
	.atlas .spot-actions { gap: 8px; margin: 11px 0 8px; }
	.spot-actions .shortcut, .spot-actions .calendar-btn, .spot-actions .choose-btn {
		height: 44px; border-radius: 999px; font-size: 13.5px; font-weight: 600; gap: 5px; box-sizing: border-box;
	}
	.spot-actions .shortcut { flex: .85; background: #ffffff; border: 1px solid #e4e4e7; color: #18181b; }
	.spot-actions .calendar-btn { flex: 1.15; background: var(--accent); color: white; }
	.spot-actions .choose-btn { flex: 1; background: var(--tint); color: var(--accent); }
	.spot-actions .choose-btn.removing { color: #52525b; background: #f4f4f5; }
	.choose-btn .count { background: #ffffff36; padding: 0 5px; }
	@media(max-width:359px) {
		.atlas .spot-actions { gap: 6px; }
		.spot-actions .shortcut, .spot-actions .calendar-btn, .spot-actions .choose-btn { font-size: 13px; gap: 3px; }
		.arrangement-card { padding: 9px 10px; }
		.focus-name { font-size: 20px; }
	}
	.tip { margin: 4px 0; font-size: 13px; color: #52525b; line-height: 1.55; }
	.actions { margin-top: 12px; gap: 10px; }
	.route-modes { margin: 4px 0 8px; }
	.mode-bar { gap: 6px; flex-wrap: nowrap; }
	.mode-chip {
		flex: 1; height: 44px; border-radius: 999px; gap: 4px;
		background: #f4f4f5; border: 1px solid transparent;
		font-size: 12.5px; font-weight: 550; color: #52525b;
	}
	.mode-chip.active { background: var(--accent); color: #ffffff; font-weight: 600; }
	.blank-actions { gap: 12px; flex-wrap: wrap; }
	.route-status { margin-top: 6px; font-size: 12.5px; gap: 6px; flex-wrap: wrap; }
	.search-source-tabs { background: #f4f4f5; border-radius: 999px; padding: 3px; gap: 4px; margin-bottom: 10px; }
	.source-tab { height: 44px; border-radius: 999px; font-size: 13px; font-weight: 550; color: #71717a; }
	.source-tab.active { background: #ffffff; color: #18181b; font-weight: 650; box-shadow: 0 1px 6px rgba(24, 24, 27, 0.08); }
	@media(max-height:700px) {
		.list:not(.strip) { height:100px; }
		.expanded .list { height:25vh; }
		.title-row .strong { font-size:16px; }
		.hero-photo-wrap { height: 108px; }
		.atlas .spot-actions { margin:8px 0 6px; }
		.atlas .arrangement-card { margin-top: 8px; }
		.detail { max-height:8vh; }
	}
</style>
