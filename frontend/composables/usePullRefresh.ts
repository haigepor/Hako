import { ref } from 'vue'
import { onPullDownRefresh } from '@dcloudio/uni-app'
import { invalidateReads } from '@/api/read-cache'
import { showError } from '@/api/validation'

export function usePullRefresh(reload: () => unknown) {
	const refreshing = ref(false)
	async function pull() {
		if (refreshing.value) return
		refreshing.value = true
		try {
			invalidateReads()
			await reload()
		} catch (error) {
			showError(error)
		} finally {
			refreshing.value = false
		}
	}
	onPullDownRefresh(async () => {
		try { await pull() } finally { uni.stopPullDownRefresh() }
	})
	return { refreshing, pull }
}
