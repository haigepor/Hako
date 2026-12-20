import { readVersion } from '@/api/read-cache'
import { ref, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import { search, suggest, trending, type LiveCard, type Sort, type Source } from '@/api/xhs'

export const useTrends = defineStore('xhs-trends', () => {
	const data = ref<Awaited<ReturnType<typeof trending>>>()
	const busy = ref(false)
	const failed = ref(false)
	let pending: Promise<void> | undefined
	function load() {
		if (pending) return pending
		if (data.value?.source === 'live') return Promise.resolve()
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

// 分类沿用原创灵感的标签；全站热搜只出现在搜索面板，不作为情侣首页的推荐词。
const topics: Record<string, string[]> = {
	推荐: ['情侣约会一起做的100件事', '情侣周末约会灵感', '情侣低成本约会', '情侣日常一起做的事'],
	约会: ['情侣约会去哪里', '情侣约会新玩法', '情侣纪念日约会'],
	宅家: ['情侣宅家约会', '两个人在家做什么', '情侣宅家仪式感'],
	户外: ['情侣户外约会', '情侣公园野餐', '情侣徒步露营'],
	周末: ['情侣周末去哪玩', '情侣周末一日游', '周末两个人约会'],
	美食: ['情侣一起做饭', '情侣二人食晚餐', '情侣约会餐厅'],
	手工: ['情侣手工DIY约会', '情侣一起做手工', '情侣手作纪念品'],
	游戏: ['情侣双人游戏', '情侣默契小游戏', '情侣双人桌游'],
	运动: ['情侣一起运动', '适合情侣的双人运动', '情侣骑行约会'],
	旅行: ['情侣旅行攻略', '情侣两天一夜旅行', '情侣短途旅行'],
	拍照: ['情侣合照姿势', '情侣拍照创意', '情侣自拍教程']
}

const pairTitle = /情侣|约会|恋人|双人|二人|两人|两个人|对象|男友|女友|男朋友|女朋友|另一半|夫妻|爱情|纪念日|情人节|七夕|一起做/

export function useDiscovery(category: () => string | null) {
	const items = shallowRef<LiveCard[]>([])
	const slots = shallowRef<number[]>([])
	const loading = ref(false)
	const failed = ref(false)
	const source = ref<Source>()
	const hasMore = ref(false)
	const pages = new Map<string, { rows: LiveCard[]; slots: number[]; source: Source; more: boolean; batch: number; rotation: number; until: number; epoch: number }>()
	let rotation = 0
	let batch = 0
	let version = 0

	async function load(replace = false) {
		const topic = category()
		if (topic === null || loading.value) return
		const words = topics[topic || '推荐'] || ['情侣' + topic]
		const index = (rotation + batch) % words.length
		const current = version
		const epoch = readVersion()
		loading.value = true
		failed.value = false
		try {
			const result = await search(words[index], index % 2 ? 'latest' : 'general')
			if (current !== version) return
			if (batch && result.source === 'archive') {
				failed.value = true
				return
			}
			const previous = replace ? [] : items.value
			const seen = new Set(previous.map(item => item.id))
			const fresh = unique(result.items).filter(item => !seen.has(item.id) &&
				(pairTitle.test(item.title) || item.tags.some(tag => pairTitle.test(tag))))
			// 按累计的 7:3 比例，在新一批里分段随机选插入点。收藏、翻页不重抽旧卡位。
			const start = previous.length
			const positions = replace ? [] : [...slots.value]
			const count = Math.round((start + fresh.length) * 3 / 7) - positions.length
			for (let i = 0; i < count; i++) {
				const left = Math.floor(i * fresh.length / count)
				const right = Math.floor((i + 1) * fresh.length / count)
				positions.push(start + left + Math.floor(Math.random() * (right - left)))
			}
			slots.value = positions
			items.value = previous.concat(fresh)
			source.value = result.source
			batch++
			hasMore.value = batch < words.length && result.source === 'live'
			pages.set(topic, { rows: items.value, slots: positions, source: result.source, more: hasMore.value,
				batch, rotation, until: Date.now() + 120000, epoch })
		} catch {
			if (current === version) failed.value = true
		} finally {
			if (current === version) loading.value = false
		}
	}
	function refresh(shuffle = false, keep = false) {
		version++
		rotation = shuffle ? rotation + 1 : 0
		batch = 0
		if (keep) {
			loading.value = false
			return load(true)
		}
		items.value = []
		slots.value = []
		loading.value = failed.value = hasMore.value = false
		source.value = undefined
		return load()
	}
	watch(category, topic => {
		const saved = topic === null ? undefined : pages.get(topic)
		if (!saved || saved.until <= Date.now() || saved.epoch !== readVersion()) return void refresh()
		version++
		items.value = saved.rows
		slots.value = saved.slots
		batch = saved.batch
		rotation = saved.rotation
		source.value = saved.source
		hasMore.value = saved.more
		loading.value = failed.value = false
	}, { immediate: true })
	return { items, slots, loading, failed, source, hasMore, refresh, load }
}

export function useSuggestions(input: () => string) {
	const suggestions = ref<string[]>([])
	watch(input, (q, _, cleanup) => {
		suggestions.value = []
		if (!q) return
		let active = true
		const timer = setTimeout(async () => {
			try {
				const result = await suggest(q)
				if (active) suggestions.value = [...new Set(result.items.map(item => item.text).filter(Boolean))]
			} catch {
				// 联想不可用时仍可直接提交输入。
				if (active) suggestions.value = []
			}
		}, 300)
		cleanup(() => { active = false; clearTimeout(timer) })
	})
	return suggestions
}
