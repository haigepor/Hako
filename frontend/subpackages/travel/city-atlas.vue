<template>
	<view class="travel atlas" :style="{ '--accent': theme.accent }">
		<view class="map-frame">
			<atlas-canvas :center="summary.center" :panel="panel" :inset="inset" :spots="points" :selected="selected" :chosen="chosen"
				:route="line" :fit-key="fitKey" :saved="mode === 'saved' && !term" @select="select"
				@toggle-saved="change(mode === 'saved' && !term ? 'all' : 'saved')" />
			<view class="floating" :class="{ raised: scrolled }" :style="{ paddingTop: top+'px' }">
				<view class="row toolbar" :style="{ paddingRight: toolbarRight + 'px' }">
					<button hover-class="none" class="center back" aria-label="返回" @click="emit('back')"><hako-icon name="back" :size="21" /></button>
					<view class="row query grow">
						<hako-icon name="search" :size="17" color="#687381" />
						<input v-model="query" class="grow" maxlength="40" placeholder="搜索图内地点" confirm-type="search" @focus="returnToMap" />
						<button hover-class="none" v-if="query" class="touch center clear" aria-label="清空搜索" @click="query = ''"><hako-icon name="x" :size="16"/></button>
					</view>
				</view>
			</view>
			<scroll-view v-if="layers.length > 1" scroll-x class="layers" :style="{ top: top + 44 + 'px' }"
				:show-scrollbar="false" :scroll-into-view="mode==='all' ? 'start' : 'layer-'+mode">
				<view id="start" class="spacer" /><button hover-class="none" v-for="layer in layers" :key="layer.id" :id="'layer-'+layer.id" class="layer" :aria-selected="!term && mode===layer.id"
					:class="{ active: !term && mode===layer.id }" @click="change(layer.id)">{{ layer.name }}</button>
			</scroll-view>
		</view>
		<view class="tray" :class="[panel,{ overview:!current, route:planning && !current }]">
			<view @touchstart="startY = $event.touches[0].clientY" @touchend="swipe($event.changedTouches[0].clientY)">
				<button hover-class="none" class="center grip" :aria-label="panel === 'closed' ? '显示地点' : '收起地点'" @click="togglePanel"><view /></button>
				<view class="between title-row" :class="{ focused:!!current }">
					<view v-if="current" class="row grow focus-copy">
						<image v-if="detailPhoto" :key="detailPhoto" :src="detailPhoto" class="thumb" mode="aspectFill" @error="photoFailed" />
						<view v-else class="center category-icon" :style="{ backgroundColor:symbol(current).color+'18' }">
							<hako-icon :name="symbol(current).icon" :color="symbol(current).color" :size="24" />
						</view>
						<view class="grow">
							<view class="strong focus-name">{{ current.place.name }}</view>
							<view class="hint ellipsis">{{ locationText }}</view>
						</view>
					</view>
					<button hover-class="none" v-else class="row touch grow" @click="panel = panel === 'expanded' ? 'preview' : 'expanded'">
						<text class="strong ellipsis">{{ caption }}</text><text class="hint" :class="{ total:planning }">{{ points.length }} {{ line.length || planning ? '站' : '处' }}</text>
						<view :class="{ flipped:panel !== 'expanded' }" class="center"><hako-icon name="down" :size="14" color="#6d7886" /></view>
					</button>
					<button hover-class="none" v-if="current" class="center touch close-place" aria-label="关闭地点详情" @click="select(0)">
						<view class="center"><hako-icon name="x" :size="17" color="#52525b" /></view>
					</button>
					<button hover-class="none" v-else-if="term" class="row touch accent small basket" @click="citySearch = true"><hako-icon name="search" :color="theme.accent" :size="16" />搜全城</button>
					<button hover-class="none" v-else-if="!planning || panel === 'closed'" class="row touch accent small basket" @click="change(planning ? 'all' : 'plan')">
						<hako-icon :name="planning ? 'map' : 'case'" :size="17" :color="theme.accent" />
						{{ planning ? '继续选点' : '我的路线' }}<text v-if="!planning && chosen.length" class="center count">{{ chosen.length }}</text>
					</button>
					<view v-else-if="points.length" class="row hint duration"><hako-icon name="time" :size="15" color="#71717a" />停留共 {{ routeStay }}</view>
				</view>
			</view>
			<button hover-class="none" v-if="failed" class="hint accent touch" @click="emit('refresh')">收藏同步失败，点此刷新</button>
			<template v-if="current">
				<scroll-view v-if="current.tips.length || status(current)" scroll-y class="detail">
					<view v-if="status(current)" class="small accent">{{ status(current) }}</view>
					<view v-for="tip in current.tips" :key="tip" class="tip">{{ tip }}</view>
				</scroll-view>
				<button hover-class="none" class="row touch arrangement" :disabled="syncingNotes" @click="editNote">
					<hako-icon name="edit" :size="17" color="#52525b" />
					<text class="grow ellipsis">{{ notesFailed ? '同步失败，重试' : syncingNotes ? '正在同步安排' : arrangement?.note || (arrangement ? '编辑安排' : '添加备注与安排') }}</text>
					<view v-if="arrangement && !notesFailed && !syncingNotes" class="row visit">
						<hako-icon name="time" :size="16" color="#60616d" />{{ visitTime }}
					</view>
					<hako-icon name="next" :size="15" color="#8c909b" />
				</button>
				<view class="row actions spot-actions">
					<button hover-class="none" class="center touch shortcut" :aria-label="marked(current,true) ? '取消想去' : '想去'" :aria-pressed="marked(current,true)" :class="{ accent:marked(current,true) }" :disabled="busy || failed" @click="emit('wish',current.place)">
						<hako-icon :name="marked(current,true) ? 'bookmarkOn' : 'bookmark'" :color="marked(current,true) ? theme.accent : '#474f5f'" :size="21" />
						想去
					</button>
					<button hover-class="none" class="pill grow calendar" :style="{ backgroundColor:theme.accent+'12', color:theme.accent }" :disabled="syncingNotes" @click="save([current])">
						加入行程
					</button>
					<button hover-class="none" v-if="chosen.includes(selected) && !planning" class="pill grow choose" @click="change('plan')">
						查看路线<text class="center count">{{ chosen.length }}</text>
					</button>
					<button hover-class="none" v-else class="pill grow choose" :class="{ removing:planning }" :disabled="syncingNotes" @click="pick(current)">
						<hako-icon :name="planning ? 'minus' : 'add'" :color="planning ? '#53535b' : '#fff'" :size="17" />
						{{ planning ? '移出路线' : '加入路线' }}
					</button>
				</view>
			</template>
			<template v-else-if="panel !== 'closed'">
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
								<image v-if="spot.photo && !broken[spot.id]" class="thumb" :src="spot.photo" mode="aspectFill" lazy-load @error="broken[spot.id] = true" />
								<view v-else class="center thumb" :style="{ backgroundColor: symbol(spot).color+'18' }">
									<hako-icon :name="symbol(spot).icon" :size="22" :color="symbol(spot).color" />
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
		:topic="topic" :name="current?.place.name" :tag="current?.tag" @cover="noteCover = $event" />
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
	import SpotMatches from './spot-matches.vue'
	import SpotNotes from './spot-notes.vue'
	import { symbol } from './atlas-geometry'
	import AtlasCanvas from './atlas-canvas.vue'
	import { art, placeKey, stop, stay, emptyDay } from './guide'
	import { toast } from './actions'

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
	const noteCover = ref('')
	const detailPhoto = computed(() => current.value?.photo && !broken.value[selected.value] ? current.value.photo : noteCover.value)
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
	const inset = top + 44 + (layers.length>1 ? 50 : 0)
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
		padding-bottom:4px; pointer-events:none; background:linear-gradient(#f5f9ffe6,transparent);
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
	.place .thumb { display:flex; width:44px; height:44px; }
	.strip { white-space:nowrap; height:74px; }
	.strip .item { display:inline-flex; width:81%; margin-right:10px; background:#f4f7fb; border-radius:16px; vertical-align:top; padding:4px 3px 4px 10px; box-sizing:border-box; border:none; }
	.strip .thumb { width:52px; height:52px; }
	.strip .place-name { -webkit-line-clamp:1; }
	.place .hint { margin-top:3px; }
	.number,.plus-icon { width:28px; height:28px; border-radius:50%; background:var(--accent); color:white; font-size:13px; font-weight:600; }
	.plus-icon { background:#e4effe; }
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
	.detail { max-height:16vh; }
	.atlas .save-stop { margin-top:16px; width:100%; }
	.title-row.focused { margin: 5px -6px 5px 0; gap: 8px; }
	.focus-copy { gap: 13px; }
	.focused .focus-name { font-size: 21px; font-weight: 700; line-height: 1.32; color:#18181b; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
	.focus-copy .hint { margin-top: 5px; color: #71717a; font-size:14px; }
	.category-icon,.focus-copy .thumb { flex:none; width:72px; height:72px; border-radius:18px; }
	.focus-copy .category-icon { width:60px; height:60px; }
	.close-place { width:44px; flex:none; align-self:flex-start; }
	.close-place view { width:30px; height:30px; border-radius:50%; background:#f2f3f5; }
	.atlas .arrangement { margin-top: 13px; border-radius: 14px; background: #f5f5f7; font-size: 14px; color: #45454e; gap: 8px; width:100%; padding: 6px 12px; text-align:left; }
	.visit { font-size:13px; flex:none; gap:5px; color:#52525b; white-space:nowrap; }
	.visit::before { content:''; height:15px; width:1px; background:#dadbe0; margin-right:5px; }
	.atlas .spot-actions { gap: 9px; margin: 12px 0 14px; }
	.atlas .spot-actions .pill { font-size: 15px; gap: 5px; }
	.atlas .spot-actions .removing { color: #53535b; background: #f2f3f5; }
	.spot-actions .shortcut { flex: .82; height:48px; border-radius:30px; border:1px solid #dedee4; gap:5px; font-weight:550; }
	.spot-actions .choose { flex:1.22; }
	.choose .count { background:#ffffff36; padding:0 1px; }
	@media(max-width:359px) {
		.atlas .spot-actions { gap: 6px; }
		.atlas .spot-actions .pill { font-size: 14px; gap: 3px; }
		.atlas .arrangement { padding: 6px 9px; font-size: 13px; gap:5px; }
		.focus-copy .thumb { width:58px; height:58px; }
		.focused .focus-name { font-size:18px; }
	}
	.tip { margin:6px 0; line-height:1.6; }
	.actions { margin-top:12px; gap:10px; }
	@media(max-height:700px) {
		.list:not(.strip) { height:100px; }
		.expanded .list { height:25vh; }
		.title-row .strong { font-size:16px; }
		.atlas .spot-actions { margin:9px 0; }
		.atlas .arrangement { margin-top: 9px; }
		.focus-copy .thumb { width:56px; height:56px; }
		.detail { max-height:12vh; }
	}
</style>
