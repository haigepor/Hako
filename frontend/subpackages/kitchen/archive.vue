<template>
	<view class="life archive" :style="{ '--accent': theme.accent }">
		<hako-header :title="titles[tab]" />
		<view class="page-body">
			<template v-if="!scope">
				<hako-skeleton v-if="auth.busy || (auth.signedIn && !space.failed && space.pair === undefined)" layout="grid" label="正在读取双人空间" />
				<hako-empty v-else-if="space.failed" failed title="无法读取双人空间" action="重试" @action="space.refresh()" />
				<hako-empty v-else :art="artwork + 'kitchen/diary.png'" title="一起留下日常"
					:hint="auth.signedIn ? '和另一半配对后，就能一起回看日常。' : '登录后查看你们的记录。'"
					:action="auth.signedIn ? '去配对' : '登录'" @action="account(auth.signedIn ? 'space' : 'login')" />
			</template>
			<template v-else>
				<view v-if="tab === 'search'" class="row search-box">
					<hako-icon name="search" :size="19" color="#667185" />
					<input class="fill" v-model="term" :focus="focus" :selection-start="selectStart" :selection-end="selectEnd"
						placeholder="搜索内容、地点或菜品" confirm-type="search" maxlength="80" @input="editQuery"
						@confirm="submit(term)" @blur="focus = false" />
					<button hover-class="none" v-if="term" class="touch center" aria-label="清空关键词" @click="clearQuery"><hako-icon name="x" color="#707885" :size="17" /></button>
					<button hover-class="none" v-else-if="searching" class="touch center" aria-label="筛选记录" @click="sheet = true"><hako-icon name="bars" :size="18" /></button>
				</view>
				<template v-if="searching">
					<view v-if="term.trim()" class="panel suggestions">
						<button hover-class="none" v-for="word in suggestions" :key="word" class="row" @click="submit(word)">
							<hako-icon name="search" color="#768295" :size="18" />
							<view class="fill ellipsis"><text v-for="(part,i) in highlight(word,term.trim())" :key="i" :class="{accent:part.hit}">{{ part.text }}</text></view>
						</button>
						<button hover-class="none" class="row accent" @click="submit(term)"><hako-icon name="search" :color="theme.accent" :size="18" /><text class="fill ellipsis">搜索「{{ term.trim() }}」</text></button>
						<view v-if="suggestionsUnavailable" class="notice">联想词暂不可用，仍可直接搜索。</view>
					</view>
					<template v-else>
						<view v-if="recent.length" class="panel block">
							<view class="between heading">最近搜索<button hover-class="none" class="touch center" aria-label="清空搜索历史" @click="clearHistory"><hako-icon name="trash" color="#68778b" :size="17" /></button></view>
							<view class="chips"><button hover-class="none" v-for="word in recent" :key="word" class="chip" @click="submit(word)"><text class="ellipsis">{{ word }}</text></button></view>
						</view>
						<view class="panel block">
							<view class="heading">按类型查找</view>
							<view class="row quick">
								<button hover-class="none" v-for="q in shortcuts" :key="q.name" class="fill" @click="shortcut(q.filters)">
									<view class="bubble center" :style="{background:q.color}"><hako-icon :name="q.icon" :size="23" /></view>{{ q.name }}
								</button>
							</view>
						</view>
						<view v-if="tags.length" class="panel block">
							<view class="heading">常用标签</view>
							<view class="chips"><button hover-class="none" v-for="tag in tags" :key="tag" class="chip" @click="shortcut({tag})">{{ tag }}</button></view>
						</view>
						<button hover-class="none" class="row center touch accent full" @click="archive('calendar')"><hako-icon name="calendar" :color="theme.accent" :size="17" />按日期查找</button>
					</template>
				</template>

				<template v-if="tab === 'calendar'">
					<archive-calendar :today="today" :day="day" :counts="counts" @pick="selectDay" />
					<view class="between day-title">
						<view class="row"><text class="heading">{{ dayLabel }}</text><text class="secondary">周{{ weekday }}{{ total ? ' · ' + total + ' 条' : '' }}</text></view>
						<button hover-class="none" v-if="stories.length" class="pill small" @click="compose"><hako-icon name="add" :size="15" color="#fff" />{{ day === today ? '记录' : '补记' }}</button>
					</view>
					<button hover-class="none" v-if="historyCount || anniversary" class="between memories panel" @click="archive('memories',day)">
						<view class="row"><hako-icon name="history" :color="theme.accent" />{{ historyCount ? '往年的这一天 · ' + historyCount + ' 条' : '这一天是你们的纪念日' }}</view>
						<hako-icon name="next" :size="16" />
					</button>
				</template>
				<template v-if="tab === 'memories'">
					<view class="between day-title"><text class="heading">{{ dayLabel }} · 往年回忆</text><button hover-class="none" class="touch accent" @click="archive('calendar',day)">打开日历</button></view>
					<button hover-class="none" v-if="anniversary" class="between memories panel" @click="anniversary.recordId ? record(anniversary.recordId) : kitchen('record','day='+day+'&anniversary=1')">
						<view class="row"><hako-icon name="heartOn" color="#f16e8b" />{{ anniversary.years ? '在一起 ' + anniversary.years + ' 周年' : '在一起的第一天' }}</view>
						<text class="accent">{{ anniversary.recordId ? '查看记录' : '补记当天' }} ›</text>
					</button>
				</template>
				<view v-if="tab === 'drafts'" class="row private"><hako-icon name="lock" color="#67758a" :size="16" />{{ total ? total + ' 份草稿 · ' : '' }}仅自己可见，发布后移到时光轴</view>
				<view v-if="tab === 'album'" class="between toolbar">
					<picker mode="date" fields="month" :value="month || today.slice(0,7)" :end="today.slice(0,7)" @change="setMonth(String($event.detail.value))">
						<view class="row heading touch">{{ month ? monthLabel(month) : '全部月份' }} <hako-icon name="down" :size="15" /></view>
					</picker>
					<button hover-class="none" v-if="month" class="touch accent" @click="setMonth('')">全部月份</button>
					<button hover-class="none" class="row filter-button" @click="sheet = true"><hako-icon name="bars" :size="16" />筛选{{ chips.length ? ' · ' + chips.length : '' }}</button>
				</view>
				<view v-if="tab === 'search' && !searching" class="between toolbar">
					<text v-if="loaded" class="secondary">找到 {{ total }} 条记录{{ mealCount == null ? '' : ' · ' + mealCount + ' 份菜单' }}</text>
					<text v-else class="secondary">搜索记录</text>
					<button hover-class="none" class="row filter-button" @click="sheet = true"><hako-icon name="bars" :size="16" />筛选</button>
				</view>
				<view v-if="(tab === 'album' || tab === 'search') && chips.length" class="chips active-filters">
					<button hover-class="none" v-for="chip in chips" :key="chip.id" class="chip chosen" :aria-label="'移除筛选：' + chip.label" @click="drop(chip.id)">
						{{ chip.label }}<hako-icon name="x" :size="14" :color="theme.accent" />
					</button>
				</view>
				<view v-if="failure && !loaded && !searching" class="panel problem"><hako-empty compact failed title="加载失败" :hint="failure" action="重试" @action="retry" /></view>
				<button hover-class="none" v-else-if="failure && !appendFailed" class="row center retry" @click="retry">
					<hako-icon name="retry" :color="theme.accent" :size="16" />{{ searching ? '标签加载失败' : '同步失败' }}，点此重试
				</button>
				<view v-else-if="!loaded && tab === 'album'" class="mosaic featured" aria-label="正在读取相册" aria-busy="true">
					<view v-for="n in 6" :key="n" class="asset placeholder" />
				</view>
				<hako-skeleton v-else-if="!loaded && !searching" layout="grid" label="正在读取" />

				<template v-if="!searching">
					<template v-if="tab === 'album' && photos.length">
						<view class="between count">
							<text class="secondary">{{ filters.media === 'image' ? total + ' 张照片' : filters.media === 'video' ? total + ' 段视频' : '照片和视频 · ' + total }}</text>
							<button hover-class="none" class="row link" @click="archive('calendar',month ? beijingDate(photos[0].occurredAt).slice(0,10) : today)"><hako-icon name="calendar" :size="16" :color="theme.accent" />日历</button>
						</view>
						<view v-for="group in albums" :key="group.month" class="album-group">
							<button hover-class="none" v-if="!month" class="row heading month-label" @click="setMonth(group.month)">{{ monthLabel(group.month) }}<hako-icon name="next" :size="15" color="#71717a" /></button>
							<view class="mosaic" :class="{ single:group.items.length === 1, featured: group.items.length === 3 || group.items.length > 4, pair: group.items.length === 2 || group.items.length === 4 }">
								<button hover-class="none" v-for="p in group.items" :key="p.recordId + p.photo.id" class="asset"
									:aria-label="beijingDate(p.occurredAt) + ' ' + p.author.name + (p.photo.kind === 'video' ? '的视频' : '的照片')" @click="openMedia(p)">
									<hako-photo :src="p.photo.thumb" />
									<hako-icon v-if="p.favorite" class="flag" name="bookmarkOn" :size="18" color="#fff" />
									<view v-if="p.photo.kind === 'video'" class="duration row"><hako-icon name="play" color="#fff" :size="14" />{{ duration(p.photo.durationMs) }}</view>
								</button>
							</view>
						</view>
					</template>
					<template v-else-if="stories.length">
						<view v-for="(s,i) in stories" :key="s.id">
							<view v-if="section(i)" class="heading month-label">{{ section(i) }}</view>
							<view class="panel story" :class="{ daily: tab === 'calendar' }">
								<button hover-class="none" class="row summary" @click="record(s.id,s.draft)">
									<view v-if="s.photo && tab !== 'calendar'" class="cover">
										<hako-photo :src="s.photo" />
										<view v-if="s.photos.length > 1 || videoCover(s)" class="duration row">
											<hako-icon :name="s.photos.length > 1 ? 'photo' : 'play'" color="#fff" :size="14" />{{ s.photos.length > 1 ? s.photos.length : '' }}
										</view>
									</view>
									<view class="fill">
										<view class="row author">
											<image v-if="!s.draft" lazy-load class="portrait" :src="s.views[0]?.author.avatar || (s.mine ? dinner.avatar : space.partnerAvatar)" mode="aspectFill" />
											<text class="fill ellipsis">{{ s.draft ? '上次编辑' : s.views[0]?.author.name }}</text>
											<text class="secondary">{{ stamp(s) }}</text>
											<hako-icon v-if="s.favorite" name="bookmarkOn" :size="16" :color="theme.accent" />
										</view>
										<view class="excerpt"><text v-for="(part,j) in highlight(s.title,query)" :key="j" :class="{ accent:part.hit }">{{ part.text }}</text></view>
										<view v-if="s.photo && tab === 'calendar'" class="scene"><hako-photo :src="s.photo" /></view>
										<view v-if="s.location || s.order || s.tags.length" class="row secondary context">
											<hako-icon :name="s.location ? 'pin' : s.order ? 'pot' : 'tag'" :size="14" color="#68778c" />
											<text class="ellipsis"><text v-for="(part,k) in highlight(context(s),query)" :key="k" :class="{ accent:part.hit }">{{ part.text }}</text></text>
										</view>
									</view>
								</button>
								<view v-if="s.draft" class="row draft-actions">
									<button hover-class="none" class="touch secondary" :disabled="deleting" @click="discard(s)">删除草稿</button>
									<button hover-class="none" class="row touch accent" :disabled="deleting" @click="record(s.id,true)">继续写<hako-icon name="next" :size="14" :color="theme.accent" /></button>
								</view>
							</view>
						</view>
					</template>
					<view v-else-if="loaded && !failure && !(tab === 'memories' && anniversary)" class="empty-panel" :class="{ panel:tab === 'calendar' }">
						<image :src="empty.art" mode="aspectFit" aria-hidden="true" />
						<view class="heading">{{ empty.text }}</view>
						<button hover-class="none" class="pill" @click="resolveEmpty">{{ empty.action }}</button>
						<button hover-class="none" v-if="tab === 'search' || tab === 'album'" class="row center touch accent full" @click="archive('calendar')">
							<hako-icon name="calendar" :size="17" :color="theme.accent" />打开日历
						</button>
					</view>
					<button hover-class="none" v-if="appendFailed" class="row center retry" @click="more"><hako-icon name="retry" :color="theme.accent" :size="16" />读取更早的内容失败，点此重试</button>
					<button hover-class="none" v-else-if="total > listSize && !failure" class="full center touch accent" :disabled="busy" @click="more">{{ busy ? '加载中…' : '加载更多' }}</button>
				</template>
			</template>
		</view>
		<archive-filter v-if="sheet" :album="tab === 'album'" :today="today" :filters="filters" @close="sheet = false" @apply="applyFilters" />
		<story-media-viewer v-if="preview" :items="preview.items" :start="preview.start" :story="preview.story" @close="closePreview" @favorite="favorite" />
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork, kitchenArt } from '@/utils/artwork'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { computed, nextTick, ref, watch } from 'vue'
	import { onLoad, onReachBottom, onShow, onUnload } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import StoryMediaViewer from './story-media.vue'
	import ArchiveCalendar from './archive-calendar.vue'
	import ArchiveFilter from './archive-filter.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import { useAuthStore } from '@/stores/auth'
	import { useDinner } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { account, kitchen } from '@/utils/navigation'
	import { message, showError } from '@/api/validation'
	import { ApiError } from '@/api/request'
	import { album, beijingDate, detail, removeStory, type Story } from '@/api/records'
	import { archiveCalendar, archiveRecords, archiveSuggestions, archiveTags, type ArchiveFilters } from '@/api/record-archive'
	import type { StoryMedia } from '@/api/record-media'

	const titles = { album:'共同相册', calendar:'日历回顾', search:'搜索记录', memories:'往年今日', drafts:'我的草稿' }
	type Tab = keyof typeof titles
	type Photo = Awaited<ReturnType<typeof album>>['items'][number]
	type Anniversary = Awaited<ReturnType<typeof archiveRecords>>['anniversary']
	const { theme } = useTheme()
	const auth = useAuthStore()
	const space = useSpace()
	const dinner = useDinner()
	const scope = computed(() => dinner.scope)
	const tab = ref<Tab>('search')
	const today = ref(beijingDate(Date.now()).slice(0,10))
	const day = ref(today.value)
	const month = ref('')
	const counts = ref<Record<string,number>>({})
	const historyCount = ref(0)
	const anniversary = ref<Anniversary>(null)
	const dayLabel = computed(() => Number(day.value.slice(5,7)) + '月' + Number(day.value.slice(8)) + '日')
	const weekday = computed(() => '日一二三四五六'[new Date(day.value+'T00:00:00Z').getUTCDay()])

	const term = ref('')
	const query = ref('')
	const submitted = ref(false)
	const searching = computed(() => tab.value === 'search' && !submitted.value)
	const focus = ref(false)
	const selectStart = ref(-1)
	const selectEnd = ref(-1)
	const recent = ref<string[]>([])
	const tags = ref<string[]>([])
	const suggestions = ref<string[]>([])
	const suggestionsUnavailable = ref(false)
	const sheet = ref(false)
	const filters = ref<ArchiveFilters>({})
	const shortcuts = [
		{name:'照片', icon:'photo', color:'#e3efff', filters:{media:'image'}},
		{name:'视频', icon:'video', color:'#eee8ff', filters:{media:'video'}},
		{name:'已关联菜单', icon:'pot', color:'#fff0db', filters:{withOrder:'true'}},
		{name:'收藏', icon:'bookmark', color:'#ffe9ee', filters:{favorite:'true'}}
	] as const
	const chips = computed(() => {
		const f = filters.value
		const entries: {id:keyof ArchiveFilters; label:string}[] = []
		if (f.from && f.to) entries.push({id:'from',label:f.from === f.to ? f.from : f.from + ' 至 ' + f.to})
		if (f.dishId) {
			const dish = stories.value.flatMap(s => s.order?.dishes ?? []).find(d => d.dishId === f.dishId)
			entries.push({id:'dishId',label:dish?.name || '指定菜品'})
		}
		if (f.tag) entries.push({id:'tag',label:'#' + f.tag})
		if (f.person) entries.push({id:'person',label:(f.person === 'me' ? '我' : '另一半') + (tab.value === 'album' ? '上传' : '记录')})
		if (f.media) entries.push({id:'media',label:{image:'照片',video:'视频',text:'纯文字'}[f.media]})
		if (f.withOrder) entries.push({id:'withOrder',label:'已关联菜单'})
		if (f.favorite) entries.push({id:'favorite',label:'仅看收藏'})
		return entries
	})
	const stories = ref<Story[]>([])
	const photos = ref<Photo[]>([])
	const albums = computed(() => {
		const groups: {month:string;items:Photo[]}[] = []
		for (const photo of photos.value) {
			const key = beijingDate(photo.occurredAt).slice(0,7)
			if (groups[groups.length-1]?.month !== key) groups.push({month:key,items:[]})
			groups[groups.length-1].items.push(photo)
		}
		return groups
	})
	const preview = ref<{items:StoryMedia[];start:number;story:Story}>()
	const total = ref(0)
	const listSize = computed(() => tab.value === 'album' ? photos.value.length : stories.value.length)
	const mealCount = ref<number>()
	const busy = ref(false)
	const loaded = ref(false)
	const failure = ref('')
	const appendFailed = ref(false)
	const deleting = ref(false)
	let ticket = 0
	const historyKey = computed(() => scope.value && auth.user ? 'hako:record-search:' + auth.user.userId + ':' + scope.value : '')
	watch(historyKey, (key, previous) => {
		if (previous) {
			resetList()
			term.value = query.value = ''
			filters.value = {}
			submitted.value = false
			preview.value = undefined
			sheet.value = false
			tags.value = []
			counts.value = {}
			month.value = ''
			day.value = today.value
		}
		const saved = key && uni.getStorageSync(key)
		recent.value = Array.isArray(saved) ? saved.filter(v => typeof v === 'string').slice(0,10) : []
	}, {immediate:true,flush:'sync'})

	onLoad(options => {
		if (options?.tab && Object.prototype.hasOwnProperty.call(titles,options.tab)) tab.value = options.tab as Tab
		const date = options?.day
		if (date && /^[1-9]\d{3}-\d\d-\d\d$/.test(date) && date <= today.value) {
			const parsed = Date.parse(date + 'T00:00:00Z')
			if (Number.isFinite(parsed) && new Date(parsed).toISOString().startsWith(date)) {
				day.value = date
				if (tab.value === 'album') month.value = date.slice(0,7)
				if (tab.value === 'search') filters.value = {from:date,to:date}
			}
		}
		if (tab.value === 'search' && options?.dishId) filters.value.dishId = options.dishId
		submitted.value = chips.value.length > 0
	})
	onShow(() => { today.value = beijingDate(Date.now()).slice(0,10) })
	onUnload(() => { ticket++; mediaRevision++ })
	let mediaRevision = 0
	useSpaceSync({ records: async () => {
		mediaRevision++
		const [listed, current] = await Promise.all([load(), refreshPreview()])
		return listed && current
	} })
	onReachBottom(() => { if (!failure.value) more() })

	function resetList() {
		ticket++
		loaded.value = false
		busy.value = false
		failure.value = ''
		appendFailed.value = false
		historyCount.value = total.value = 0
		anniversary.value = null
		mealCount.value = undefined
		photos.value = []
		stories.value = []
	}
	function restart() {
		resetList()
		void load()
	}
	function retry() { void load() }
	function more() {
		if (!busy.value && loaded.value && !searching.value && listSize.value < total.value && !sheet.value && !preview.value) void load(true)
	}

	async function load(append = false, minimum = 24): Promise<boolean> {
		const id = scope.value
		if (!id) return false
		const active = ++ticket
		const view = tab.value
		busy.value = true
		failure.value = ''
		appendFailed.value = false
		try {
			if (searching.value) {
				const names = await archiveTags(id)
				if (active !== ticket) return false
				tags.value = names
				return true
			}
			const options: Record<string,string|number> = {}
			for (const [key,value] of Object.entries(filters.value)) {
				if (value) options[key] = value
			}
			if (view === 'search' && query.value) options.q = query.value
			if (view === 'album' && month.value) options.month = month.value
			if (view === 'calendar' || view === 'memories') options.date = day.value
			const offset = append ? listSize.value : 0
			// 返回列表时连同已翻过的页一起刷新，保留相册滚动位置。
			const target = append ? offset + 24 : Math.max(minimum,listSize.value)
			let cursor = offset
			const images: Photo[] = []
			const rows: Story[] = []
			let size = 0
			let meals: number | undefined
			let date: Anniversary = null
			do {
				const page = {...options,offset:cursor,limit:Math.min(50,target-cursor)}
				if (view === 'album') {
					const result = await album(id,page)
					size = result.total
					images.push(...result.items)
					if (!result.items.length) break
					cursor += result.items.length
				} else {
					const result = await archiveRecords(id,view,page)
					size = result.total
					meals = result.mealCount
					date = result.anniversary
					rows.push(...result.items)
					if (!result.items.length) break
					cursor += result.items.length
				}
			} while (active === ticket && cursor < target && cursor < size)
			if (active !== ticket) return false
			if (view === 'calendar' && !append) {
				const [dots, history] = await Promise.all([
					archiveCalendar(id,day.value.slice(0,7)),
					archiveRecords(id,'memories',{date:day.value,limit:1})
				])
				if (active !== ticket) return false
				counts.value = dots
				historyCount.value = history.total
				date = history.anniversary
			}
			// 另一人新增或撤回记录后，原偏移指向的内容已经改变。连同刚请求的页一起刷新。
			if (append && size !== total.value) return load(false, target)
			if (view === 'album') {
				const all = append ? photos.value.concat(images) : images
				photos.value = [...new Map(all.map(p => [p.recordId + p.photo.id, p])).values()]
			} else {
				const all = append ? stories.value.concat(rows) : rows
				stories.value = [...new Map(all.map(s => [s.id, s])).values()]
			}
			mealCount.value = meals
			if (!append) anniversary.value = date
			total.value = size
			loaded.value = true
			return true
		} catch (err) {
			if (active === ticket) {
				if (err instanceof ApiError && err.code === 'couple_not_found') space.update(null)
				else {
					failure.value = message(err)
					appendFailed.value = append
				}
			}
			return false
		} finally {
			if (active === ticket) busy.value = false
		}
	}

	watch([term,searching,scope], ([word,editing,id],_,cleanup) => {
		suggestions.value = []
		suggestionsUnavailable.value = false
		const keyword = word.trim()
		if (!keyword || !editing || !id) return
		let current = true
		const timer = setTimeout(async () => {
			try {
				const names = await archiveSuggestions(id,keyword)
				if (current) suggestions.value = names.filter(name => name !== keyword).slice(0,8)
			} catch {
				if (current) suggestionsUnavailable.value = true
			}
		},260)
		cleanup(() => { current = false; clearTimeout(timer) })
	})
	function editQuery() {
		selectStart.value = selectEnd.value = -1
		failure.value = ''
		if (submitted.value) {
			submitted.value = false
			restart()
		}
	}
	function clearQuery() {
		term.value = query.value = ''
		editQuery()
		focus.value = true
	}
	function submit(value:string) {
		const word = value.trim().slice(0,80)
		term.value = query.value = word
		submitted.value = true
		focus.value = false
		if (word && historyKey.value) {
			recent.value = [word,...recent.value.filter(v => v !== word)].slice(0,10)
			uni.setStorageSync(historyKey.value,recent.value)
		}
		restart()
	}
	async function clearHistory() {
		const key = historyKey.value
		const answer = await uni.showModal({title:'清空搜索历史？',content:'仅清空你在本设备上这个空间的搜索历史，不影响另一半。',confirmText:'清空历史',confirmColor:'#df3349'})
		if (!answer.confirm || !key || key !== historyKey.value) return
		uni.removeStorageSync(key)
		recent.value = []
	}
	function applyFilters(value: ArchiveFilters) {
		sheet.value = false
		filters.value = {...value}
		if (tab.value === 'search') {
			submitted.value = true
			query.value = term.value.trim()
		}
		restart()
	}
	function shortcut(value:ArchiveFilters) {
		applyFilters({...filters.value,...value})
	}
	function drop(id:keyof ArchiveFilters) {
		const next = {...filters.value}
		delete next[id]
		if (id === 'from') delete next.to
		applyFilters(next)
	}
	function setMonth(value:string) {
		month.value = value
		restart()
	}
	function selectDay(date:string) {
		if (date.slice(0,7) !== day.value.slice(0,7)) counts.value = {}
		day.value = date
		restart()
	}
	function archive(view:Tab,date?:string) {
		const stack = getCurrentPages()
		if (view === 'calendar' && tab.value === 'memories' && stack[stack.length-2]?.route === 'subpackages/kitchen/archive') {
			uni.navigateBack()
			return
		}
		kitchen('archive','tab='+view+(date ? '&day='+date : ''))
	}
	function record(id:string,draft=false) {
		kitchen('record','record='+id+(draft ? '&edit=1' : ''))
	}
	function compose() {
		kitchen('record','day='+day.value)
	}
	async function discard(story: Story) {
		const id = scope.value
		if (!id || deleting.value) return
		deleting.value = true
		try {
			const answer = await uni.showModal({title:'删除这份草稿？',content:'仅删除你未发布的内容，删除后无法恢复。',confirmText:'删除草稿',confirmColor:'#df3349'})
			if (!answer.confirm || id !== scope.value) return
			await removeStory(id,story)
			if (id !== scope.value) return
			stories.value = stories.value.filter(s => s.id !== story.id)
			total.value = Math.max(0,total.value-1)
			await load()
		} catch (err) {
			if (id !== scope.value) return
			if (err instanceof ApiError && (err.status === 404 || err.status === 409)) {
				uni.showToast({title:err.status === 404 ? '草稿已移除' : '草稿已更新，请重新核对',icon:'none'})
				await load()
			} else showError(err)
		} finally {
			deleting.value = false
		}
	}
	let opening = false
	async function refreshPreview() {
		const open = preview.value
		if (!open) return true
		const revision = mediaRevision
		try {
			const story = await detail(scope.value, open.story.id)
			if (revision !== mediaRevision || preview.value !== open) return true
			const items = story.views.flatMap(v => v.photos)
			if (items.length) preview.value = { story, items, start: 0 }
			else preview.value = undefined
			return true
		} catch (err) {
			if (revision !== mediaRevision || preview.value !== open) return true
			// 暂时断线不等于媒体被撤回；保留预览和游标，重连后再次核对。
			if (!(err instanceof ApiError) || (err.status !== 404 && err.status !== 401)) return false
			preview.value = undefined
			if (err.code === 'couple_not_found') space.update(null)
			return true
		}
	}
	async function openMedia(photo:Photo) {
		if (opening) return
		const id = scope.value
		const revision = mediaRevision
		opening = true
		let errorText = ''
		uni.showLoading({title:'打开中',mask:true})
		try {
			const story = await detail(id,photo.recordId)
			if (id !== scope.value) return
			if (revision !== mediaRevision) throw new Error('相册已更新，请重新打开')
			const items = story.views.flatMap(v => v.photos)
			const start = items.findIndex(m => m.id === photo.photo.id)
			if (start < 0) {
				void load()
				throw new Error(photo.photo.kind === 'video' ? '视频已移除' : '照片已移除')
			}
			preview.value = {items,start,story}
		} catch (err) {
			if (err instanceof ApiError && err.code === 'record_not_found') {
				errorText = '这条记录已被移除'
				if (id === scope.value) void load()
			} else errorText = message(err)
		} finally {
			opening = false
			uni.hideLoading()
			if (id === scope.value && errorText) uni.showToast({title:errorText,icon:'none'})
		}
	}
	function favorite(id:string,value:boolean) {
		for (const photo of photos.value) if (photo.recordId === id) photo.favorite = value
		if (preview.value?.story.id === id) preview.value.story.favorite = value
	}
	function closePreview() {
		preview.value = undefined
		if (filters.value.favorite) void load()
	}

	function duration(ms:number) {
		const seconds = Math.ceil(ms/1000)
		return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
	}
	function videoCover(story:Story) {
		return story.views.find(view => view.photos.length)?.photos[0].kind === 'video'
	}
	function monthLabel(value:string) {
		return value.slice(0,4)+'年'+Number(value.slice(5,7))+'月'
	}
	function section(i:number) {
		if (tab.value === 'drafts' || tab.value === 'calendar') return ''
		const label = monthLabel(stories.value[i].time)
		return i && label === monthLabel(stories.value[i-1].time) ? '' : label
	}
	function stamp(story:Story) {
		const date = beijingDate(story.draft ? story.updatedAt : story.occurredAt)
		if (story.draft) return date.slice(0,10) === today.value ? '今天 ' + date.slice(11) : date
		if (tab.value === 'calendar') return date.slice(11)
		return Number(date.slice(5,7))+'月'+Number(date.slice(8,10))+'日'
	}
	function context(story:Story) {
		return [story.location,story.order?.dishes.map(d => d.name).join('、'),...story.tags.map(t => '#'+t)].filter(Boolean).join(' · ')
	}
	function highlight(text:string,keyword:string) {
		if (!keyword) return [{text,hit:false}]
		const lower = text.toLowerCase()
		const q = keyword.toLowerCase()
		let start = lower.indexOf(q)
		if (start < 0) return [{text,hit:false}]
		const left = Math.max(0,start-16)
		const end = Math.min(text.length,start+q.length+56)
		const parts: {text:string;hit:boolean}[] = []
		let cursor = left
		if (left) parts.push({text:'…',hit:false})
		while (start >= 0 && start < end) {
			if (start > cursor) parts.push({text:text.slice(cursor,start),hit:false})
			cursor = start+q.length
			parts.push({text:text.slice(start,cursor),hit:true})
			start = lower.indexOf(q,cursor)
		}
		if (cursor < end) parts.push({text:text.slice(cursor,end),hit:false})
		return parts
	}

	const empty = computed(() => {
		const base = kitchenArt + 'archive-'
		const art = base + (tab.value === 'album' ? 'album' : tab.value === 'search' ? 'search' : 'day') + '.png'
		if (chips.value.length) return {art,text:'没有符合筛选条件的内容',action:'清除筛选'}
		if (tab.value === 'album') return month.value ? {art,text:'这个月还没有照片或视频',action:'查看全部月份'}
			: {art,text:'还没有共同的照片或视频',action:'记录第一刻'}
		if (tab.value === 'calendar') return {art,text:'这一天还没有记录',action:day.value === today.value ? '记录今天' : '补记这一天'}
		if (tab.value === 'drafts') return {art,text:'还没有草稿',action:'写记录'}
		if (tab.value === 'memories') return {art,text:'往年的这一天还没有记录',action:'看看其他日期'}
		return query.value ? {art,text:'没有找到相关记录',action:'换个关键词'} : {art,text:'还没有记录',action:'写记录'}
	})
	async function resolveEmpty() {
		if (chips.value.length) return applyFilters({})
		if (tab.value === 'album' && month.value) return setMonth('')
		if (tab.value === 'memories') return archive('calendar',day.value)
		if (tab.value === 'search' && query.value) {
			focus.value = false
			selectStart.value = 0
			selectEnd.value = term.value.length
			await nextTick()
			focus.value = true
			return
		}
		compose()
	}

	usePullRefresh(async () => {
		if (!sheet.value && !preview.value && !searching.value) await load()
	})
