<template>
	<hako-sheet v-if="ideas.panel === 'filter'" title="筛选 Hako 原创与已收录笔记" @close="ideas.panel = ''">
		<scroll-view scroll-y class="conditions" :show-scrollbar="false">
			<view v-for="group in groups" :key="group.key" class="condition">
				<view class="subtitle">{{ group.title }}</view>
				<view class="options">
					<button hover-class="none" v-for="option in group.options" :key="option.label" class="option center"
						:aria-pressed="draft[group.key] === option.value" @click="select(group.key, option.value)">
						<view class="center label" :class="{ chosen: draft[group.key] === option.value }">
							<hako-icon v-if="draft[group.key] === option.value" name="check" :size="15" :color="theme.accent" />
							{{ option.label }}
						</view>
					</button>
				</view>
			</view>
			<button hover-class="none" class="between toggle" @click="expanded = !expanded">
				<text class="subtitle">{{ expanded ? '收起条件' : '更多条件' }}</text>
				<view class="row hint">季节、预约、精力、双人状态<hako-icon name="down" :size="15" :class="{ up: expanded }" /></view>
			</button>
		</scroll-view>
		<view v-if="count === 0" class="hint center">没有符合条件的灵感，试着减少几个条件</view>
		<view class="row actions">
			<button hover-class="none" class="pill reset" @click="reset">重置</button>
			<button hover-class="none" v-if="unavailable" class="pill fill" @click="recount">加载失败，点此重试</button>
			<button hover-class="none" v-else class="pill fill" :disabled="count === null || count === 0" @click="ideas.apply(draft)">
				{{ count === null ? '正在查找…' : '查看 ' + count + ' 个结果' }}
			</button>
		</view>
	</hako-sheet>
	<hako-sheet v-else title="搜索灵感" @close="ideas.panel = ''">
		<view class="sources row">
			<button hover-class="none" v-for="tab in modes" :key="tab" class="fill touch center" :aria-selected="mode === tab"
				@click="switchMode(tab)">
				<view class="label center" :class="{ chosen: mode === tab }">{{ tab }}</view>
			</button>
		</view>
		<view v-if="mode === '已收录'" class="sources row">
			<button hover-class="none" v-for="source in sources" :key="source.label" class="fill touch center"
				:aria-pressed="draft.kind === source.value" @click="draft.kind = source.value">
				<view class="label center" :class="{ chosen: draft.kind === source.value }">
					<hako-icon v-if="draft.kind === source.value" name="check" :size="15" :color="theme.accent" />
					{{ source.label }}
				</view>
			</button>
		</view>
		<view class="row query">
			<view class="fill row field">
				<hako-icon name="search" :size="18" color="#71717a" />
				<input v-model="searchField" class="fill" :placeholder="placeholder"
					confirm-type="search" :maxlength="80" @confirm="search(query)" />
				<button hover-class="none" v-if="query" class="center touch" aria-label="清空输入" @click="query = ''"><hako-icon name="x" :size="16" /></button>
			</view>
			<button hover-class="none" class="accent center touch" @click="search(query)">搜索</button>
		</view>
		<scroll-view scroll-y class="results" :show-scrollbar="false">
		<template v-if="submitted && mode === '实时笔记'">
			<view class="row sorts">
				<button hover-class="none" class="touch" :class="{ accent: sort === 'general' }" @click="run(submitted, 'general')">综合</button>
				<button hover-class="none" class="touch" :class="{ accent: sort === 'latest' }" @click="run(submitted, 'latest')">最新</button>
				<text class="hint">{{ source === 'archive' && items.length ? '仅显示已收录笔记' : '' }}</text>
			</view>
			<hako-skeleton v-if="busy" layout="grid" label="正在搜索笔记" />
			<button hover-class="none" v-else-if="failed || !items.length" class="accent center touch" @click="run(submitted)">
				{{ failed ? '搜索失败，点此重试' : source === 'archive' ? '暂无实时内容，点此重试' : '没有找到笔记，重新搜索' }}
			</button>
			<hako-xhs-grid v-else :items="items" />
		</template>
		<hako-xhs-users v-else-if="submitted && mode === '找博主'" :query="submitted" />
		<template v-else>
		<view v-if="mode !== '已收录' && query.trim()">
			<button hover-class="none" v-for="term in suggestions" :key="term" class="touch row suggestion" @click="search(term)">
				<hako-icon name="search" :size="16" color="#71717a" /><text class="ellipsis">{{ displayText(term) }}</text>
			</button>
			<button hover-class="none" class="accent touch" @click="search(query)">搜索「{{ displayText(query.trim()) }}」</button>
		</view>
		<view v-else-if="ideas.recent.length">
			<view class="between">
				<text class="subtitle">最近搜索</text>
				<button hover-class="none" class="touch hint" @click="ideas.recent = []">清空</button>
			</view>
			<view class="chips">
				<button hover-class="none" v-for="term in ideas.recent" :key="term" class="chip" @click="search(term)"><text class="ellipsis">{{ displayText(term) }}</text></button>
			</view>
		</view>
		<view v-else-if="mode === '已收录'" class="suggestions">
			<view class="subtitle">试试这些</view>
			<view class="chips">
				<button hover-class="none" v-for="term in ['野餐','电影','陶杯','雨天']" :key="term" class="chip" @click="search(term)">{{ term }}</button>
			</view>
		</view>
		<view v-if="mode !== '已收录' && !query.trim()" class="trends">
			<view class="subtitle">猜你想搜</view>
			<hako-skeleton v-if="trends.busy" layout="comment" label="正在加载热搜" />
			<button hover-class="none" v-else-if="!words.length" class="center touch accent" @click="trends.load">暂无热搜，点此重试</button>
			<button v-for="(word,i) in words" :key="i" class="trend" hover-class="none" @click="search(word.searchWord)">
				<view>{{ displayText(word.title || word.searchWord) }}</view>
				<view v-if="word.desc && word.desc !== (word.title || word.searchWord)" class="hint">{{ displayText(word.desc) }}</view>
				<view v-if="word.title && word.title !== word.searchWord && word.desc !== word.searchWord" class="hint">{{ displayText(word.searchWord) }}</view>
			</button>
		</view>
		<button hover-class="none" v-if="mode === '已收录'" class="row random center" @click="draw">
			<hako-icon name="retry" :size="17" :color="theme.accent" />从当前结果中抽一个
		</button>
		</template>
		</scroll-view>
	</hako-sheet>
