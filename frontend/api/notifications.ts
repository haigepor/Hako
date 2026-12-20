import { useAuthStore } from '@/stores/auth'
import { isRecord, request } from './request'
import { bool, invalid, object, str } from './validation'

type Activity = 'menu'|'message'
type DateKind = 'anniversary'|'birthday'|'countdown'
let templates: Record<Activity|DateKind,string|null> | undefined
let loading: Promise<void> | undefined

// Do not await a network request in the tap handler: WeChat needs the original gesture.
export function prepareSubscriptions() {
	if (loading) return loading
	loading = request('/users/me/subscriptions', value => {
		const row = object(value)
		const parse = (key:Activity|DateKind) => row[key] === null ? null : str(row[key])
		return {
			menu:parse('menu'),message:parse('message'),
			anniversary:parse('anniversary'),birthday:parse('birthday'),countdown:parse('countdown')
		}
	}).then(result => { templates = result })
		.catch(() => { templates = undefined })
		.finally(() => { loading = undefined })
	return loading
}

export async function subscribeActivity(spaceId:string,kind:Activity,subjectId:string) {
	if (!await subscribe(templates?.[kind])) return false
	return request(`/couples/${spaceId}/subscriptions`,value => bool(object(value).subscribed),
		{ method:'POST',data:{kind,subjectId} })
}

export type MessageStatus = 'waiting'|'delivering'|'failed'|'idle'
export function messageSubscription(spaceId:string,billId:string) {
	return request(`/couples/${spaceId}/subscriptions/message/${billId}`, (value):MessageStatus => {
		const status = object(value).status
		if (status === 'waiting' || status === 'delivering' || status === 'failed' || status === 'idle') return status
		return invalid()
	})
}

export function subscribeDate(kind:DateKind) {
	return subscribe(templates?.[kind])
}

export async function subscribe(template: string | null | undefined): Promise<boolean> {
	if (!useAuthStore().user?.wechatBound) throw new Error('请先在账号设置绑定微信')
	if (template === undefined) {
		void prepareSubscriptions()
		throw new Error('正在读取微信提醒设置，请稍后再点一次')
	}
	if (!template) throw new Error('微信提醒模板尚未配置')
	// #ifdef MP-WEIXIN
	return new Promise<boolean>((resolve,reject) => {
		uni.requestSubscribeMessage({
			tmplIds:[template],
			success: result => resolve(isRecord(result) && result[template] === 'accept'),
			fail: () => reject(new Error('微信授权未完成，请检查订阅消息设置'))
		})
	})
	// #endif
	// #ifndef MP-WEIXIN
	throw new Error('请在微信小程序中订阅提醒')
	// #endif
}

export function tripReminder(space: string, trip: string, update?: { version: number; enabled: boolean }) {
	return request(`/couples/${space}/travel/trips/${trip}/reminder`, value => {
		const row = object(value)
		return { enabled:bool(row.enabled), available:bool(row.available), template:row.template === null ? null : str(row.template) }
	}, update ? { method:'PUT', data:update } : {})
}
