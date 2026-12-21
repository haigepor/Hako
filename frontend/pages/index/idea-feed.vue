<template>
	<view class="inspirations">
		<view class="sticky-dock" :class="{ stuck }">
			<view class="between section-head">
				<view class="row section-title">
					<text>一起做点什么</text>
					<view class="glint"><hako-icon name="glints" :size="19" :color="theme.accent" /></view>
				</view>
				<view class="row controls">
					<button class="center touch search" aria-label="搜索灵感" hover-class="none" @click="openSearch">
						<hako-icon name="search" :size="20" />
					</button>
					<button class="center touch shuffle" :class="{ disabled: busy }" hover-class="none" :disabled="busy" @click="shuffle">
						<view class="row shuffle-label">
							<view :class="{ spinning: busy }"><hako-icon name="retry" :size="16" /></view>
							<text>换一批</text>
						</view>
					</button>
				</view>
			</view>
			<view class="row topic-bar">
				<scroll-view class="topics" scroll-x scroll-with-animation :show-scrollbar="false"
					:scroll-into-view="'topic-' + Math.max(0, selectedIndex - 2)">
					<view class="topics-track">
						<button v-for="(name, index) in categories" :id="'topic-' + index" :key="name"
							hover-class="none" class="topic-chip"
							:class="{ on: selectedIndex === index, handbook: name === journal }"
							:aria-selected="selectedIndex === index" @click="select(name)">
							<hako-icon v-if="name === journal" name="book" :size="17" :color="isJournal ? '#18181b' : '#52525b'" />
							<text>{{ name }}</text>
						</button>
						<view class="ink" :style="{ transform: indicator }">
							<hako-icon name="inkStroke" :size="30" :color="theme.accent" />
						</view>
					</view>
				</scroll-view>
				<button v-if="isJournal" class="row mode" hover-class="none" @click="ideas.panel = 'filter'">
					<hako-icon name="filter" :size="16" />
					<text>筛选</text>
					<text v-if="filtered" class="filter-count">{{ filtered }}</text>
				</button>
				<button v-else class="row mode" hover-class="none"
					:aria-label="liveSort === 'latest' ? '当前按最新排序，点击切换综合' : '当前按综合排序，点击切换最新'"
					@click="toggleSort">
					<hako-icon name="swap" :size="17" />
					<text>{{ liveSort === 'latest' ? '最新' : '综合' }}</text>
				</button>
			</view>
		</view>

		<view v-if="isJournal && (ideas.filter.q || filtered)" class="row active-search">
			<text class="fill ellipsis">{{ displayText(resultLabel) }}</text>
			<button hover-class="none" class="row touch" @click="clear">清除条件<hako-icon name="x" :size="14" /></button>
		</view>

		<view v-if="isLive && source === 'archive' && items.length" class="fallback-bar row">
			<text>实时内容暂不可用，当前显示已收录笔记</text>
		</view>

		<view class="results">
			<!-- 接口实时笔记瀑布流（除 hako手记 外的全部分类） -->
			<template v-if="isLive">
				<view v-if="liveColumns[0].length" class="flow-grid">
					<view v-for="(column, side) in liveColumns" :key="side" class="flow-column">
						<view v-for="item in column" :key="item.id" class="live">
							<hako-xhs-card :item="item" :frame="item.frame" />
						</view>
					</view>
				</view>
				<hako-skeleton v-if="loading && !liveColumns[0].length" layout="feed" label="正在加载最新灵感" />
				<view v-else-if="failed && !items.length" class="unavailable no-result">
					<view class="muted">实时笔记暂不可用</view>
					<view class="center retry-actions">
						<button hover-class="none" class="center touch accent" @click="retryLive">
							<hako-icon name="retry" :size="16" :color="theme.accent" />重新加载
						</button>
						<button hover-class="none" class="center touch" @click="select(journal)">
							<hako-icon name="book" :size="16" />看看手记
						</button>
					</view>
				</view>
				<button
					v-else-if="!loading && (failed || !items.length)"
					hover-class="none"
					class="end center touch accent"
					@click="retryLive"
				>
					{{ failed ? '实时内容加载失败，点此重试' : '暂无最新笔记，点此换一批' }}
				</button>
				<button
					v-else-if="liveColumns[0].length"
					hover-class="none"
					class="end center touch muted"
					:disabled="!hasMore || loading"
					@click="more"
				>
					{{ loading ? '正在加载…' : failed ? '加载失败，点此重试' : hasMore ? '加载更多' : '已经到底了' }}
				</button>
			</template>

			<!-- Hako 手记专属自创内容瀑布流 -->
			<template v-else>
				<view v-if="journalColumns[0].length" class="flow-grid">
					<view v-for="(column, side) in journalColumns" :key="side" class="flow-column">
						<view v-for="item in column" :key="item.id" class="flow-card" hover-class="none" @click="ideas.open(item.id)">
							<view class="flow-cover" :style="{ paddingTop: item.frame + '%' }">
								<view class="flow-image"><hako-photo :src="item.cover.src" /></view>
								<view v-if="status(item)" class="row status">
									<hako-icon v-if="item.planned" name="calendar" :size="14" :color="theme.accent" />
									<hako-icon v-else-if="item.mine || item.partner" name="heartOn" :size="14" color="#f4677a" />
									<hako-icon v-else name="checkCircle" :size="14" :color="theme.accent" />
									<text class="ellipsis">{{ status(item) }}</text>
								</view>
							</view>
							<view class="flow-title">{{ displayText(item.title) }}</view>
							<view class="flow-meta">
								<view class="flow-face">
									<hako-icon name="star" :size="14" :color="theme.accent" />
								</view>
								<text class="flow-author">{{ byline(item) }}</text>
								<button
									hover-class="none"
									class="flow-action"
									:aria-label="item.favorite ? '取消收藏' : '收藏灵感'"
									:disabled="ideas.saving[item.id]"
									@click.stop="bookmark(item)"
								>
									<hako-icon :name="item.favorite ? 'bookmarkOn' : 'bookmark'" :size="17" :color="item.favorite ? theme.accent : '#5e6572'" />
								</button>
							</view>
						</view>
					</view>
				</view>
				<hako-skeleton v-if="ideas.busy && !journalColumns[0].length" layout="feed" label="正在加载 Hako 手记" />
				<button v-else-if="ideas.failed" hover-class="none" class="end center touch accent" @click="ideas.retry">
					Hako 手记加载失败，点此重试
				</button>
				<view v-else-if="!ideas.busy && !ideas.items.length" class="no-result">
					<view class="muted">没有找到符合条件的 Hako 手记</view>
					<button hover-class="none" class="center touch accent" @click="clear">看看全部手记</button>
				</view>
				<button
					v-else-if="journalColumns[0].length"
					hover-class="none"
					class="end center touch muted"
					:disabled="ideas.next === null || ideas.busy"
					@click="more"
				>
					{{ ideas.busy ? '正在加载…' : ideas.next !== null ? '加载更多' : '已经到底了' }}
				</button>
			</template>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, watch } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoXhsCard from '@/components/hako-xhs-card/hako-xhs-card.vue'
	import { useDiscovery } from '@/composables/useXhsDiscovery'
	import type { Sort } from '@/api/xhs'
	import { useTheme } from '@/composables/useTheme'
	import { useIdeas } from '@/stores/ideas'
	import { useDinner } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { account } from '@/utils/navigation'
	import { createWaterfall, waterfall } from '@/utils/waterfall'
	import { displayText, openIdeaPage } from '@/utils/xhs'
	import type { Card } from '@/api/ideas'

	defineProps<{ stuck: boolean }>()
	const emit = defineEmits<{ restart: [] }>()

	const { theme } = useTheme()
	const space = useSpace()
	const dinner = useDinner()
	const ideas = useIdeas()
	const journal = 'hako手记'
	const categories = ['推荐', journal, '约会', '宅家', '户外', '周末', '美食', '手工', '游戏', '运动', '旅行', '拍照'] as const

	const activeTab = ref<string>('推荐')
	const liveSort = ref<Sort>('latest')

	const isJournal = computed(() => activeTab.value === journal)
	const isLive = computed(() => !isJournal.value)
	const selectedIndex = computed(() => Math.max(0, categories.indexOf(activeTab.value as (typeof categories)[number])))

	const filters = computed(() =>
		Object.entries(ideas.filter).filter(([key, value]) => !['q', 'seed', 'category'].includes(key) && value !== undefined)
	)
	const filtered = computed(() => isJournal.value ? filters.value.length : 0)
	const stateNames = { favorite: '我的收藏', mine: '我想做', partner: '对方想做', both: '都想做', planned: '已安排', done: '已完成' }
	const resultLabel = computed(() => {
		const { q, state } = ideas.filter
		const label = ['Hako 手记', q, state && stateNames[state]].filter(Boolean).join(' · ')
		return ideas.busy || ideas.failed ? label : label + ' · ' + ideas.total + ' 项'
	})

	// 只有非「hako手记」分类启用接口实时流；「hako手记」完全独立展示自创内容。
	const { items, loading, failed, source, hasMore, refresh, autoRefresh, load } =
		useDiscovery(
			() => (isLive.value ? (activeTab.value === '推荐' ? '' : activeTab.value) : null),
			() => liveSort.value
		)
	const busy = computed(() => isLive.value ? loading.value : ideas.busy)
	// 手记比普通标签宽，指示线到手记中心时经过一半的额外宽度。
	const indicator = computed(() => {
		const index = selectedIndex.value
		const book = categories.indexOf(journal)
		const extra = index < book ? 0 : index === book ? 0.5 : 1
		return `translateX(calc(${index} * var(--step) + ${extra} * var(--book-extra)))`
	})

	function openSearch() {
		const q = ideas.filter.q ? '?q=' + encodeURIComponent(ideas.filter.q) : ''
		openIdeaPage('/subpackages/ideas/search' + q)
	}

	function clear() {
		void ideas.apply({})
	}

	// 空间切换时 store 已同步清空旧列表，只为当前可见的手记重新加载。
	watch(() => ideas.scope, () => {
		if (isJournal.value && !ideas.busy) void ideas.refresh()
	})

	watch(() => ideas.filter, () => {
		if (isJournal.value) emit('restart')
	})

	function select(name: string) {
		if (name === activeTab.value) {
			if (isJournal.value) return shuffle()
			emit('restart')
			void refresh(true, true)
			return
		}
		activeTab.value = name
		emit('restart')
		if (isJournal.value && !ideas.items.length && !ideas.busy) void ideas.refresh()
	}

	function toggleSort() {
		emit('restart')
		liveSort.value = liveSort.value === 'latest' ? 'general' : 'latest'
	}

	function shuffle() {
		if (isLive.value) {
			emit('restart')
			void refresh(true, false)
		} else {
			void ideas.apply({ ...ideas.filter, seed: Date.now() })
		}
	}

	async function more() {
		if (isLive.value) {
			if (loading.value || !hasMore.value) return
			if (failed.value) return void load(false, false)
			await load(false, false)
			return
		}
		if (ideas.busy || ideas.next === null) return
		await ideas.more()
	}

	async function retryLive() {
		if (failed.value) await load(!items.value.length)
		else await refresh(true, false)
	}

	function reload() {
		if (isLive.value) return refresh(true, true)
		return ideas.refresh()
	}

	function syncOnShow() {
		if (isLive.value) autoRefresh()
		else if (!ideas.busy) void ideas.refresh()
	}

	defineExpose({ more, reload, syncOnShow })

	function bookmark(card: Card) {
		if (!space.signedIn || space.demo) return account('login')
		void ideas.save(card)
	}

	function status(card: Card) {
		if (card.planned) return '已安排'
		if (card.mine && card.partner) return '都想做'
		if (card.partner) return dinner.partner + '想做'
		if (card.mine) return '我想做'
		return card.done ? '已完成' : ''
	}

	function byline(card: Card) {
		const min = card.durationMax
		if (!min) return 'Hako 手记'
		const duration = min % 60 === 0 ? min / 60 + '小时' : min + '分钟'
		return 'Hako · ' + duration
	}

	const liveColumns = computed(() => waterfall(items.value))

	const journalColumns = computed(() => {
		const flow = createWaterfall<Card>(card => {
			const { width, height } = card.cover
			return card.kind === 'original' && width === height ? undefined : height / width
		})
		ideas.items.forEach(flow.push)
		return flow.columns
	})
