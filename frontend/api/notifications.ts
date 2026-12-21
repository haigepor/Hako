import { request } from './request'
import { bool, invalid, object, str } from './validation'
import { getToken } from '@/utils/session'

type Activity = 'menu'|'message'
type DateKind = 'anniversary'|'birthday'|'countdown'
let templates: Record<Activity|DateKind,string|null> | undefined
let loadedToken = ''
let loadedAt = 0
let loading: Promise<void> | undefined

// Do not await a network request in the tap handler: WeChat needs the original gesture.
export function prepareSubscriptions(force = false) {
	const token = getToken()
	if (token !== loadedToken) {
		templates = undefined
		loadedToken = token
		loadedAt = 0
	}
	if (!force && templates && Date.now() - loadedAt < 300000) return Promise.resolve()
	if (loading) return loading
	loading = request('/users/me/subscriptions', value => {
		const row = object(value)
		const parse = (key:Activity|DateKind) => row[key] === null ? null : str(row[key])
		return {
			menu:parse('menu'),message:parse('message'),
			anniversary:parse('anniversary'),birthday:parse('birthday'),countdown:parse('countdown')
		}
	}).then(result => {
		if (getToken() === token) { templates = result; loadedAt = Date.now() }
	})
		.catch(() => { if (getToken() === token) templates = undefined })
		.finally(() => { loading = undefined })
	return loading
}

export function saveActivitySubscription(spaceId:string,kind:Activity,subjectId:string) {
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

export function subscriptionTemplate(kind:Activity|DateKind) {
	return templates?.[kind]
}

export function tripReminder(space: string, trip: string, update?: { version: number; enabled: boolean }) {
	return request(`/couples/${space}/travel/trips/${trip}/reminder`, value => {
		const row = object(value)
		return { enabled:bool(row.enabled), available:bool(row.available), template:row.template === null ? null : str(row.template) }
	}, update ? { method:'PUT', data:update } : {})
}