</template>

<script setup lang="ts">
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { displayText } from '@/utils/xhs'
	import { computed, ref, watch } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoXhsGrid from '@/components/hako-xhs-grid/hako-xhs-grid.vue'
	import HakoXhsUsers from '@/components/hako-xhs-users/hako-xhs-users.vue'
	import { useSuggestions, useTrends, useXhsSearch } from '@/composables/useXhsDiscovery'
	import { useTheme } from '@/composables/useTheme'
	import { useIdeas } from '@/stores/ideas'
	import { useSpace } from '@/stores/space'
	import { feed, type Filter } from '@/api/ideas'
	import { showError } from '@/api/validation'
	import { personal } from '@/utils/navigation'

	const ideas = useIdeas()
	const space = useSpace()
	const { theme } = useTheme()
	const query = ref(ideas.filter.q || '')
	const searchField = computed({
		get: () => displayText(query.value),
		set: (value: string) => { query.value = value }
	})
	const modes = ['实时笔记','找博主','已收录'] as const
	type Mode = typeof modes[number]
	const mode = ref<Mode>(ideas.filter.q || ideas.filter.kind ? '已收录' : '实时笔记')
	const submitted = ref('')
	const trends = useTrends()
	const words = computed(() => trends.data ? [...trends.data.queries, ...trends.data.aiWords].filter(w => w.searchWord) : [])
	const { items, source, sort, run, busy, failed, reset: clearResults } = useXhsSearch()
	const suggestions = useSuggestions(() => mode.value !== '已收录' && !submitted.value ? query.value.trim() : '')
	const placeholder = computed(() => mode.value === '找博主' ? '搜昵称或 haok 号'
		: mode.value === '实时笔记' ? '搜实时笔记' : '搜 Hako 原创或已收录笔记')
	watch(query, () => { submitted.value = ''; clearResults() }, { flush: 'sync' })
	watch([mode, query], () => {
		if (ideas.panel === 'search' && mode.value !== '已收录' && !query.value.trim()) void trends.load()
	}, { immediate: true })
	function switchMode(tab: Mode) {
		if (mode.value === tab) return
		mode.value = tab
		clearResults()
		if (tab === '已收录') submitted.value = ''
		else if (query.value.trim()) search(query.value)
	}
	const draft = ref<Filter>({ ...ideas.filter })
	const expanded = ref(false)
	const count = ref<number | null>(null)
	const unavailable = ref(false)

	type Key = Exclude<keyof Filter, 'q' | 'category' | 'seed' | 'limit' | 'offset'>
	function group<K extends Key>(key: K, title: string, entries: [string, Filter[K]][]) {
		return { key, title, options: [{ label: '不限', value: undefined }, ...entries.map(([label, value]) => ({ label, value }))] }
	}
	const basic = [
		group('minutes', '可用时间', [['30 分钟内',30], ['1 小时内',60], ['3 小时内',180], ['半天内',360], ['全天内',1440]]),
		group('budget', '双人预算', [['免费',0], ['50 元以内',50], ['100 元以内',100], ['300 元以内',300]]),
		group('place', '地点', [['室内','室内'], ['室外','室外']]),
		group('weather', '适合天气', [['晴天','晴'], ['雨天','雨'], ['雪天','雪']]),
		group('mood', '现在的心情', [['想放松','放松'], ['找新鲜感','新鲜感'], ['要仪式感','仪式感']])
	]
	const sources = [
		{ label: '搜全部', value: undefined },
		{ label: 'Hako 原创', value: 'original' },
		{ label: '已收录笔记', value: 'note' }
	] as const
	const extra = [
		group('season', '适合季节', [['春','春'], ['夏','夏'], ['秋','秋'], ['冬','冬']]),
		group('preparation', '准备程度', [['随时开始','随时开始'], ['简单准备','简单准备'], ['提前预约','提前预约']]),
		group('energy', '精力', [['低','低'], ['中','中'], ['高','高']]),
		group('kind', '内容来源', [['Hako 原创','original'], ['已收录笔记','note']]),
		group('state', '我的收藏与双人状态', [['已收藏','favorite'], ['我想做','mine'], ['对方想做','partner'], ['都想做','both'], ['已安排','planned'], ['已完成','done']])
	]
	expanded.value = extra.some(g => draft.value[g.key] !== undefined)
	const groups = computed(() => expanded.value ? [...basic, ...extra] : basic.map(g => ({
		...g, options: g.options.filter((o, index) => index < 4 || o.value === draft.value[g.key])
	})))

	function select(key: Key, value: Filter[Key]) {
		if (key === 'state' && value && (space.demo || !space.signedIn || (!space.pair && value !== 'favorite'))) {
			ideas.panel = ''
			return personal('space')
		}
		draft.value = { ...draft.value, [key]: value }
	}

	function reset() {
		draft.value = { q: ideas.filter.q, category: ideas.filter.category }
	}

	const revision = ref(0)
	function recount() { revision.value++ }
	watch([draft, revision], ([filter], _, cleanup) => {
		if (ideas.panel !== 'filter') return
		count.value = null
		unavailable.value = false
		let active = true
		const timer = setTimeout(async () => {
			try {
				const page = await feed({ ...filter, limit: 1 })
				if (active) count.value = page.total
			} catch {
				if (active) unavailable.value = true
			}
		}, 180)
		cleanup(() => { active = false; clearTimeout(timer) })
	}, { immediate: true })

	function search(text: string) {
		const q = text.trim().slice(0, 80)
		if (q) ideas.recent = [q, ...ideas.recent.filter(term => term !== q)].slice(0, 6)
		if (mode.value !== '已收录') {
			query.value = q
			submitted.value = q
			uni.hideKeyboard()
			if (q && mode.value === '实时笔记') void run(q)
			return
		}
		const { category, state, kind, seed } = draft.value
		// 笔记不具备原创活动的预算、时长等结构化字段。
		const filter = kind === 'note' ? { category, state, kind, seed } : draft.value
		void ideas.apply({ ...filter, q: q || undefined })
	}

	let drawing = false
	async function draw() {
		if (drawing) return
		const current = ideas.scope
		drawing = true
		try {
			const offset = Math.floor(Math.random() * Math.max(1, ideas.total))
			const page = await feed({ ...ideas.filter, offset, limit: 2 })
			if (ideas.panel !== 'search' || ideas.scope !== current) return
			const card = page.items.find(item => item.id !== ideas.lastDraw) || page.items[0]
			if (!card) return uni.showToast({ title: '没有可选灵感，请先调整筛选', icon: 'none' })
			ideas.lastDraw = card.id
			ideas.panel = ''
			ideas.open(card.id)
		} catch (error) {
			showError(error)
		} finally {
			drawing = false
		}
	}
