import { ref, shallowRef } from 'vue'
import { ApiError } from '@/api/request'
import { unique } from '@/composables/useXhsDiscovery'
import type { Source } from '@/api/xhs'

type Page<T> = { items: T[]; source: Source; cursor: string | null; hasMore: boolean }

export function useXhsPage<T extends { id: string }>(fetchPage: (cursor: string | null) => Promise<Page<T>>,
	initial?: Page<T>) {
	const items = shallowRef(initial?.items || [])
	const busy = ref(false)
	const failed = ref(false)
	const more = ref(!initial || !!(initial.hasMore && initial.cursor))
	let cursor = initial?.cursor || null
	let source = initial?.source

	async function load() {
		if (busy.value || !more.value) return
		busy.value = true
		failed.value = false
		try {
			const result = await fetchPage(cursor)
			// 归档偏移和实时游标不能混用，保留已读内容供原游标重试。
			if (source && source !== result.source) {
				failed.value = true
				return
			}
			source = result.source
			items.value = unique([...items.value, ...result.items])
			more.value = !!(result.hasMore && result.cursor && result.cursor !== cursor)
			cursor = result.cursor
		} catch {
			failed.value = true
		} finally {
			busy.value = false
		}
	}
	return { items, busy, failed, more, load }
}

export function profileError(error: unknown) {
	return error instanceof ApiError && error.code === 'xhs_user_not_found' ? '博主暂不可见' : '博主资料加载失败'
}