</script>

<style scoped>
	.life.archive { --ink: #18181b; --quiet: #71717a; background: var(--page-glow); }
	.page-body { padding: 12px 16px calc(32px + var(--safe)); }
	.archive .full { width: 100%; gap: 6px; margin: 8px auto; font-size: 14px; }
	.archive .secondary { font-size: 13px; font-weight: 400; color: var(--quiet); }
	.archive .notice { margin: 36px 0; }
	.archive .problem { margin: 12px 0; }
	.archive .retry { width: 100%; min-height: 48px; color: var(--accent); font-size: 14px; gap: 6px; }
	.search-box { padding: 2px 4px 2px 16px; gap: 10px; border-radius: 24px; background: white; margin-bottom: 16px; }
	.search-box input { height: 44px; color: #141f34; font-size: 16px; }
	.suggestions { padding: 0 16px; margin-bottom: 12px; }
	.suggestions .row { gap: 12px; width: 100%; min-height: 52px; }
	.suggestions .row + .row { border-top: 1px solid var(--line); }
	.block { padding: 16px; margin-bottom: 16px; }
	.block .between { margin: -8px 0; }
	.block .heading { margin-bottom: 12px; }
	.block .between.heading { margin-bottom: 4px; }
	.archive .chip { min-height: 44px; max-width: 100%; height: auto; gap: 6px; padding: 7px 14px; overflow-wrap: anywhere; }
	.active-filters { margin-bottom: 14px; }
	.quick { margin: 16px -8px 0; }
	.quick .fill { text-align: center; font-size: 14px; }
	.bubble { width: 48px; height: 48px; margin: 0 auto 8px; border-radius: 18px; }
	.day-title { margin: 16px 0 12px; }
	.day-title .row { gap: 10px; }
	.archive .small { height: 44px; padding: 0 17px; font-size: 15px; }
	.archive .memories { width: 100%; margin-bottom: 14px; padding: 15px 16px; border-radius: 18px; font-size: 14px; }
	.memories .row, .private { gap: 8px; }
	.private { color: var(--quiet); font-size: 13px; margin: 2px 2px 16px; }
	.toolbar { margin: 0 0 8px; gap: 8px; }
	.toolbar .heading { font-size: 18px; gap: 6px; }
	.toolbar .accent { font-size: 13px; }
	.archive .filter-button { min-height: 44px; padding: 0 15px; border-radius: 24px; gap: 6px; background: white; font-size: 14px; flex: none; }
	.count { margin: -6px 0 4px; }
	.count .link { gap: 4px; }
	.month-label { margin: 18px 0 10px; }
	.album-group .month-label { min-height: 44px; margin: 4px 0; gap: 4px; }
	.count + .album-group .month-label { margin-top: -8px; }
	.mosaic {
		display: grid;
		grid-template-columns: repeat(3,minmax(0,1fr));
		grid-auto-rows: min(calc((100vw - 40px) / 3),146px);
		gap: 4px;
	}
	.mosaic.single { grid-template-columns: 1fr; grid-auto-rows: min(58vw, 268px); }
	.mosaic.pair { grid-template-columns: repeat(2,minmax(0,1fr)); grid-auto-rows: min(38vw,172px); }
	.mosaic .asset { position: relative; overflow: hidden; border-radius: 12px; width: 100%; height: 100%; background: #e6ebf2; }
	.mosaic.featured .asset:first-child { grid-column: span 2; grid-row: span 2; border-radius: 16px; }
	.mosaic.single .asset { border-radius: 20px; }
	.mosaic .placeholder { animation: album-pulse 1.2s ease-in-out infinite alternate; }
	@keyframes album-pulse { to { opacity: .45; } }
	.flag { position: absolute; top: 7px; right: 6px; filter: drop-shadow(0 1px 4px #0008); }
	.duration { position: absolute; bottom: 6px; right: 6px; background: #11192a88; border-radius: 14px; color: white; font-size: 12px; gap: 2px; padding: 2px 7px 2px 4px; }
	.story { margin-bottom: 12px; }
	.archive .summary { width: 100%; padding: 14px; gap: 13px; }
	.cover { position: relative; width: 94px; height: 98px; overflow: hidden; border-radius: 16px; background: #edf1f6; flex: none; }
	.author .portrait { width: 25px; height: 25px; border-radius: 50%; flex: none; }
	.author { gap: 6px; font-weight: 600; font-size: 14px; }
	.excerpt { display: -webkit-box; margin-top: 6px; font-size: 15px; line-height: 22px; overflow-wrap: anywhere; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: pre-line; }
	.context { margin-top: 6px; gap: 4px; }
	.daily .portrait { width: 32px; height: 32px; }
	.daily .scene { height: min(44vw,200px); overflow: hidden; border-radius: 16px; background: #edf1f6; margin: 10px 0; }
	.draft-actions { border-top: 1px solid var(--line); margin: 0 16px; justify-content: space-between; padding: 3px 0; }
	.draft-actions .row { gap: 3px; font-weight: 600; font-size: 14px; }
	.draft-actions button[disabled] { opacity: .55; }
	.empty-panel { padding: min(8vh,68px) 8px 12px; text-align: center; }
	.empty-panel image { width: 148px; height: 128px; margin: 0 auto 20px; }
	.empty-panel .pill { margin: 20px auto 0; width: min(184px,88%); height: 46px; }
	.empty-panel.panel { padding: 16px 12px 20px; }
	.empty-panel.panel image { width: 126px; height: 84px; margin-bottom: 8px; }
	.empty-panel.panel .heading { font-size: 15px; font-weight: 500; }
	.empty-panel.panel .pill { margin-top: 14px; }
	@media (max-width: 355px) {
		.archive .summary { gap: 9px; padding: 12px; }
		.story .cover { width: 72px; height: 88px; }
		.quick .fill { font-size: 13px; }
		.toolbar .heading { font-size: 16px; }
		.archive .filter-button { padding: 0 10px; }
	}
</style>
