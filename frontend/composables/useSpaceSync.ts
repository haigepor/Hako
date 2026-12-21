import { invalidateReads } from '@/api/read-cache'
import { ref, watch } from 'vue'
import { onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { ApiError, request } from '@/api/request'
import { today } from '@/api/kitchen'
import { num, object, showError } from '@/api/validation'
import { useDinner, type Dish } from '@/stores/dinner'
import { useSpace } from '@/stores/space'

type SyncView = 'records' | 'space' | 'menu' | 'shopping' | 'catalog' | { dish: () => Dish | undefined }
	| { records: (initial: boolean) => Promise<boolean> }
	| { menu: (initial: boolean) => Promise<boolean> }

const revisions = new Map<string, number>()

export function useSpaceSync(view: SyncView, enabled = () => true) {
	const channel = view === 'records' || view === 'space' || (typeof view === 'object' && 'records' in view) ? 'records/sync' : 'meal-sync'
	const dinner = useDinner()
	const space = useSpace()
	const visible = ref(false)
	const connection = ref<'starting' | 'online' | 'retrying'>('starting')
	onShow(() => { visible.value = true })
	onHide(() => { visible.value = false })
	onUnload(() => { visible.value = false })

	watch(() => visible.value && enabled() && dinner.scope, (id, _, cleanup) => {
		if (!id) return
		let stopped = false
		let task: UniNamespace.RequestTask | undefined
		let timer: ReturnType<typeof setTimeout> | undefined
		let revision: number | undefined
		let errored = false
		cleanup(() => {
			stopped = true
			connection.value = 'starting'
			clearTimeout(timer)
			task?.abort()
		})

		async function reload() {
			if (typeof view === 'object') {
				if ('records' in view) return view.records(revision === undefined)
				if ('menu' in view) return view.menu(revision === undefined)
				const dish = view.dish()
				if (dish) {
					await dinner.full(dish)
					if (dinner.menuId && dinner.today === today()) await dinner.reloadMenu()
					else await dinner.refresh()
				}
				return true
			}
			if (view === 'space') {
				await space.refresh()
				return !space.failed
			}
			if (view === 'records') {
				await Promise.all([dinner.loadRecords(true), space.refresh()])
				return !dinner.recordsFailed && !space.failed
			}
			if (view === 'menu') {
				const id = revision === undefined ? undefined : dinner.menuId
				await Promise.all([dinner.refresh(true, id), space.refresh()])
				return !dinner.failure && !space.failed
			}
			if (view === 'catalog') await dinner.refresh(false)
			else if (revision === undefined || !dinner.menuId || dinner.failure) await dinner.refresh()
			else await dinner.reloadMenu()
			return !dinner.failure
		}

		async function listen() {
			while (!stopped) {
				let readingSnapshot = false
				try {
					// 先取得游标，再读快照；读快照期间的改动在下一次等待时补齐。
					const query = revision === undefined ? '' : '?after=' + revision
					const next = await request(`/couples/${id}/${channel}${query}`,
						value => num(object(value).revision), { timeout: 35000, onTask: value => { task = value } })
					task = undefined
					if (stopped) return
					if (next === revision && (channel !== 'meal-sync' || dinner.today === today())) {
						connection.value = 'online'
						errored = false
						continue
					}
					if (channel === 'meal-sync' && dinner.today !== today()) {
						if (dinner.mealDate < today()) dinner.showToday()
						else dinner.today = today()
					}
					const key = id + channel
					if (revisions.get(key) !== next) invalidateReads()
					revisions.set(key, next)
					readingSnapshot = true
					if (await reload()) {
						if (stopped) return
						connection.value = 'online'
						errored = false
						revision = next
						continue
					}
				} catch (error) {
					if (stopped) return
					if (error instanceof ApiError && error.code === 'couple_not_found') {
						space.update(null)
						return
					}
					if (error instanceof ApiError && error.code === 'dish_not_found') {
						uni.showToast({ title: '菜品已移除', icon: 'none' })
						if (getCurrentPages().length > 1) uni.navigateBack()
						else uni.reLaunch({ url: '/subpackages/kitchen/choose' })
						return
					}
					if (error instanceof ApiError && (error.status === 401 || error.status === 404)) return
					if (revision === undefined && !readingSnapshot) {
						try { await reload() }
						catch (snapshotError) { if (!stopped && !errored) { errored = true; showError(snapshotError) } }
					} else if (typeof view === 'object' && !errored && readingSnapshot) {
						errored = true
						showError(error)
					}
				}
				// 断线保留最后成功应用的游标，页面隐藏后不再重连。
				if (!stopped) {
					connection.value = 'retrying'
					timer = setTimeout(() => { timer = undefined; void listen() }, 5000)
				}
				return
			}
		}
		void listen()
	}, { flush: 'sync' })
	return connection
}
