<template>
	<view class="inspirations">
		<view class="between">
			<text class="section-title">一起做点什么</text>
			<view class="row controls">
				<button class="center touch" aria-label="搜索灵感" hover-class="none" @click="ideas.panel = 'search'">
					<hako-icon name="search" :size="19" />
				</button>
				<button class="center touch switch" hover-class="none" @click="shuffle">
					<hako-icon name="retry" :size="17" />换一批
				</button>
				<button class="center touch" :class="{ accent: filtered }" hover-class="none" @click="ideas.panel = 'filter'">
					<hako-icon name="filter" :size="18" :color="filtered ? theme.accent : '#18181b'" />筛选{{ filtered ? '·' + filtered : '' }}
				</button>
			</view>
		</view>
		<scroll-view class="topics" scroll-x :show-scrollbar="false" :scroll-into-view="'topic-' + Math.max(0, selectedIndex - 2)">
			<button hover-class="none" v-for="(name, index) in categories" :id="'topic-' + index" :key="name" class="topic" :class="{ handbook: name === journal }"
				:aria-selected="selectedIndex === index" @click="select(name)">
				<text class="topic-label" :class="{ on: selectedIndex === index }">{{ name }}</text>
			</button>
		</scroll-view>
		<view v-if="ideas.filter.q || filtered" class="row active-search">
			<text class="fill ellipsis">{{ displayText(resultLabel) }}</text>
			<button hover-class="none" class="row touch" @click="clear">清除条件<hako-icon name="x" :size="14" /></button>
		</view>
		<button v-if="ideas.filter.kind === 'note' && ideas.filter.q" class="external touch row accent"
			hover-class="none" @click="copyKeyword">
			复制搜索词<hako-icon name="next" :size="14" :color="theme.accent" />
		</button>
		<view v-if="mixed && source === 'archive' && items.length" class="muted touch row">实时内容暂不可用，正在显示已收录笔记</view>
		<view class="results">
			<view v-if="hasCards" class="flow-grid">
				<view v-for="(column, side) in columns" :key="side" class="flow-column">
					<view v-for="item in column" :key="item.id">
					<view v-if="'author' in item" class="live"><hako-xhs-card :item="item" /></view>
					<view v-else class="flow-card" hover-class="none" @click="ideas.open(item.id)">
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
								<hako-icon :name="item.kind === 'note' ? 'book' : 'star'" :size="14" :color="item.kind === 'note' ? '#e84c69' : theme.accent" />
							</view>
							<text class="flow-author">{{ byline(item) }}</text>
							<button hover-class="none" class="flow-action" :aria-label="item.favorite ? '取消收藏' : '收藏灵感'"
								:disabled="ideas.saving[item.id]" @click.stop="bookmark(item)">
								<hako-icon :name="item.favorite ? 'bookmarkOn' : 'bookmark'" :size="17" :color="item.favorite ? theme.accent : '#5e6572'" />
							</button>
						</view>
					</view>
					</view>
				</view>
			</view>
			<hako-skeleton v-if="(ideas.busy || loading) && !hasCards" layout="feed" label="正在加载灵感" />
			<button hover-class="none" v-else-if="mixed && !loading && (failed || !items.length)" class="end center touch accent" @click="retry">
				{{ failed ? '实时内容加载失败，点此重试' : '看看更多情侣灵感' }}
			</button>
			<button hover-class="none" v-if="ideas.failed" class="end center touch accent" @click="ideas.retry">Hako 灵感加载失败，点此重试</button>
			<view v-else-if="!mixed && !ideas.busy && !ideas.items.length" class="no-result">
				<view class="muted">没有找到合适的灵感</view>
				<button hover-class="none" class="center touch accent" @click="ideas.apply({})">看看全部推荐</button>
			</view>
			<button hover-class="none" v-else-if="hasCards && !(failed && items.length)" class="end center touch muted" :disabled="!canLoad || ideas.busy || loading" @click="more">
				{{ ideas.busy || loading ? '正在加载…' : canLoad ? '加载更多' : '已经到底了' }}
			</button>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { displayText } from '@/utils/xhs'
	import { computed } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoXhsCard from '@/components/hako-xhs-card/hako-xhs-card.vue'
	import { useDiscovery } from '@/composables/useXhsDiscovery'
	import type { LiveCard } from '@/api/xhs'
	import { useTheme } from '@/composables/useTheme'
	import { useIdeas } from '@/stores/ideas'
	import { useDinner } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { account } from '@/utils/navigation'
	import { createWaterfall } from '@/utils/waterfall'
	import type { Card } from '@/api/ideas'

	const { theme } = useTheme()
	const space = useSpace()
	const dinner = useDinner()
	const ideas = useIdeas()
	const journal = 'hako手记'
	const categories = ['推荐', journal, '约会','宅家','户外','周末','美食','手工','游戏','运动','旅行','拍照']
	const filters = computed(() => Object.entries(ideas.filter)
		.filter(([key, value]) => !['q','seed','category'].includes(key) && value !== undefined))
	const journalOnly = computed(() => !ideas.filter.category && !ideas.filter.q &&
		ideas.filter.kind === 'original' && filters.value.length === 1)
	const selectedIndex = computed(() => categories.indexOf(journalOnly.value ? journal : ideas.filter.category || '推荐'))
	const filtered = computed(() => journalOnly.value ? 0 : filters.value.length)
	const stateNames = { favorite: '我的收藏', mine: '我想做', partner: '对方想做', both: '都想做', planned: '已安排', done: '已完成' }
	const resultLabel = computed(() => {
		const { kind, q, state } = ideas.filter
		const source = kind === 'note' ? '已收录笔记' : kind && 'Hako 原创'
		const label = [source, q, state && stateNames[state]].filter(Boolean).join(' · ') || '筛选结果'
		return ideas.busy || ideas.failed ? label : label + ' · ' + ideas.total + ' 项'
	})

	function copyKeyword() {
		const data = ideas.filter.q
		if (data) uni.setClipboardData({
			data,
			fail: () => uni.showToast({ title: '复制失败，请手动输入关键词', icon: 'none' })
		})
	}

	function clear() { void ideas.apply({ category: ideas.filter.category }) }
	function select(name: string) {
		if (name === categories[selectedIndex.value]) return
		if (name === journal) return void ideas.apply({ kind: 'original' })
		const base = journalOnly.value ? {} : ideas.filter
		void ideas.apply({ ...base, category: name === '推荐' ? undefined : name })
	}
	const mixed = computed(() => !journalOnly.value && !ideas.filter.q && !filtered.value)
	const { items, slots, loading, failed, source, hasMore, refresh, load } =
		useDiscovery(() => mixed.value ? ideas.filter.category || '' : null)
	const canLoad = computed(() => mixed.value && items.value.length ? hasMore.value : ideas.next !== null)
	async function more() {
		if (loading.value || ideas.busy || !canLoad.value) return
		if (!mixed.value || !items.value.length) return ideas.more()
		if (failed.value) return
		// 每批最多 20 条实时内容，最多再用 9 条原创。加载前补足下一批，避免翻页时跳位。
		if (ideas.items.length - slots.value.length < 9) await ideas.more()
		if (mixed.value && items.value.length && hasMore.value) await load()
	}
	function reload() { return Promise.all([ideas.refresh(), mixed.value ? refresh(false, true) : undefined]) }
	defineExpose({ more, reload })
	function shuffle() {
		void ideas.apply({ ...ideas.filter, seed: Date.now() })
		if (mixed.value) void refresh(true)
	}
	async function retry() {
		if (failed.value) await load()
		else await refresh(true)
		if (slots.value.length > ideas.items.length) await ideas.more()
	}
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
		if (card.kind === 'note') return 'haok · ' + (ideas.filter.kind ? card.category + '笔记' : '原笔记')
		const min = card.durationMax
		if (!min) return 'Hako 原创'
		const duration = min % 60 === 0 ? min / 60 + '小时' : min + '分钟'
		return 'Hako · ' + duration
	}

	const columns = computed(() => {
		const flow = createWaterfall<Card | LiveCard>(card => {
			if ('author' in card) return 1.25
			const { width, height } = card.cover
			return card.kind === 'original' && width === height ? undefined : height / width
		})
		if (!mixed.value || !items.value.length) {
			if (!loading.value || !mixed.value) ideas.items.forEach(flow.push)
			return flow.columns
		}
		if (ideas.busy && !ideas.items.length) return flow.columns

		const originals = ideas.items.filter(card => card.kind === 'original')
		const counts = [0, 0]
		let next = 0
		items.value.forEach((item, index) => {
			const original = originals[next]
			if (index !== slots.value[next] || !original) {
				flow.push(item)
				return
			}
			// 若随机卡位落在原创较多的一列，让当前实时卡先补短列，再放原创。
			const side = flow.shorter()
			const defer = counts[side] > counts[1 - side]
			if (defer) flow.push(item)
			counts[flow.push(original)]++
			if (!defer) flow.push(item)
			next++
		})
		return flow.columns
	})
	const hasCards = computed(() => columns.value[0].length > 0)
