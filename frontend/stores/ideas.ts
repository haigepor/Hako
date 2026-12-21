import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { favorite, feed, type Card, type Filter } from '@/api/ideas'
import { showError } from '@/api/validation'
import { ideaPath, openIdeaPage } from '@/utils/xhs'
import { useAuthStore } from './auth'
import { useSpace } from './space'

const pageSize = 16
export type JournalFilter = Omit<Filter, 'kind' | 'offset' | 'limit'>

export const useIdeas = defineStore('ideas', () => {
	const auth = useAuthStore()
	const space = useSpace()
	const scope = computed(() => [auth.user?.userId, space.pair?.id, space.demo].join(':'))
	const filter = ref<JournalFilter>({})
	const recent = ref<string[]>([])
	const lastDraw = ref('')
	const panel = ref<'filter' | ''>('')
	const items = ref<Card[]>([])
	const total = ref(0)
	const next = ref<number | null>(0)
	const busy = ref(false)
	const failed = ref(false)
	const saving = ref<Record<string, boolean>>({})
	let revision = 0
	let returnPage = 0
	let retryOffset = 0

	function clear() {
		revision++
		items.value = []
		total.value = 0
		next.value = 0
		returnPage = 0
		busy.value = false
		failed.value = false
	}

	watch(scope, () => {
		clear()
		panel.value = ''
		filter.value = {}
		recent.value = []
		lastDraw.value = ''
		saving.value = {}
	}, { flush: 'sync' })

	async function load(offset: number) {
		const current = ++revision
		busy.value = true
		failed.value = false
		try {
			const page = await feed({ ...filter.value, kind: 'original', offset, limit: pageSize })
			if (current !== revision) return
			const rows = items.value
			// 详情返回只刷新打开卡片所在页，收藏或意愿变化时不重建之前的两列。
			const samePage = offset < rows.length && page.total === total.value &&
				page.items.every((item, i) => item.id === rows[offset + i]?.id)
			if (samePage) {
				rows.splice(offset, page.items.length, ...page.items)
			} else {
				const previous = rows.slice(0, offset)
				const seen = new Set(previous.map(item => item.id))
				items.value = previous.concat(page.items.filter(item => !seen.has(item.id)))
				next.value = page.next
			}
			total.value = page.total
		} catch {
			if (current !== revision) return
			retryOffset = offset
			failed.value = true
		} finally {
			if (current === revision) busy.value = false
		}
	}

	function apply(value: JournalFilter) {
		clear()
		filter.value = value
		panel.value = ''
		return load(0)
	}

	function refresh() {
		if (busy.value && !items.value.length) return
		return load(returnPage)
	}

	function more() {
		if (busy.value || failed.value || next.value === null) return
		return load(next.value)
	}

	function open(id: string) {
		const index = items.value.findIndex(item => item.id === id)
		returnPage = index < 0 ? 0 : Math.floor(index / pageSize) * pageSize
		openIdeaPage(ideaPath(id))
	}

	async function save(card: Card) {
		if (saving.value[card.id]) return
		const owner = scope.value
		saving.value[card.id] = true
		try {
			const result = await favorite(card.id, !card.favorite)
			if (owner !== scope.value) return
			const row = items.value.find(item => item.id === card.id)
			if (row) row.favorite = result.favorite
			if (!result.favorite && filter.value.state === 'favorite' && row) {
				const page = Math.floor(items.value.indexOf(row) / pageSize)
				returnPage = page * pageSize
				await load(returnPage)
			}
			uni.showToast({ title: result.favorite ? '已收藏' : '已取消收藏', icon: 'none' })
		} catch (error) {
			if (owner === scope.value) showError(error)
		} finally {
			if (owner === scope.value) delete saving.value[card.id]
		}
	}

	return {
		scope, filter, panel, recent, lastDraw, items, total, next, busy, failed, saving,
		apply, refresh, more, open, save, retry: () => load(retryOffset)
	}
})
