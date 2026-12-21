import { artwork } from '@/utils/artwork'
import { ideaPath } from '@/utils/xhs'
import { computed, ref, watch } from 'vue'
import { onHide, onLoad, onShareAppMessage, onShow, onUnload } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { useSpace } from '@/stores/space'
import { ApiError } from '@/api/request'
import { showError } from '@/api/validation'
import { change, detail, favorite, type Change, type Detail } from '@/api/ideas'

export function toast(title:string) {
	uni.showToast({ title, icon:'none' })
}

type Sheet = '' | 'access' | 'plan' | 'complete' | 'history' | 'stories' | 'share'

export function useDetail() {
	const space = useSpace()
	const auth = useAuthStore()
	const item = ref<Detail>()
	const id = ref('')
	const error = ref('')
	const busy = ref(false)
	const sheet = ref<Sheet>('')
	const spaceId = computed(() => space.demo ? '' : space.pair?.id || '')
	const missing = computed(() => !id.value)
	const visible = ref(false)
	const pending = ref(false)
	let revision = 0
	let loadedKey = ''
	let stale = true
	const currentKey = () => `${id.value}|${auth.user?.userId || ''}|${spaceId.value}`
	function markStale() { stale = true }

	onLoad(query => { id.value = query?.id || '' })
	onShow(() => { visible.value = true })
	onHide(() => { visible.value = false })
	onUnload(() => { revision++ })

	// 账号或空间改变时先移除旧数据，不让迟到的请求恢复对方信息。
	watch([() => auth.user?.userId,spaceId], () => {
		revision++
		loadedKey = ''
		stale = true
		item.value = undefined
		sheet.value = ''
		busy.value = false
		pending.value = false
	}, { flush:'sync' })
	watch([visible,() => auth.user?.userId,spaceId],() => {
		if (visible.value && !busy.value && !sheet.value && (stale || !item.value || loadedKey !== currentKey())) {
			void load()
		}
	})
	onShareAppMessage(() => {
		const row = item.value
		// 显式传入公共封面，避免默认截屏带出两人安排和头像。
		if (!row || row.kind === 'note') return { title:'Hako', path:'/pages/index/index', imageUrl:artwork + 'life/flowers.jpg' }
		return { title:row.title, path:ideaPath(row.id), imageUrl:row.cover.src }
	})

	function failed(err:unknown) {
		if (err instanceof ApiError && err.code === 'couple_not_found') {
			space.update(null)
			toast('空间已变化，请重新确认')
			return
		}
		if (err instanceof ApiError && err.status === 404) {
			item.value = undefined
			sheet.value = ''
			error.value = '这条灵感已下架或暂不可见'
			return
		}
		if (item.value) showError(err)
		else error.value = '暂时无法读取灵感'
	}

	async function load() {
		if (!id.value) {
			error.value = '没有找到这条灵感'
			return
		}
		const request = ++revision
		pending.value = true
		error.value = ''
		try {
			const current = await detail(id.value)
			if (request === revision) {
				item.value = current
				loadedKey = currentKey()
				stale = false
			}
		} catch (err) {
			if (request === revision) failed(err)
		} finally {
			if (request === revision) pending.value = false
		}
	}

	function allow() {
		if (spaceId.value) return true
		if (space.demo) toast('请退出预览后登录')
		else sheet.value = 'access'
		return false
	}

	async function save(action:Change) {
		const row = item.value
		if (!row || busy.value || pending.value || !allow()) return
		busy.value = true
		const request = revision
		try {
			const next = await change(row.id,spaceId.value,row.version,action)
			if (request !== revision) return
			item.value = next
			if (action.action === 'complete') sheet.value = 'history'
			else if (action.action === 'link') {
				sheet.value = 'history'
				toast(action.recordId ? '已关联日常' : '已解除关联')
			} else {
				sheet.value = ''
				if (action.action === 'plan') toast(action.plan ? '已保存到双人空间' : '已取消安排')
			}
		} catch (err) {
			if (request !== revision) return
			if (err instanceof ApiError && (err.code === 'record_not_found' || err.code === 'completion_not_found')) {
				sheet.value = ''
				toast(err.code === 'record_not_found' ? '这条日常已不可用，请重新选择' : '没有找到这次体验')
				busy.value = false
				await load()
			} else if (err instanceof ApiError && err.status === 409) {
				if (sheet.value !== 'plan') sheet.value = ''
				toast('活动有变化，请核对后再操作')
				busy.value = false
				await load()
			} else failed(err)
		} finally {
			if (request === revision) busy.value = false
		}
	}

	async function toggleFavorite() {
		const row = item.value
		if (!row || busy.value || pending.value) return
		if (space.demo) return toast('请退出预览后登录')
		if (!auth.signedIn) {
			sheet.value = 'access'
			return
		}
		busy.value = true
		const request = revision
		try {
			const state = await favorite(row.id,!row.favorite)
			if (request !== revision) return
			row.favorite = state.favorite
			toast(state.favorite ? '已收藏，仅自己可见' : '已取消收藏')
		} catch (err) {
			if (request === revision) failed(err)
		} finally {
			if (request === revision) busy.value = false
		}
	}
	return { item, error, missing, busy, pending, spaceId, sheet, allow, load, save, toggleFavorite, markStale }
}
