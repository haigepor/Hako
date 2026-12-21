<template>
	<view class="life idea-search" :class="{ browsing: !!submitted }" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view class="sticky-top" :class="{ raised: scrolled }">
			<hako-header title="搜索灵感" :intercept="!!submitted" @back="goBack" />
			<view class="search-wrap">
				<view class="row input-capsule">
					<hako-icon name="search" :size="17" color="#71717a" />
					<input
						v-model="searchField"
						class="fill search-input"
						:placeholder="placeholder"
						placeholder-style="color:#a1a1aa"
						confirm-type="search"
						:focus="autoFocus"
						:maxlength="80"
						@confirm="submit(query)"
						@blur="autoFocus = false"
					/>
					<button v-if="query" hover-class="none" class="center clear-btn" aria-label="清空输入" @click="clearInput">
						<view class="clear-dot center"><hako-icon name="x" :size="12" color="#ffffff" /></view>
					</button>
					<view class="capsule-sep" />
					<button hover-class="none" class="center inline-submit" @click="submit(query)">搜索</button>
				</view>
			</view>
			<view class="row tab-bar">
				<button
					v-for="tab in modes"
					:key="tab.key"
					hover-class="none"
					class="fill center tab-item"
					:class="{ active: mode === tab.key }"
					:aria-selected="mode === tab.key"
					@click="switchMode(tab.key)"
				>
					<text>{{ tab.label }}</text>
					<view v-if="mode === tab.key" class="tab-line" />
				</button>
			</view>
		</view>

		<view class="body" :class="{ 'results-body': !!submitted }">
			<!-- 搜索结果态：实时笔记 -->
			<template v-if="submitted && mode === 'live'">
				<view class="between result-bar">
					<view class="row sort-pills">
						<button hover-class="none" class="sort-pill center" :class="{ on: sort === 'general' }" @click="run(submitted, 'general')">综合</button>
						<button hover-class="none" class="sort-pill center" :class="{ on: sort === 'latest' }" @click="run(submitted, 'latest')">最新</button>
					</view>
					<text class="result-hint ellipsis">{{ source === 'archive' && items.length ? '已收录笔记' : '实时结果' }}</text>
				</view>
				<hako-skeleton v-if="busy" layout="feed" label="正在搜索笔记" />
				<hako-empty
					v-else-if="failed"
					compact
					failed
					title="搜索暂时失败"
					hint="网络波动或服务繁忙，请稍后再试。"
					action="重新搜索"
					@action="run(submitted, sort)"
				/>
				<hako-empty
					v-else-if="!items.length"
					compact
					title="没有找到相关笔记"
					:hint="source === 'archive' ? '实时内容暂不可用，换个词或切到 Hako 灵感试试。' : '换个关键词，或者切换到 Hako 灵感看看。'"
					action="重新搜索"
					@action="run(submitted, sort)"
				/>
				<hako-xhs-grid v-else :items="items" />
			</template>

			<!-- 搜索结果态：Hako 灵感（原创 + 已收录笔记） -->
			<template v-else-if="submitted && mode === 'library'">
				<view class="between result-bar">
					<view class="row sort-pills">
						<button
							v-for="src in librarySources"
							:key="src.label"
							hover-class="none"
							class="sort-pill center"
							:class="{ on: libraryKind === src.value }"
							@click="changeLibraryKind(src.value)"
						>
							{{ src.label }}
						</button>
					</view>
					<text v-if="!libraryBusy || libraryItems.length" class="result-hint">共 {{ libraryTotal }} 条</text>
				</view>
				<hako-skeleton v-if="libraryBusy && !libraryItems.length" layout="feed" label="正在搜索 Hako 灵感" />
				<hako-empty
					v-else-if="libraryFailed && !libraryItems.length"
					compact
					failed
					title="加载失败"
					hint="暂时无法读取 Hako 灵感。"
					action="点此重试"
					@action="loadLibrary(0)"
				/>
				<hako-empty
					v-else-if="!libraryItems.length"
					compact
					title="没有找到相关灵感"
					hint="可以试试更简短的关键词，或切到实时笔记搜一搜。"
					action="搜实时笔记"
					@action="switchMode('live')"
				/>
				<view v-else class="results">
					<view class="flow-grid">
						<view v-for="(column, side) in libraryColumns" :key="side" class="flow-column">
							<view v-for="card in column" :key="card.id" class="flow-card" @click="openIdea(card.id)">
								<view class="flow-cover" :style="{ paddingTop: card.frame + '%' }">
									<view class="flow-image"><hako-photo :src="card.cover.src" /></view>
									<view v-if="cardStatus(card)" class="row status">
										<hako-icon v-if="card.planned" name="calendar" :size="14" :color="theme.accent" />
										<hako-icon v-else-if="card.mine || card.partner" name="heartOn" :size="14" color="#f4677a" />
										<hako-icon v-else name="checkCircle" :size="14" :color="theme.accent" />
										<text class="ellipsis">{{ cardStatus(card) }}</text>
									</view>
								</view>
								<view class="flow-title">{{ displayText(card.title) }}</view>
								<view class="flow-meta">
									<view class="flow-face">
										<hako-icon :name="card.kind === 'note' ? 'book' : 'star'" :size="14" :color="card.kind === 'note' ? '#e84c69' : theme.accent" />
									</view>
									<text class="flow-author">{{ cardByline(card) }}</text>
									<button
										hover-class="none"
										class="flow-action"
										:aria-label="card.favorite ? '取消收藏' : '收藏灵感'"
										:disabled="savingCard[card.id]"
										@click.stop="toggleBookmark(card)"
									>
										<hako-icon :name="card.favorite ? 'bookmarkOn' : 'bookmark'" :size="17" :color="card.favorite ? theme.accent : '#5e6572'" />
									</button>
								</view>
							</view>
						</view>
					</view>
					<button
						v-if="libraryFailed"
						hover-class="none"
						class="end center touch accent"
						@click="loadLibrary(libraryNext ?? libraryItems.length)"
					>
						加载失败，点此重试
					</button>
					<button
						v-else
						hover-class="none"
						class="end center touch muted"
						:disabled="libraryBusy || libraryNext === null"
						@click="moreLibrary"
					>
						{{ libraryBusy ? '正在加载…' : libraryNext !== null ? '加载更多' : '已经到底了' }}
					</button>
				</view>
			</template>

			<!-- 搜索结果态：找博主 -->
			<template v-else-if="submitted && mode === 'author'">
				<view class="users-wrap">
					<hako-xhs-users :query="submitted" />
				</view>
			</template>

			<!-- 输入联想态 -->
			<view v-else-if="mode !== 'library' && query.trim()" class="suggest-list">
				<button hover-class="none" class="row suggest-row primary-suggest" @click="submit(query)">
					<view class="suggest-icon center"><hako-icon name="search" :size="15" :color="theme.accent" /></view>
					<text class="fill ellipsis accent">搜索「{{ displayText(query.trim()) }}」</text>
					<hako-icon name="next" :size="14" color="#a1a1aa" />
				</button>
				<button
					v-for="term in suggestions"
					:key="term"
					hover-class="none"
					class="row suggest-row"
					@click="submit(term)"
				>
					<view class="suggest-icon muted-icon center"><hako-icon name="search" :size="14" color="#71717a" /></view>
					<text class="fill ellipsis">{{ displayText(term) }}</text>
				</button>
			</view>

			<!-- 空闲发现态（纯净无卡片框手账风） -->
			<template v-else>
				<view v-if="ideas.recent.length" class="section">
					<view class="between section-head">
						<text class="section-label">最近搜索</text>
						<button hover-class="none" class="center clear-history" aria-label="清空搜索历史" @click="ideas.recent = []">
							<hako-icon name="trash" :size="16" color="#a1a1aa" />
						</button>
					</view>
					<view class="tag-flow">
						<button v-for="term in ideas.recent" :key="term" hover-class="none" class="pill-tag" @click="submit(term)">
							<text class="ellipsis">{{ displayText(term) }}</text>
						</button>
					</view>
				</view>

				<view class="section">
					<view class="between section-head">
						<text class="section-label">热门灵感</text>
					</view>
					<view class="tag-flow">
						<button v-for="(word, idx) in hotKeywords" :key="word" hover-class="none" class="row pill-tag" @click="submit(word)">
							<text>{{ word }}</text>
							<view v-if="idx < 2" class="hot-dot" />
						</button>
					</view>
				</view>

				<button v-if="mode === 'library'" hover-class="none" class="between lucky-row" @click="draw">
					<view class="row fill lucky-left">
						<view class="lucky-badge center"><hako-icon name="retry" :size="19" :color="theme.accent" /></view>
						<view class="fill">
							<view class="lucky-title">不知道今天做什么？</view>
							<view class="hint">从 Hako 手记里随机抽一个约会点子</view>
						</view>
					</view>
					<hako-icon name="next" :size="16" color="#a1a1aa" />
				</button>

				<view v-else class="section trends-section">
					<view class="between section-head">
						<text class="section-label">猜你想搜</text>
						<button hover-class="none" class="row refresh-trends" @click="trends.load(true)">
							<text>换一批</text>
							<hako-icon name="retry" :size="14" color="#71717a" />
						</button>
					</view>
					<hako-skeleton v-if="trends.busy" layout="comment" label="正在加载热搜" />
					<button v-else-if="!words.length" hover-class="none" class="center touch accent retry-trends" @click="trends.load(true)">
						暂无热搜推荐，点此重试
					</button>
					<view v-else class="trend-list">
						<button
							v-for="(word, i) in words"
							:key="i"
							hover-class="none"
							class="row trend-item"
							@click="submit(word.searchWord)"
						>
							<text class="rank center" :class="{ top: i < 3 }">{{ i + 1 }}</text>
							<view class="fill">
								<view class="trend-title ellipsis">{{ displayText(word.title || word.searchWord) }}</view>
								<view v-if="word.desc && word.desc !== (word.title || word.searchWord)" class="trend-desc ellipsis">
									{{ displayText(word.desc) }}
								</view>
							</view>
						</button>
					</view>
				</view>
			</template>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, watch } from 'vue'
	import { onLoad, onPageScroll, onReachBottom } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoXhsGrid from '@/components/hako-xhs-grid/hako-xhs-grid.vue'
	import HakoXhsUsers from '@/components/hako-xhs-users/hako-xhs-users.vue'
	import { useSuggestions, useTrends, useXhsSearch } from '@/composables/useXhsDiscovery'
	import { useTheme } from '@/composables/useTheme'
	import { useIdeas } from '@/stores/ideas'
	import { useDinner } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { favorite, feed, type Card } from '@/api/ideas'
	import { showError } from '@/api/validation'
	import { displayText, ideaPath, openIdeaPage } from '@/utils/xhs'
	import { account, back } from '@/utils/navigation'
	import { createWaterfall } from '@/utils/waterfall'

	type Mode = 'live' | 'library' | 'author'
	const modes: Array<{ key: Mode; label: string }> = [
		{ key: 'live', label: '实时笔记' },
		{ key: 'library', label: 'Hako 灵感' },
		{ key: 'author', label: '找博主' }
	]
	const librarySources: Array<{ label: string; value: 'original' | 'note' | undefined }> = [
		{ label: '全部', value: undefined },
		{ label: 'Hako 手记', value: 'original' },
		{ label: '已收录笔记', value: 'note' }
	]
	const hotKeywords = ['公园野餐', '宅家电影', '雨天计划', '夜宵美食', '拍照机位', 'Citywalk', '周末约会', '手工陶杯']

	const { theme } = useTheme()
	const ideas = useIdeas()
	const dinner = useDinner()
	const space = useSpace()

	const scrolled = ref(false)
	onPageScroll(({ scrollTop }) => { scrolled.value = scrollTop > 4 })

	const mode = ref<Mode>('live')
	const query = ref('')
	const submitted = ref('')
	const autoFocus = ref(false)
	const searchField = computed({
		get: () => displayText(query.value),
		set: (value: string) => { query.value = value }
	})
	const placeholder = computed(() =>
		mode.value === 'author'
			? '搜昵称或 haok 号'
			: mode.value === 'live'
				? '搜约会攻略、拍照、探店笔记'
				: '搜 Hako 手记或已收录灵感'
	)

	const trends = useTrends()
	const words = computed(() =>
		trends.data ? [...trends.data.queries, ...trends.data.aiWords].filter(w => w.searchWord) : []
	)
	const { items, source, sort, run, busy, failed, reset: clearLive } = useXhsSearch()
	const suggestions = useSuggestions(
		() => query.value.trim(),
		() => mode.value !== 'library' && !submitted.value
	)

	const libraryKind = ref<'original' | 'note' | undefined>(undefined)
	const libraryItems = ref<Card[]>([])
	const libraryTotal = ref(0)
	const libraryNext = ref<number | null>(null)
	const libraryBusy = ref(false)
	const libraryFailed = ref(false)
	const savingCard = ref<Record<string, boolean>>({})
	let libraryTicket = 0

	function resetLibrary() {
		libraryTicket++
		libraryItems.value = []
		libraryTotal.value = 0
		libraryNext.value = null
		libraryBusy.value = false
		libraryFailed.value = false
	}

	async function loadLibrary(offset: number) {
		const q = submitted.value
		if (!q) return
		const ticket = ++libraryTicket
		libraryBusy.value = true
		libraryFailed.value = false
		try {
			const page = await feed({ q, kind: libraryKind.value, offset, limit: 16 })
			if (ticket !== libraryTicket) return
			if (offset === 0) {
				libraryItems.value = page.items
			} else {
				const seen = new Set(libraryItems.value.map(c => c.id))
				libraryItems.value = libraryItems.value.concat(page.items.filter(c => !seen.has(c.id)))
			}
			libraryTotal.value = page.total
			libraryNext.value = page.next
		} catch {
			if (ticket === libraryTicket) libraryFailed.value = true
		} finally {
			if (ticket === libraryTicket) libraryBusy.value = false
		}
	}

	function moreLibrary() {
		if (libraryBusy.value || libraryNext.value === null) return
		void loadLibrary(libraryNext.value)
	}

	function changeLibraryKind(value: 'original' | 'note' | undefined) {
		if (libraryKind.value === value) return
		libraryKind.value = value
		if (submitted.value) void loadLibrary(0)
	}

	const libraryColumns = computed(() => {
		const flow = createWaterfall<Card>(card => {
			const { width, height } = card.cover
			return card.kind === 'original' && width === height ? undefined : height / width
		})
		libraryItems.value.forEach(flow.push)
		return flow.columns
	})

	function cardStatus(card: Card) {
		if (card.planned) return '已安排'
		if (card.mine && card.partner) return '都想做'
		if (card.partner) return dinner.partner + '想做'
		if (card.mine) return '我想做'
		return card.done ? '已完成' : ''
	}

	function cardByline(card: Card) {
		if (card.kind === 'note') return 'haok · ' + (card.category ? card.category + '笔记' : '原笔记')
		const min = card.durationMax
		if (!min) return 'Hako 手记'
		const duration = min % 60 === 0 ? min / 60 + '小时' : min + '分钟'
		return 'Hako · ' + duration
	}

	function openIdea(id: string) {
		openIdeaPage(ideaPath(id))
	}

	async function toggleBookmark(card: Card) {
		if (!space.signedIn || space.demo) return account('login', 'resume=1')
		if (savingCard.value[card.id]) return
		savingCard.value[card.id] = true
		try {
			const result = await favorite(card.id, !card.favorite)
			const row = libraryItems.value.find(c => c.id === card.id)
			if (row) row.favorite = result.favorite
			uni.showToast({ title: result.favorite ? '已收藏' : '已取消收藏', icon: 'none' })
		} catch (error) {
			showError(error)
		} finally {
			delete savingCard.value[card.id]
		}
	}

	let drawing = false
	async function draw() {
		if (drawing) return
		drawing = true
		try {
			const page = await feed({ kind: 'original', seed: Date.now(), offset: 0, limit: 2 })
			const card = page.items.find(item => item.id !== ideas.lastDraw) || page.items[0]
			if (!card) return uni.showToast({ title: '暂无可抽取的灵感', icon: 'none' })
			ideas.lastDraw = card.id
			openIdea(card.id)
		} catch (error) {
			showError(error)
		} finally {
			drawing = false
		}
	}

	function executeSearch(q: string) {
		submitted.value = q
		uni.hideKeyboard()
		if (!q) return
		if (mode.value === 'live') {
			void run(q)
		} else if (mode.value === 'library') {
			void loadLibrary(0)
		}
	}

	function submit(text: string) {
		const q = text.trim().slice(0, 80)
		if (!q) {
			uni.showToast({ title: '先输入想搜的关键词吧', icon: 'none' })
			return
		}
		query.value = q
		ideas.recent = [q, ...ideas.recent.filter(term => term !== q)].slice(0, 8)
		executeSearch(q)
	}

	function clearInput() {
		query.value = ''
		submitted.value = ''
		clearLive()
		resetLibrary()
		autoFocus.value = true
	}

	function switchMode(next: Mode) {
		if (mode.value === next) return
		mode.value = next
		clearLive()
		resetLibrary()
		if (next !== 'library' && !query.value.trim()) void trends.load()
		if (submitted.value) {
			executeSearch(submitted.value)
		} else if (query.value.trim()) {
			submit(query.value)
		}
	}

	function goBack() {
		if (submitted.value) {
			submitted.value = ''
			clearLive()
			resetLibrary()
			uni.pageScrollTo({ scrollTop: 0, duration: 0 })
			return
		}
		back()
	}

	watch(query, value => {
		if (!value.trim() && submitted.value) {
			submitted.value = ''
			clearLive()
			resetLibrary()
		}
	})

	onLoad(q => {
		if (q?.mode === 'library' || q?.mode === 'author' || q?.mode === 'live') mode.value = q.mode
		if (q?.q) {
			const keyword = decodeURIComponent(q.q).trim().slice(0, 80)
			if (keyword) {
				query.value = keyword
				submit(keyword)
				return
			}
		}
		if (mode.value !== 'library') void trends.load()
	})

	onReachBottom(() => {
		if (submitted.value && mode.value === 'library' && !libraryFailed.value) moreLibrary()
	})
