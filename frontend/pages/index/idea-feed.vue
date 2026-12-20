<template>
	<view class="inspirations">
		<view class="between">
			<text class="section-title">一起做点什么</text>
			<view class="row controls">
				<button class="center touch" aria-label="搜索灵感" hover-class="pressed" @click="ideas.panel = 'search'">
					<hako-icon name="search" :size="19" />
				</button>
				<button class="center touch switch" hover-class="pressed" @click="shuffle">
					<hako-icon name="retry" :size="17" />换一批
				</button>
				<button class="center touch" :class="{ accent: filtered }" hover-class="pressed" @click="ideas.panel = 'filter'">
					<hako-icon name="filter" :size="18" :color="filtered ? theme.accent : '#18181b'" />筛选{{ filtered ? '·' + filtered : '' }}
				</button>
			</view>
		</view>
		<scroll-view class="topics" scroll-x :show-scrollbar="false" :scroll-into-view="'topic-' + selectedIndex">
			<button v-for="(name, index) in categories" :id="'topic-' + index" :key="name" class="topic" :class="{ handbook: name === journal }"
				:aria-selected="selectedIndex === index" @click="select(name)">
				<text class="topic-label" :class="{ on: selectedIndex === index }">{{ name }}</text>
			</button>
		</scroll-view>
		<view v-if="ideas.filter.q || filtered" class="row active-search">
			<text class="fill ellipsis">{{ displayText(resultLabel) }}</text>
			<button class="row touch" @click="clear">清除条件<hako-icon name="x" :size="14" /></button>
		</view>
		<button v-if="ideas.filter.kind === 'note' && ideas.filter.q" class="external touch row accent"
			hover-class="pressed" @click="copyKeyword">
			复制搜索词<hako-icon name="next" :size="14" :color="theme.accent" />
		</button>
		<view v-if="mixed && source === 'archive' && items.length" class="muted touch row">实时内容暂不可用，正在显示已收录笔记</view>
		<view v-if="cards.length" class="flow-grid">
			<view v-for="(column, side) in columns" :key="side" class="flow-column">
				<view v-for="item in column" :key="item.id">
				<view v-if="'author' in item" class="live"><hako-xhs-card :item="item" /></view>
				<view v-else class="flow-card" hover-class="pressed" @click="ideas.open(item.id)">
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
						<button class="flow-action" :aria-label="item.favorite ? '取消收藏' : '收藏灵感'"
							:disabled="ideas.saving[item.id]" @click.stop="bookmark(item)">
							<hako-icon :name="item.favorite ? 'bookmarkOn' : 'bookmark'" :size="17" :color="item.favorite ? theme.accent : '#5e6572'" />
						</button>
					</view>
				</view>
				</view>
			</view>
		</view>
		<view v-if="(ideas.busy || loading) && !cards.length" class="flow-grid">
			<view class="fill waiting" /><view class="fill waiting short" />
		</view>
		<button v-else-if="mixed && !loading && !items.length" class="end center touch accent" @click="retry">
			{{ failed ? '实时内容加载失败，点此重试' : cards.length ? '看看更多情侣灵感，点此重试' : '暂无实时内容，点此重试' }}
		</button>
		<button v-if="ideas.failed && (!mixed || ideas.items.length)" class="end center touch accent" @click="ideas.retry">Hako 灵感加载失败，点此重试</button>
		<view v-else-if="!mixed && !ideas.busy && !ideas.items.length" class="no-result">
			<view class="muted">没有找到合适的灵感</view>
			<button class="center touch accent" @click="ideas.apply({})">看看全部推荐</button>
		</view>
		<button v-else-if="ideas.items.length && !loading" class="end center touch muted" :disabled="ideas.next === null || ideas.busy" @click="ideas.more">
			{{ ideas.busy ? '正在加载…' : ideas.next === null ? '已经到底了' : '加载更多' }}
		</button>
	</view>
</template>

<script setup lang="ts">
	import { displayText } from '@/utils/xhs'
	import { computed } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoXhsCard from '@/components/hako-xhs-card/hako-xhs-card.vue'
	import { useDiscovery } from '@/composables/useXhsDiscovery'
	import type { LiveCard } from '@/api/xhs'
	import { useTheme } from '@/composables/useTheme'
	import { useIdeas } from '@/stores/ideas'
	import { useDinner } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { account } from '@/utils/navigation'
	import { waterfall } from '@/utils/waterfall'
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
	const { items, loading, failed, source, refresh } = useDiscovery(() => mixed.value ? ideas.filter.category || '' : null)
	function shuffle() {
		void ideas.apply({ ...ideas.filter, seed: Date.now() })
		if (mixed.value) void refresh(true)
	}
	function retry() {
		if (ideas.failed) void ideas.retry()
		void refresh()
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
		if (!min) return ideas.filter.kind ? card.category : 'Hako 原创'
		const duration = min % 60 === 0 ? min / 60 + '小时' : min + '分钟'
		return (ideas.filter.kind ? card.category : 'Hako') + ' · ' + duration
	}

	const cards = computed(() => {
		const seen = new Set(ideas.items.map(item => item.id.replace(/^xhs-/, '')))
		const live = items.value.filter(item => !seen.has(item.id))
		const result: (Card | LiveCard)[] = []
		for (let i = 0; i < Math.max(live.length, ideas.items.length); i++) {
			if (ideas.items[i]) result.push(ideas.items[i])
			if (live[i]) result.push(live[i])
		}
		return result
	})
	const columns = computed(() => waterfall(cards.value, card => {
		if ('author' in card) return 1.25
		const { width, height } = card.cover
		return card.kind === 'original' && width === height ? undefined : height / width
	}))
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
	.waiting { height: 190px; background: #ffffffac; border-radius: 14px; }
	.short { height: 150px; }
	@media (max-width: 355px) {
		.inspirations .flow-face { display: none; }
		.section-title { font-size: 17px; }
		.controls .touch { font-size: 12px; gap: 2px; }
		.controls .switch { margin-right: 8px; }
	}
</style>
