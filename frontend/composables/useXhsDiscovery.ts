import { computed, ref, shallowRef, watch } from 'vue'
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
	const state = useXhsSearch()
	let rotation = 0
	function refresh(shuffle = false) {
		const topic = category()
		if (topic === null) return state.reset()
		const words = topics[topic || '推荐'] || ['情侣' + topic]
		if (shuffle) rotation++
		const term = words[rotation % words.length]
		return state.run(term, rotation % 2 ? 'latest' : 'general')
	}
	watch(category, () => {
		rotation = 0
		void refresh()
	}, { immediate: true })
	const items = computed(() => state.items.value.filter(item =>
		pairTitle.test(item.title) || item.tags.some(tag => pairTitle.test(tag))))
	return { items, loading: state.busy, failed: state.failed, source: state.source, refresh }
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