</script>

<style scoped>
	@import '../../styles/waterfall.css';

	.idea-search {
		background: #ffffff;
		min-height: 100vh;
		padding-bottom: max(28px, env(safe-area-inset-bottom));
	}
	.idea-search.browsing {
		background: #f6f7f9;
	}
	.sticky-top {
		position: sticky;
		top: 0;
		z-index: 9;
		background: #ffffff;
		transition: box-shadow 160ms ease;
	}
	.sticky-top.raised {
		box-shadow: 0 2px 10px rgba(24, 24, 27, 0.05);
	}
	.search-wrap {
		padding: 4px 16px 8px;
	}
	.input-capsule {
		height: 40px;
		padding: 0 4px 0 13px;
		border-radius: 999px;
		background: #f4f4f5;
		gap: 8px;
	}
	.search-input {
		height: 100%;
		font-size: 14.5px;
		color: #18181b;
		background: transparent;
	}
	.clear-btn {
		width: 30px;
		height: 30px;
		flex: none;
	}
	.clear-dot {
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: #c4c4cc;
	}
	.capsule-sep {
		width: 1px;
		height: 16px;
		background: #e2e2e7;
		flex: none;
	}
	.inline-submit {
		height: 34px;
		padding: 0 12px;
		font-size: 14px;
		font-weight: 600;
		color: var(--accent);
		flex: none;
	}
	.inline-submit:active { opacity: 0.7; }

	.tab-bar {
		padding: 0 12px;
		border-bottom: 1px solid #f0f0f3;
	}
	.tab-item {
		position: relative;
		height: 40px;
		font-size: 14.5px;
		font-weight: 500;
		color: #71717a;
	}
	.tab-item.active {
		color: #18181b;
		font-weight: 650;
	}
	.tab-line {
		position: absolute;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		width: 22px;
		height: 2.5px;
		border-radius: 999px;
		background: var(--accent);
	}

	.body {
		padding: 14px 16px 24px;
	}
	.results-body {
		padding: 10px 12px 24px;
	}

	.section {
		margin-bottom: 22px;
	}
	.section-head {
		margin-bottom: 11px;
		min-height: 24px;
	}
	.section-label {
		font-size: 15px;
		font-weight: 700;
		color: #18181b;
	}
	.clear-history {
		width: 34px;
		height: 34px;
		margin: -6px -8px -6px 0;
	}
	.refresh-trends {
		gap: 4px;
		height: 34px;
		padding: 0 4px;
		margin: -6px -4px -6px 0;
		font-size: 13px;
		color: #71717a;
	}
	.tag-flow {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.pill-tag {
		display: inline-flex;
		align-items: center;
		max-width: 100%;
		height: 32px;
		padding: 0 13px;
		border-radius: 999px;
		background: #f4f4f5;
		color: #27272a;
		font-size: 13.5px;
		gap: 5px;
		box-sizing: border-box;
	}
	.pill-tag:active { background: #e8e8ec; }
	.hot-dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: #f97316;
		flex: none;
	}

	.lucky-row {
		width: 100%;
		padding: 14px;
		margin-bottom: 16px;
		border-radius: 16px;
		background: #f7f8fa;
		gap: 12px;
		text-align: left;
		box-sizing: border-box;
	}
	.lucky-left { gap: 12px; }
	.lucky-badge {
		width: 40px;
		height: 40px;
		border-radius: 12px;
		background: var(--tint);
		flex: none;
	}
	.lucky-title { font-size: 15px; font-weight: 650; color: #18181b; }
	.hint { margin-top: 2px; font-size: 12.5px; color: #71717a; }

	.trends-section { margin-bottom: 8px; }
	.trend-list { margin: -2px 0; }
	.trend-item {
		width: 100%;
		min-height: 48px;
		padding: 10px 0;
		gap: 11px;
		text-align: left;
		border-bottom: 1px solid #f4f4f6;
	}
	.trend-item:last-child { border-bottom: none; }
	.rank {
		width: 21px;
		height: 21px;
		border-radius: 6px;
		font-size: 12.5px;
		font-weight: 700;
		color: #71717a;
		background: #f4f4f5;
		flex: none;
		font-variant-numeric: tabular-nums;
	}
	.rank.top {
		color: var(--accent);
		background: var(--tint);
	}
	.trend-title {
		font-size: 14.5px;
		font-weight: 500;
		color: #18181b;
		line-height: 1.38;
	}
	.trend-desc {
		margin-top: 2px;
		font-size: 12px;
		color: #a1a1aa;
	}
	.retry-trends { width: 100%; font-size: 14px; }

	.suggest-list { margin-top: -6px; }
	.suggest-row {
		width: 100%;
		min-height: 48px;
		padding: 10px 0;
		gap: 10px;
		text-align: left;
		font-size: 14.5px;
		color: #18181b;
		border-bottom: 1px solid #f4f4f6;
	}
	.suggest-row:last-child { border-bottom: none; }
	.primary-suggest { font-weight: 600; }
	.suggest-icon {
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background: var(--tint);
		flex: none;
	}
	.suggest-icon.muted-icon { background: #f4f4f5; }

	.result-bar {
		padding: 0 2px;
		margin-bottom: 10px;
		gap: 8px;
	}
	.sort-pills { gap: 8px; flex: none; }
	.sort-pill {
		height: 29px;
		padding: 0 13px;
		border-radius: 999px;
		font-size: 12.5px;
		font-weight: 500;
		color: #52525b;
		background: #ffffff;
	}
	.sort-pill.on {
		background: var(--tint);
		color: var(--accent);
		font-weight: 650;
	}
	.result-hint {
		font-size: 12px;
		color: #a1a1aa;
	}

	.users-wrap {
		background: #ffffff;
		border-radius: 16px;
		padding: 6px 14px;
	}
	.status {
		position: absolute;
		left: 8px;
		top: 8px;
		max-width: calc(100% - 16px);
		padding: 4px 8px;
		border-radius: 14px;
		background: rgba(255, 255, 255, 0.92);
		font-size: 12px;
		font-weight: 550;
		color: #18181b;
		gap: 4px;
	}
	.end { width: 100%; margin-top: 8px; font-size: 13.5px; }
</style>