</script>

<style scoped>
	@import '../../styles/waterfall.css';
	.inspirations { padding: 0 12px calc(104px + var(--safe)); color: #18181b; }
	/* 微信 scroll-view 内的 fixed 会跟随内容移出视口。始终保留同一吸顶层，只切换底色。 */
	.sticky-dock {
		position: sticky;
		top: 0;
		z-index: 6;
		box-sizing: border-box;
		margin: 0 -12px 12px;
		padding: 4px 16px 2px;
		will-change: transform;
		background-color: var(--color-background);
		border-bottom: 1px solid transparent;
	}
	.sticky-dock.stuck {
		background: linear-gradient(180deg, var(--tint) 4px, #fff);
		border-bottom-color: #e8eaf0;
	}
	.sticky-dock.stuck::before {
		content: '';
		position: absolute;
		inset: -4px 0 auto;
		height: 4px;
		background: var(--tint);
	}
	.section-head { gap: 4px; min-height: 44px; }
	.section-title {
		gap: 4px;
		font-size: 20px;
		font-weight: 650;
		line-height: 26px;
	}
	.glint { margin-bottom: 4px; }
	.controls { flex: none; gap: 2px; }
	.controls .shuffle, .controls .shuffle.disabled {
		background: transparent;
		border-radius: 999px;
		color: #27272a;
		opacity: 1;
	}
	.shuffle-label {
		height: 32px;
		padding: 0 12px;
		gap: 5px;
		font-size: 13px;
		font-weight: 500;
		border-radius: 20px;
		background: #fff;
		box-shadow: 0 2px 8px #25354c0a, inset 0 0 0 1px #18181b08;
		transition: background-color 180ms ease;
	}
	.shuffle.disabled .shuffle-label { color: #52525b; background-color: var(--tint); }
	.controls .search:active, .mode:active { opacity: .55; }
	.shuffle:active .shuffle-label { background-color: var(--tint); }
	.spinning { animation: rotate-icon 1s linear infinite; }
	@keyframes rotate-icon { to { transform: rotate(360deg); } }

	.topic-bar { margin: 4px 0 0 -10px; }
	.topics { flex: 1; min-width: 0; width: 0; height: 44px; white-space: nowrap; }
	.topics-track {
		--step: max(3.2em, clamp(48px, 13.4vw, 58px));
		--book-extra: calc(2em + 21px);
		font-size: 15px;
		position: relative;
		display: inline-flex;
		height: 44px;
		vertical-align: top;
	}
	.topic-chip {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		width: var(--step);
		height: 44px;
		padding-bottom: 4px;
		box-sizing: border-box;
		font-size: inherit;
		white-space: nowrap;
		font-weight: 400;
		color: #52525b;
		flex: none;
		transition: color 160ms ease;
	}
	.topic-chip.handbook { width: calc(var(--step) + var(--book-extra)); }
	.topic-chip.on { color: #18181b; font-weight: 600; }
	.ink {
		position: absolute;
		bottom: -5px;
		left: calc(var(--step) / 2 - 15px);
		pointer-events: none;
		transition: transform 260ms cubic-bezier(.22,.8,.25,1);
	}
	.topic-bar .mode {
		flex: none;
		height: 44px;
		gap: 4px;
		padding-bottom: 4px;
		font-size: 13px;
		font-weight: 500;
	}
	.mode::before {
		content: '';
		width: 1px;
		height: 16px;
		margin: 0 8px 0 6px;
		background: #d9dce2;
	}
	.filter-count { color: var(--accent); font-weight: 600; }
	.active-search { color: #626673; font-size: 13px; margin: -2px 0 8px; }
	.active-search .touch { gap: 4px; }
	.fallback-bar {
		margin: 0 0 10px;
		padding: 7px 12px;
		border-radius: 12px;
		background: #f4f4f5;
		font-size: 12px;
		color: #71717a;
	}
	.live { margin-bottom: 10px; }
	.status { position: absolute; top: 8px; left: 8px; max-width: calc(100% - 32px); gap: 3px; border-radius: 15px; background: #fffffff2; padding: 4px 8px; font-size: 12px; font-weight: 500; }
	.end { width: 100%; font-size: 13px; }
	.no-result { text-align: center; padding: 32px 0; }
	.retry-actions { gap: 24px; margin-top: 4px; }
	.retry-actions .touch { gap: 5px; font-size: 14px; }
	.results { min-height: 85vh; }
	@media (max-width: 355px) {
		.inspirations .flow-face { display: none; }
		.shuffle-label { padding: 0 9px; }
	}
</style>
