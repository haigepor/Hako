import { onMounted, onUnmounted, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { prepareSubscriptions } from '@/api/notifications'
import { isRecord } from '@/api/request'
import { useAuthStore } from '@/stores/auth'
import { account } from '@/utils/navigation'

type Stage = 'ask' | 'bind' | 'off' | 'blocked' | 'declined' | 'unavailable' | 'retry' | 'loading' | 'loadFailed' | 'wechat'
type Details = { subject: string; timing: string }
export type SubscriptionPrompt = Details & { stage: Stage; busy: boolean }
type Intent = Details & { template: () => string | null | undefined; fromTap?: boolean }
type Pending = Intent & { finish: (allowed: boolean) => void }

function accepted(value: unknown) {
	return value === 'accept' || value === 'acceptWithAlert' || value === 'acceptWithAudio'
}

export function useSubscription() {
	const auth = useAuthStore()
	const prompt = ref<SubscriptionPrompt>()
	let pending: Pending | undefined
	let settings: UniApp.SubscriptionsSetting | undefined
	let revision = 0

	function readSettings(done?: () => void) {
		// #ifdef MP-WEIXIN
		const current = ++revision
		uni.getSetting({
			withSubscriptions: true,
			success: result => { if (current === revision) settings = result.subscriptionsSetting },
			fail: () => { if (current === revision) settings = undefined },
			complete: () => done?.()
		})
		// #endif
	}
	onMounted(() => readSettings())
	onShow(() => {
		if (revision && !pending) readSettings()
	})

	function preference(id: string) {
		const items: unknown = settings?.itemSettings
		return isRecord(items) ? items[id] : undefined
	}
	function stageFor(id: string): Stage {
		if (settings?.mainSwitch === false) return 'off'
		const choice = preference(id)
		if (choice === 'reject') return 'blocked'
		if (choice === 'ban' || choice === 'filter') return 'unavailable'
		return 'ask'
	}
	function show(item: Pending, stage: Stage, busy = false) {
		if (item !== pending) return
		prompt.value = { subject: item.subject, timing: item.timing, stage, busy }
	}
	function finish(allowed: boolean) {
		const item = pending
		pending = undefined
		prompt.value = undefined
		item?.finish(allowed)
	}
	function cancel() { finish(false) }
	onUnmounted(cancel)

	// Remembered permission is not a send credit. Make a fresh request inside the tap.
	function authorize(item: Pending, id: string) {
		// #ifdef MP-WEIXIN
		if (prompt.value) prompt.value.busy = true
		uni.requestSubscribeMessage({
			tmplIds: [id],
			success(result) {
				if (item !== pending) return
				const choice = isRecord(result) ? result[id] : undefined
				if (accepted(choice)) {
					readSettings()
					finish(true)
				} else if (choice === 'reject') {
					readSettings(() => {
						const stage = stageFor(id)
						show(item, stage === 'ask' ? 'declined' : stage)
					})
				} else show(item, choice === 'ban' || choice === 'filter' ? 'unavailable' : 'retry')
			},
			fail(error) {
				const code = isRecord(error) ? error.errCode : undefined
				if (code === 20004) show(item, 'off')
				else if (code === 20001 || code === 20005) show(item, 'unavailable')
				else show(item, 'retry')
			}
		})
		// #endif
	}

	function prepare(item: Pending, fromTap: boolean) {
		// #ifdef MP-WEIXIN
		if (!auth.user?.wechatBound) return show(item, 'bind')
		const id = item.template()
		if (id === undefined) {
			show(item, 'loading', true)
			void prepareSubscriptions().then(() => {
				if (item !== pending) return
				if (item.template() === undefined) show(item, 'loadFailed')
				else prepare(item, false)
			})
			return
		}
		if (!id) return show(item, 'unavailable')
		const stage = stageFor(id)
		if (fromTap && stage === 'ask' && accepted(preference(id))) authorize(item, id)
		else show(item, stage)
		// #endif
		// #ifndef MP-WEIXIN
		show(item, 'wechat')
		// #endif
	}

	function requestSubscription(intent: Intent) {
		if (pending) return Promise.resolve(false)
		return new Promise<boolean>(resolve => {
			pending = { ...intent, finish: resolve }
			prepare(pending, intent.fromTap !== false)
		})
	}
	function confirm() {
		const item = pending
		const dialog = prompt.value
		if (!item || !dialog || dialog.busy) return
		if (dialog.stage === 'bind' || !auth.user?.wechatBound) {
			cancel()
			account('security')
			return
		}
		const id = item.template()
		if (!id) return prepare(item, false)
		if (dialog.stage === 'off' || dialog.stage === 'blocked') {
			dialog.busy = true
			uni.openSetting({
				withSubscriptions: true,
				success: () => readSettings(() => show(item, stageFor(id))),
				fail: () => {
					show(item, dialog.stage)
					uni.showToast({ title: '未能打开微信设置，请稍后重试', icon: 'none' })
				}
			})
			return
		}
		authorize(item, id)
	}
	return { prompt, requestSubscription, confirm, cancel }
}
