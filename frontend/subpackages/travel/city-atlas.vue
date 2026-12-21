<template>
	<view class="travel atlas" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view class="map-frame">
			<atlas-canvas :center="summary.center" :panel="panel" :inset="inset" :spots="points" :selected="selected" :chosen="chosen"
				:route="line" :fit-key="fitKey" :saved="mode === 'saved' && !term" @select="select"
				@toggle-saved="change(mode === 'saved' && !term ? 'all' : 'saved')" />
			<view class="floating" :class="{ raised: scrolled }" :style="{ paddingTop: top+'px' }">
				<view class="row toolbar" :style="{ paddingRight: toolbarRight + 'px' }">
					<button hover-class="none" class="center back" aria-label="返回" @click="handleBack"><hako-icon name="back" :size="21" /></button>
					<view class="row query grow">
						<hako-icon name="search" :size="17" color="#687381" />
						<input v-model="query" class="grow" maxlength="40" placeholder="搜索图内地点" confirm-type="search" @focus="returnToMap" />
						<button hover-class="none" v-if="query" class="touch center clear" aria-label="清空搜索" @click="query = ''"><hako-icon name="x" :size="16"/></button>
					</view>
				</view>
			</view>
			<scroll-view v-if="!current && layers.length > 1" scroll-x class="layers" :style="{ top: top + 44 + 'px' }"
				:show-scrollbar="false" :scroll-into-view="mode==='all' ? 'start' : 'layer-'+mode">
				<view id="start" class="spacer" /><button hover-class="none" v-for="layer in layers" :key="layer.id" :id="'layer-'+layer.id" class="layer" :aria-selected="!term && mode===layer.id"
					:class="{ active: !term && mode===layer.id }" @click="change(layer.id)">{{ layer.name }}</button>
			</scroll-view>
		</view>
		<view class="tray" :class="[panel,{ overview:!current, route:planning && !current }]">
			<view @touchstart="startY = $event.touches[0].clientY" @touchend="swipe($event.changedTouches[0].clientY)">
				<button hover-class="none" class="center grip" :aria-label="panel === 'closed' ? '显示地点' : '收起地点'" @click="togglePanel"><view /></button>
				<view v-if="current" class="editorial-head">
					<view class="between focus-eyebrow">
						<view class="row grow eyebrow-left">
							<hako-icon :name="symbol(current).icon" :size="13" :color="symbol(current).color" />
							<text class="eyebrow-text ellipsis">{{ locationText }}</text>
							<text v-if="status(current)" class="wish-badge" :style="{ backgroundColor: theme.accent + '14', color: theme.accent }">{{ status(current) }}</text>
						</view>
						<view class="row eyebrow-right">
							<button hover-class="none" class="row locate-link" :style="{ color: theme.accent }" @click="openLocation(current.place)">
								<hako-icon name="pin" :size="13" :color="theme.accent" />位置
							</button>
							<button hover-class="none" class="center close-place" aria-label="关闭地点详情" @click="select(0)">
								<view class="center close-place-box"><hako-icon name="x" :size="15" color="#52525b" /></view>
							</button>
						</view>
					</view>
					<view class="focus-name">{{ current.place.name }}</view>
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
				<view v-if="detailPhoto" class="hero-photo-wrap" @click="previewDetail">
					<image :key="detailPhoto" :src="detailPhoto" class="hero-photo" mode="aspectFill" @error="photoFailed" />
				</view>
				<scroll-view v-if="extraTips.length" scroll-y class="detail">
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
					<button hover-class="none" class="center grow calendar-btn" :disabled="syncingNotes" @click="save([current])">
						<hako-icon name="calendar" :size="16" color="#18181b" />
						<text>加入行程</text>
					</button>
					<button hover-class="none" v-if="chosen.includes(selected) && !planning" class="center grow choose-btn" @click="change('plan')">
						看路线<text class="center count">{{ chosen.length }}</text>
					</button>
					<button hover-class="none" v-else class="center grow choose-btn" :class="{ removing:planning }" :disabled="syncingNotes" @click="pick(current)">
						<hako-icon :name="planning ? 'minus' : 'add'" :color="planning ? '#52525b' : '#fff'" :size="16" />
						{{ planning ? '移出路线' : '加入路线' }}
					</button>
				</view>
				<button hover-class="none" class="between notes-jump" @click="showNotes">
					<view class="row notes-jump-copy">
						<hako-icon name="book" :size="14" :color="theme.accent" />
						<text class="notes-jump-text">下滑查看「{{ current.place.name }}」相关攻略与笔记</text>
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
						<text>查看并排行程</text>
						<hako-icon name="next" :size="14" :color="theme.accent" />
					</view>
				</button>
				<scroll-view v-if="dayPlan" scroll-x :show-scrollbar="false" class="dates">
					<button hover-class="none" v-for="(_,i) in atlas.days" :key="i" class="day" :class="{ blue:i===day }" @click="switchDay(i)">第{{ i+1 }}天</button>
				</scroll-view>
				<view v-if="mode==='saved' && !term" class="row">
					<button hover-class="none" v-for="(name,i) in ['全部','我想去','另一半','都想去']" :key="name" class="chip" :class="{blue:i===owner}" @click="owner = i; reset()">{{ name }}</button>
				</view>
				<scroll-view v-if="points.length" :key="mode+'-'+day+'-'+term+'-'+owner+'-'+panel" class="list" :class="{ strip, ordered:line.length }" :style="planning ? { height:routeHeight } : {}" :scroll-x="strip" :scroll-y="!strip" :show-scrollbar="false" @scrolltolower="limit += 25">
					<view v-for="(spot,i) in points.slice(0,limit)" :key="spot.id" class="row item">
						<button hover-class="none" class="row grow place" @click="select(spot.id)">
							<view v-if="line.length" class="number center">{{ i+1 }}</view>
							<template v-if="planning || !line.length">
								<image v-if="spotPhoto(spot)" class="thumb spot-photo" :src="spotPhoto(spot)" mode="aspectFill" lazy-load @error="markBroken(spot.id)" />
								<view v-else class="center thumb spot-fallback">
									<text class="fallback-idx">{{ String(i + 1).padStart(2, '0') }}</text>
									<hako-icon :name="symbol(spot).icon" :size="18" :color="symbol(spot).color" />
								</view>
							</template>
							<view class="grow">
								<view class="place-name">{{ spot.place.name }}</view>
								<template v-if="planning">
									<view class="hint ellipsis">{{ routeStops[i].timing }}</view>
									<view v-if="routeStops[i].note" class="memo-line ellipsis">{{ routeStops[i].note }}</view>
								</template>
								<view v-else-if="status(spot) || spot.tips.length" class="hint ellipsis">{{ status(spot) || spot.tips[0] }}</view>
							</view>
						</button>
						<button hover-class="none" v-if="planning && i" class="touch center reorder" :disabled="syncingNotes" aria-label="上移一站" @click="move(i)"><hako-icon name="down" :size="17" /></button>
						<button hover-class="none" class="center touch plus" :disabled="syncingNotes" :aria-label="chosen.includes(spot.id) ? '移出路线' : '加入路线'" @click="pick(spot)">
							<view class="center plus-icon" :class="{ added: !planning && chosen.includes(spot.id) }">
								<hako-icon :name="planning ? 'minus' : chosen.includes(spot.id) ? 'check' : 'add'" :color="!planning && chosen.includes(spot.id) ? '#fff' : theme.accent" :size="18"/>
							</view>
						</button>
					</view>
				</scroll-view>
				<view v-else class="center blank">
					<image :src="art('folded-map')" mode="aspectFit" />
					<view><view>{{ term ? '没有找到这个地点' : planning ? '先选几个想去的地方' : '这个清单还没有地点' }}</view>
						<button hover-class="none" class="touch accent small" @click="change('all')">浏览地图 ›</button>
					</view>
				</view>
				<view v-if="dayPlan" class="row actions">
					<button hover-class="none" class="pill soft grow" @click="save(points)">只用当天</button>
					<button hover-class="none" class="pill grow full-plan" @click="allDays">使用整条路线</button>
				</view>
				<view v-else-if="planning && points.length" class="row actions">
					<button hover-class="none" class="pill grow soft" :style="{ backgroundColor:theme.accent+'14' }" @click="change('all')"><hako-icon name="add" :size="18" :color="theme.accent" />继续选点</button>
					<button hover-class="none" class="pill grow make" :disabled="syncingNotes" @click="save(points)"><hako-icon name="calendar" :size="18" color="#fff" />加入行程</button>
				</view>
			</template>
			<button hover-class="none" v-if="!current && notesFailed" class="accent touch small" @click="memo.load">安排同步失败，点此重试</button>
		</view>
		<hako-sheet v-if="citySearch" :title="summary.city+' · '+query.trim()" @close="citySearch = false">
			<spot-matches :city-id="summary.cityId" :query="query.trim()" compact />
		</hako-sheet>
		<hako-sheet v-if="editing && current" :title="current.place.name" @close="editing=undefined">
			<stop-fields :note="editing.note" :at="editing.at" :duration="duration" :signed-in="signedIn"
				@note="editing.note=$event" @at="editing.at=$event" @duration="duration=$event" />
			<button hover-class="none" class="pill save-stop" :disabled="syncingNotes" @click="saveNote">保存安排</button>
		</hako-sheet>
	</view>
	<spot-notes :city-id="summary.cityId" :city="summary.city" :map-id="summary.id"
		:topic="topic" :name="current?.place.name" :tag="current?.tag" @cover="onNoteCover" @notes="ingestCovers" />