</script>

<style scoped>
	.conditions { height: min(59vh,545px); }
	.condition { padding: 4px 0 10px; }
	.subtitle { font-size: 16px; font-weight: 600; }
	.options { display: flex; flex-wrap: wrap; gap: 0 7px; margin-top: 4px; }
	.options .option { flex: 1 0 auto; height: 44px; }
	.label { width: 100%; box-sizing: border-box; padding: 0 9px; border-radius: 20px; background: #f3f4f6; height: 34px; gap: 2px; color: #46474d; font-size: 13px; }
	.label.chosen { background: var(--tint); color: var(--accent); font-weight: 600; }
	.conditions .toggle { width: 100%; height: 48px; }
	.hint { color: #71717a; font-size: 13px; gap: 5px; }
	.sources { gap: 6px; margin-bottom: 10px; }
	.sources .label { padding: 0 3px; font-size: 14px; }
	.results { max-height: min(52vh, 500px); }
	.sorts { gap: 12px; margin-top: -4px; }
	.trends { margin-top: 16px; }
	.trends .trend, .suggestion.row { width: 100%; padding: 12px 0; text-align: left; border-bottom: 1px solid var(--line); gap: 8px; }
	.trend .hint { margin-top: 4px; }
	.up { transform: rotate(180deg); }
	.actions { margin-top: 14px; gap: 10px; }
	.actions .reset { background: #f3f4f6; color: #44454a; width: 27%; }
	.query { gap: 8px; margin-bottom: 18px; }
	.query .field { height: 44px; border-radius: 22px; background: #f3f4f6; padding: 0 12px 0 14px; gap: 8px; }
	.query input { height: 100%; background: transparent; font-size: 14px; }
	.query .field .touch { margin: 0 -12px 0 -8px; }
	.suggestions .subtitle { margin-bottom: 12px; }
	.chips .chip { max-width: 100%; }
	.random.center { margin: 22px 0 0; height: 46px; gap: 8px; color: var(--accent); background: var(--tint); border-radius: 24px; font-weight: 500; }
	@media (max-width: 360px) {
		.label { padding: 0 4px; }
		.sources .label { font-size: 13px; }
	}
</style>
