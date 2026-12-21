import { readVersion } from '@/api/read-cache'
import { ref, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import { search, suggest, trending, type LiveCard, type Sort, type Source } from '@/api/xhs'

export const useTrends = defineStore('xhs-trends', () => {
	const data = ref<Awaited<ReturnType<typeof trending>>>()
	const busy = ref(false)
	const failed = ref(false)
	let pending: Promise<void> | undefined
	function load(force = false) {
		if (pending) return pending
		if (!force && data.value?.source === 'live') return Promise.resolve()
		busy.value = true
		failed.value = false
		pending = trending().then(result => { data.value = result })
			.catch(() => { failed.value = true })
			.finally(() => { busy.value = false; pending = undefined })
		return pending
	}
	return { data, busy, failed, load }
})

export function useXhsSearch() {
	const items = shallowRef<LiveCard[]>([])
	const busy = ref(false)
	const failed = ref(false)
	const source = ref<Source>()
	const keyword = ref('')
	const sort = ref<Sort>('general')
	let version = 0
	function reset() {
		version++
		items.value = []
		source.value = undefined
		keyword.value = ''
		busy.value = failed.value = false
	}
	async function run(q: string, order: Sort = sort.value) {
		reset()
		const current = version
		keyword.value = q
		sort.value = order
		busy.value = true
		try {
			const result = await search(q, order)
			if (version !== current) return
			source.value = result.source
			items.value = unique(result.items)
		} catch {
			if (current === version) failed.value = true
		} finally {
			if (current === version) busy.value = false
		}
	}
	return { items, busy, failed, source, keyword, sort, run, reset }
}

export function unique<T extends { id: string }>(items: T[]) {
	return [...new Map(items.map(item => [item.id, item])).values()]
}

// 分类沿用情侣生活灵感主题；非「hako手记」分类全部通过实时接口拉取并优先呈现最新笔记。
const topics: Record<string, string[]> = {
	推荐: ['情侣周末约会灵感', '情侣约会一起做的100件事', '情侣低成本约会', '情侣日常一起做的事'],
	约会: ['情侣约会去哪里', '情侣约会新玩法', '情侣纪念日约会', '周末情侣约会攻略'],
	宅家: ['情侣宅家约会', '两个人在家做什么', '情侣宅家仪式感', '下雨天情侣在家'],
	户外: ['情侣户外约会', '情侣公园野餐', '情侣徒步露营', '情侣城市漫步'],
	周末: ['情侣周末去哪玩', '情侣周末一日游', '周末两个人约会', '周末情侣好去处'],
	美食: ['情侣一起做饭', '情侣二人食晚餐', '情侣约会餐厅', '情侣下厨食谱'],
	手工: ['情侣手工DIY约会', '情侣一起做手工', '情侣手作纪念品', '情侣陶艺手工'],
	游戏: ['情侣双人游戏', '情侣默契小游戏', '情侣双人桌游', '情侣Switch双人'],
	运动: ['情侣一起运动', '适合情侣的双人运动', '情侣骑行约会', '情侣羽毛球夜跑'],
	旅行: ['情侣旅行攻略', '情侣两天一夜旅行', '情侣短途旅行', '情侣周边游推荐'],
	拍照: ['情侣合照姿势', '情侣拍照创意', '情侣自拍教程', '情侣氛围感拍照']
}

const pairTitle = /情侣|约会|恋人|双人|二人|两人|两个人|对象|男友|女友|男朋友|女朋友|另一半|夫妻|爱情|纪念日|情人节|七夕|一起做|一起/
const FRESH_TTL_MS = 45_000

type CachedPage = {
	rows: LiveCard[]
	source: Source
	more: boolean
	batch: number
	rotation: number
	updatedAt: number
	epoch: number
}

export function useDiscovery(category: () => string | null, sortMode: () => Sort = () => 'latest') {
	const items = shallowRef<LiveCard[]>([])
	const loading = ref(false)
	const refreshing = ref(false)
	const failed = ref(false)
	const source = ref<Source>()
	const hasMore = ref(false)
	const updatedAt = ref(0)
	const pages = new Map<string, CachedPage>()
	let rotation = 0
	let batch = 0
	let version = 0

	function cacheKey(topic: string, order: Sort) {
		return topic + '::' + order
	}

	function pickFresh(raw: LiveCard[], seen: Set<string>) {
		const deduped = unique(raw).filter(item => !seen.has(item.id))
		const matched = deduped.filter(item => pairTitle.test(item.title) || item.tags.some(tag => pairTitle.test(tag)))
		// 查询词本身已带情侣语义：优先保留强相关笔记，若最新排序下匹配条数偏少则平滑补足当批结果，避免空栏。
		if (matched.length >= 8 || matched.length === deduped.length) return matched
		const pickedIds = new Set(matched.map(item => item.id))
		return matched.concat(deduped.filter(item => !pickedIds.has(item.id)))
	}

	async function load(replace = false, silent = false) {
		const topic = category()
		if (topic === null) return
		if (loading.value && !replace) return
		const order = sortMode()
		const key = cacheKey(topic, order)
		const words = topics[topic || '推荐'] || ['情侣' + topic]
		const index = (rotation + batch) % words.length
		const current = version
		const epoch = readVersion()
		if (silent) refreshing.value = true
		else loading.value = true
		failed.value = false
		try {
			const result = await search(words[index], order)
			if (current !== version) return
			if (batch && result.source === 'archive') {
				failed.value = true
				return
			}
			const previous = replace ? [] : items.value
			const seen = new Set(previous.map(item => item.id))
			const fresh = pickFresh(result.items, seen)
			// 静默自动刷新时若接口恰好返回空集，保留当前已有卡片，不闪白。
			if (replace && silent && !fresh.length && items.value.length) {
				updatedAt.value = Date.now()
				return
			}
			items.value = previous.concat(fresh)
			source.value = result.source
			batch++
			hasMore.value = batch < words.length && result.source === 'live'
			const now = Date.now()
			updatedAt.value = now
			pages.set(key, {
				rows: items.value,
				source: result.source,
				more: hasMore.value,
				batch,
				rotation,
				updatedAt: now,
				epoch
			})
		} catch {
			if (current === version && !silent) failed.value = true
		} finally {
			if (current === version) {
				loading.value = false
				refreshing.value = false
			}
		}
	}

	function refresh(shuffle = false, keep = false) {
		version++
		rotation = shuffle ? rotation + 1 : 0
		batch = 0
		if (keep && items.value.length) {
			loading.value = false
			return load(true, true)
		}
		items.value = []
		loading.value = refreshing.value = failed.value = hasMore.value = false
		source.value = undefined
		return load(true, false)
	}

	function autoRefresh() {
		const topic = category()
		if (topic === null || loading.value || refreshing.value) return
		const saved = pages.get(cacheKey(topic, sortMode()))
		if (!saved || !saved.rows.length) return void refresh(false, false)
		if (Date.now() - saved.updatedAt >= FRESH_TTL_MS || saved.epoch !== readVersion()) {
			return void refresh(false, true)
		}
	}

	watch([category, sortMode], ([topic, order]) => {
		if (topic === null) {
			version++
			loading.value = refreshing.value = failed.value = false
			return
		}
		const saved = pages.get(cacheKey(topic, order))
		if (!saved || !saved.rows.length) return void refresh(false, false)
		version++
		items.value = saved.rows
		source.value = saved.source
		hasMore.value = saved.more
		batch = saved.batch
		rotation = saved.rotation
		updatedAt.value = saved.updatedAt
		loading.value = refreshing.value = failed.value = false
		// 缓存超过 45 秒自动在后台静默拉取最新笔记（SWR），无闪白等待。
		if (Date.now() - saved.updatedAt >= FRESH_TTL_MS || saved.epoch !== readVersion()) {
			void refresh(false, true)
		}
	}, { immediate: true })

	return { items, loading, refreshing, failed, source, hasMore, updatedAt, refresh, autoRefresh, load }
}

export function useSuggestions(query: () => string, enabled: () => boolean) {
	const items = ref<string[]>([])
	let timer: ReturnType<typeof setTimeout> | undefined
	let version = 0
	watch([query, enabled], ([text, on], _, cleanup) => {
		clearTimeout(timer)
		const q = text.trim()
		version++
		if (!on || !q) {
			items.value = []
			return
		}
		const current = version
		timer = setTimeout(() => {
			void suggest(q).then(result => {
				if (current === version) items.value = [...new Set(result.items.map(i => i.text).filter(Boolean))].slice(0, 8)
			}).catch(() => { if (current === version) items.value = [] })
		}, 260)
		cleanup(() => clearTimeout(timer))
	})
	return items
}