</template>

<script setup lang="ts">
	import { computed, getCurrentInstance, ref, watch, type PropType } from 'vue'
	import { useTheme } from '@/composables/useTheme'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import type { Atlas, MapSummary, Spot } from './atlas'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import StopFields from './stop-fields.vue'
	import { useStopNotes } from './stop-notes'
	import type { Board, Place, Day, Stop } from './api'
	import type { Note } from './discover'
	import SpotMatches from './spot-matches.vue'
	import SpotNotes from './spot-notes.vue'
	import { symbol } from './atlas-geometry'
	import AtlasCanvas from './atlas-canvas.vue'
	import { art, placeKey, stop, stay, emptyDay } from './guide'
	import { openLocation, toast } from './actions'

	const props = defineProps({
		summary:{ type:Object as PropType<MapSummary>, required:true },
		atlas:{ type:Object as PropType<Atlas>, required:true },
		board:{ type:Object as PropType<Board>, required:true },
		initial:{ type:String, required:true }, spotId:Number, busy:Boolean, failed:Boolean, scrolled:Boolean
	})
	const emit = defineEmits<{ back:[]; wish:[place:Place]; plan:[days:Day[], title:string]; refresh:[] }>()
	const { theme } = useTheme()
	const groups = props.atlas.layers.filter(l => !props.atlas.spots.every(s => s.layers.includes(l.id)))
		.map(l => ({ id:'group-'+l.id, name:l.name }))
	const layers = [{id:'all',name:'全部地点'}, ...groups]
	const daysTitle = props.atlas.days.length+' 日游'
	if (props.atlas.days.length) layers.push({id:'days',name:daysTitle})
	if (props.atlas.route.length) layers.push({id:'line',name:'串游'})
	const byId = new Map(props.atlas.spots.map(s => [s.id,s]))
	const mode = ref(layers.find(l=>l.id===props.initial || l.id==='group-'+props.initial)?.id || 'all')
	const day = ref(Math.max(0, props.atlas.days.findIndex(stations=>stations.includes(props.spotId || 0))))
	const query = ref('')
	const citySearch = ref(false)
	const term = computed(()=>query.value.trim().toLowerCase())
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
	const panel = ref<'closed'|'preview'|'expanded'>('preview')
	const startY = ref(0)
	const broken = ref<Record<number,boolean>>({})
	const matchedCovers = ref<Record<number,string>>({})
	const noteCover = ref('')
	function onNoteCover(url: string) {
		noteCover.value = url
		if (url && selected.value && !matchedCovers.value[selected.value]) {
			matchedCovers.value = { ...matchedCovers.value, [selected.value]: url }
		}
	}
	function ingestCovers(notes: Note[]) {
		if (!notes.length) return
		const updates: Record<number, string> = {}
		let changed = false
		for (const spot of props.atlas.spots) {
			if (spot.photo || matchedCovers.value[spot.id]) continue
			const key = spot.place.name.split('·')[0].trim()
			if (key.length < 2) continue
			const hit = notes.find(n => n.cover && (n.title.includes(key) || n.location.split(/[,，]/)[0].includes(key)))
			if (hit?.cover) {
				updates[spot.id] = hit.cover
				changed = true
			}
		}
		if (changed) matchedCovers.value = { ...matchedCovers.value, ...updates }
	}
	function spotPhoto(spot: Spot) {
		if (broken.value[spot.id]) return ''
		return spot.photo || matchedCovers.value[spot.id] || ''
	}
	function markBroken(id: number) {
		broken.value[id] = true
	}
	const detailPhoto = computed(() => {
		const id = selected.value
		if (!id) return ''
		if (current.value?.photo && !broken.value[id]) return current.value.photo
		return noteCover.value || (!broken.value[id] ? matchedCovers.value[id] || '' : '')
	})
	const tipTags = computed(() => {
		const first = current.value?.tips[0]
		if (!first) return []
		return first.split(/[、，,·]/).map(s => s.trim()).filter(Boolean).slice(0, 4)
	})
	const extraTips = computed(() => (current.value?.tips || []).slice(1))
	function previewDetail() {
		if (detailPhoto.value) uni.previewImage({ urls: [detailPhoto.value], current: detailPhoto.value })
	}
	function photoFailed() {
		if (detailPhoto.value === noteCover.value) noteCover.value = ''
		else broken.value[selected.value] = true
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
	const routeStops = computed(()=>points.value.map(spot=>{
		const { at,minutes,note } = planned(spot)
		return { minutes,note,timing:[at,stay(minutes)].filter(Boolean).join(' · ') }
	}))
	const routeStay = computed(()=>{
		const total = routeStops.value.reduce((sum,s)=>sum+s.minutes,0)
		return total > 60 && total % 60 ? Math.floor(total/60)+' 小时 '+total%60+' 分' : stay(total)
	})
	const routeHeight = computed(()=>'min('+points.value.length*72+'px,'+(panel.value==='expanded' ? '44vh' : '25vh')+')')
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
		selected.value = 0
		panel.value = 'preview'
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
		if (selected.value) { select(0); return }
		if (query.value.trim()) { query.value = ''; return }
		if (planning.value || mode.value === 'saved') { change('all'); return }
		emit('back')
	}
	function select(id:number) { selected.value=id; panel.value='preview' }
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
	function move(i:number) {
		if (!ready()) return
		const ids = chosen.value.slice()
		ids.splice(i-1,2,ids[i],ids[i-1])
		void memo.saveDraft(ids)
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
	.atlas .back,.query,.atlas .layer { background:white; border-radius:24px; box-shadow:0 2px 9px #1e385423,0 0 1px #22384d22; pointer-events:auto; }
	.back { height:44px; width:44px; flex:none; }
	.layers { position:absolute; z-index:4; left:0; width:100%; white-space:nowrap; height:50px; }
	.atlas .layer { display:inline-flex; align-items:center; justify-content:center; padding:0 12px; height:36px; margin:8px 8px 6px 0; font-size:14px; }
	.spacer { display:inline-block; width:16px; }
	.atlas .layer:last-child { margin-right:16px; }
	.atlas .layer.active { background:var(--accent); color:white; font-weight:600; }
	.tray { flex:none; position:relative; z-index:5; padding:0 16px env(safe-area-inset-bottom); background:white; border-radius:24px 24px 0 0; margin-top:-6px; box-shadow:0 -5px 18px #213e641c; }
	.tray.overview { padding-bottom: max(12px,env(safe-area-inset-bottom)); }
	.atlas .grip { width:100%; height:18px; }
	.grip view { width:38px; height:4px; border-radius:4px; background:#dce1e8; }
	.title-row { margin:-2px 0 5px; }
	.title-row .strong { font-size:17px; min-width:0; }
	.title-row .hint,.basket { flex:none; }
	.basket { gap:4px; font-weight:550; }
	.count { background:var(--accent); min-width:18px; line-height:18px; font-size:12px; color:#fff; border-radius:12px; }
	.flipped,.reorder { transform:rotate(180deg); }
	.dates { white-space:nowrap; margin-bottom:6px; }
	.atlas .day { display:inline-block; border-radius:18px; font-size:14px; line-height:34px; padding:0 12px; }
	.list { height:min(18vh,160px); }
	.expanded .list { height:min(36vh,340px); }
	.item { border-bottom:1px solid #edf1f6; min-height:57px; gap:0; }
	.atlas .place { text-align:left; padding:6px 0; min-height:52px; gap:10px; }
	.place-name { font-weight:600; white-space:normal; overflow:hidden; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; }
	.place .thumb { display:flex; width:50px; height:50px; border-radius:9px; flex:none; }
	.spot-fallback { position:relative; flex-direction:column; gap:2px; background:#f6f5f1; border:1px solid #eae7e0; box-sizing:border-box; }
	.fallback-idx { font-size:10px; line-height:1; font-weight:700; color:#a1a1aa; font-variant-numeric:tabular-nums; letter-spacing:.03em; }
	.strip { white-space:nowrap; height:76px; }
	.strip .item { display:inline-flex; width:82%; margin-right:10px; background:#faf9f6; border:1px solid #eeece6; border-radius:12px; vertical-align:top; padding:5px 4px 5px 10px; box-sizing:border-box; }
	.strip .thumb { width:54px; height:54px; border-radius:8px; }
	.strip .place-name { -webkit-line-clamp:1; }
	.place .hint { margin-top:3px; }
	.number,.plus-icon { width:28px; height:28px; border-radius:50%; background:var(--accent); color:white; font-size:13px; font-weight:600; }
	.plus-icon { background:var(--tint); transition:background-color 160ms ease; }
	.plus-icon.added { background:var(--accent); }
	.ordered .item { position:relative; border:none; }
	.ordered .item:not(:last-child)::after { content:''; position:absolute; left:13px; bottom:-14px; height:28px; border-left:2px solid #d9e5f6; }
	.route .title-row .strong { font-size:20px; color:#18181b; font-weight:700; }
	.route .total { background:#f4f4f5; color:#52525b; padding:2px 9px; border-radius:14px; }
	.route .duration { gap:4px; color:#71717a; }
	.route .item { height:72px; }
	.route .place { gap:9px; }
	.route .place-name { font-size:16px; -webkit-line-clamp:1; }
	.route .place .hint { margin-top:2px; line-height:18px; }
	.route .memo-line { font-size:13px; line-height:18px; color:#52525b; }
	.route .number { flex:none; width:24px; height:24px; }
	.route .item:not(:last-child)::after { left:11px; bottom:-20px; height:40px; border-color:#e4e4e7; }
	.route .plus-icon { background:#f4f4f5; }
	.route .actions { border-top:1px solid #f1f1f3; padding-top:12px; margin-top:5px; }
	.route .make { flex:1.25; }
	@media(max-width:359px) {
		.route .place .thumb { display:none; }
	}
	.plus,.reorder { width:44px; }
	.blank { gap:14px; min-height:100px; }
	.blank image { height:74px; width:74px; }
	.detail { max-height:10vh; margin-top:6px; }
	.atlas .save-stop { margin-top:14px; width:100%; border-radius:10px; height:46px; }
	.editorial-head { padding: 2px 0 6px; }
	.focus-eyebrow { gap: 8px; margin-bottom: 4px; }
	.eyebrow-left { gap: 6px; min-width: 0; }
	.eyebrow-text { font-size: 12px; color: #71717a; letter-spacing: .02em; }
	.eyebrow-right { gap: 6px; flex: none; }
	.wish-badge { flex: none; padding: 1px 7px; border-radius: 5px; font-size: 11px; font-weight: 600; line-height: 18px; }
	.locate-link { flex: none; gap: 3px; font-size: 12px; font-weight: 600; height: 28px; padding: 0 9px; border-radius: 7px; background: #faf9f6; border: 1px solid #e8e6e0; }
	.close-place { width: 32px; height: 32px; flex: none; }
	.close-place-box { width: 28px; height: 28px; border-radius: 8px; background: #f4f3ef; }
	.focus-name { font-size: 22px; font-weight: 700; line-height: 1.26; letter-spacing: -.01em; color: #18181b; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
	.tip-tags { flex-wrap: wrap; gap: 6px; margin-top: 8px; }
	.tip-tag {
		padding: 3px 8px; border-radius: 6px;
		background: #f7f6f2; border: 1px solid #ebe9e2;
		font-size: 11.5px; line-height: 16px; color: #52525b; font-weight: 500;
	}
	.hero-photo-wrap {
		margin-top: 10px; width: 100%; height: min(34vw, 134px);
		border-radius: 10px; overflow: hidden;
		background: #f4f3ef; border: 1px solid #eceae4;
	}
	.hero-photo { width: 100%; height: 100%; display: block; }
	.arrangement-card {
		display: block; width: 100%; text-align: left;
		margin-top: 10px; padding: 11px 12px; border-radius: 10px;
		background: #faf9f6; border: 1px solid #e8e6e0;
		box-sizing: border-box;
	}
	.arrangement-card.filled { background: #ffffff; border-color: #e4e2dc; }
	.arrangement-head { gap: 8px; }
	.arrangement-title { gap: 7px; font-size: 13px; color: #18181b; }
	.arrangement-icon { width: 24px; height: 24px; border-radius: 6px; flex: none; }
	.arrangement-cta { gap: 2px; font-size: 12px; font-weight: 600; flex: none; }
	.arrangement-badges { gap: 6px; margin-top: 8px; flex-wrap: wrap; }
	.time-chip, .stay-chip {
		height: 23px; padding: 0 8px; border-radius: 6px;
		font-size: 11.5px; font-weight: 600; gap: 4px;
		font-variant-numeric: tabular-nums;
	}
	.stay-chip { background: #f6f5f1; color: #52525b; border: 1px solid #e8e6e0; font-weight: 500; }
	.arrangement-memo {
		margin-top: 7px; font-size: 13px; line-height: 1.5; color: #3f3f46;
		display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
		white-space: pre-line;
	}
	.arrangement-empty { margin-top: 5px; font-size: 12px; line-height: 17px; color: #8c919e; }
	.notes-jump {
		width: 100%; min-height: 36px; margin: 2px 0 8px; padding: 6px 11px;
		border-radius: 8px; background: #faf9f6; border: 1px solid #efede8; box-sizing: border-box;
	}
	.notes-jump-copy { gap: 6px; font-size: 12px; color: #52525b; min-width: 0; }
	.notes-jump-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.route-dock {
		width: 100%; margin: 2px 0 10px; padding: 10px 12px;
		border-radius: 10px; border: 1px solid transparent; box-sizing: border-box;
	}
	.route-dock-copy { gap: 8px; font-size: 13.5px; color: #18181b; }
	.dock-badge { min-width: 22px; height: 22px; padding: 0 6px; border-radius: 6px; color: #ffffff; font-size: 12px; font-weight: 700; box-sizing: border-box; }
	.dock-go { gap: 2px; font-size: 13px; font-weight: 600; flex: none; }
	.atlas .spot-actions { gap: 8px; margin: 11px 0 8px; }
	.spot-actions .shortcut, .spot-actions .calendar-btn, .spot-actions .choose-btn {
		height: 44px; border-radius: 10px; font-size: 13.5px; font-weight: 600; gap: 5px; box-sizing: border-box;
	}
	.spot-actions .shortcut { flex: .85; background: #ffffff; border: 1px solid #e4e2dc; color: #18181b; }
	.spot-actions .calendar-btn { flex: 1; background: #faf9f6; border: 1px solid #e4e2dc; color: #18181b; }
	.spot-actions .choose-btn { flex: 1.15; background: var(--accent); color: #ffffff; }
	.spot-actions .choose-btn.removing { color: #52525b; background: #f3f2ee; border: 1px solid #e4e2dc; }
	.choose-btn .count { background: #ffffff36; padding: 0 5px; }
	@media(max-width:359px) {
		.atlas .spot-actions { gap: 6px; }
		.spot-actions .shortcut, .spot-actions .calendar-btn, .spot-actions .choose-btn { font-size: 13px; gap: 3px; }
		.arrangement-card { padding: 9px 10px; }
		.focus-name { font-size: 20px; }
	}
	.tip { margin:4px 0; font-size:13px; color:#52525b; line-height:1.55; }
	.actions { margin-top:12px; gap:10px; }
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