</script>

<style scoped>
	@import '../../styles/waterfall.css';
	.inspirations { margin-top: 10px; color: #18181b; }
	.live { margin-bottom: 12px; }
	.section-title { font-size: 20px; font-weight: 700; }
	.controls .touch { font-size: 13px; gap: 4px; }
	.controls .switch { margin-right: 14px; }
	.topics { width: 100%; white-space: nowrap; margin-bottom: 8px; }
	.topics .topic { width: calc((100% - 96px) / 4); min-width: 52px; height: 44px; display: inline-flex; align-items: center; justify-content: center; font-size: 15px; color: #52525b; }
	.topics .handbook { width: 96px; }
	.topic-label { display: block; width: 92%; line-height: 30px; text-align: center; border-radius: 20px; }
	.topic-label.on { color: var(--accent); background: var(--tint); font-weight: 650; }
	.active-search { color: #626673; font-size: 13px; margin-top: -8px; }
	.active-search .touch { gap: 4px; }
	.external.touch { margin: -8px 0 4px; gap: 2px; font-size: 13px; }
	.status { position: absolute; top: 8px; left: 8px; max-width: calc(100% - 32px); gap: 3px; border-radius: 15px; background: #fffffff2; padding: 4px 8px; font-size: 12px; font-weight: 500; }
	.end { width: 100%; font-size: 13px; }
	.no-result { text-align: center; padding: 28px 0; }
	.results { min-height: 85vh; }
	@media (max-width: 355px) {
		.inspirations .flow-face { display: none; }
		.section-title { font-size: 17px; }
		.controls .touch { font-size: 12px; gap: 2px; }
		.controls .switch { margin-right: 8px; }
	}
</style>
