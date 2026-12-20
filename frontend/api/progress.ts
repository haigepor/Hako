import { ref } from 'vue'

// 前台请求共享一次展示周期。快速响应不闪屏，连续提交和重试之间不重播。
export const progressVisible = ref(false)
let pending = 0
let shownAt = 0
let timer: ReturnType<typeof setTimeout> | undefined

export async function withProgress<T>(operation: Promise<T>): Promise<T> {
	if (++pending === 1) {
		clearTimeout(timer)
		if (!progressVisible.value) {
			timer = setTimeout(() => {
				shownAt = Date.now()
				progressVisible.value = true
			}, 230)
		}
	}
	try {
		return await operation
	} finally {
		if (--pending === 0) {
			clearTimeout(timer)
			if (progressVisible.value) {
				const remaining = Math.max(0, 320 - (Date.now() - shownAt))
				timer = setTimeout(() => { progressVisible.value = false }, remaining)
			}
		}
	}
}
