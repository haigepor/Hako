import { ApiError, isRecord, request } from './request'

type Partner = { nickname: string; avatarUrl: string | null }
export type Settings = { partnerAlias: string | null; shareTaste: boolean; notifyMenu: boolean }
export type Space = {
	id: string
	partner: Partner
	anniversary: string | null
	daysTogether: number | null
	settings: Settings
}
export type Invite = { invitationId: string; code: string; expiresAt: string }

function invalid(): never {
	throw new ApiError(200, 'INVALID_RESPONSE', '空间接口返回格式错误')
}

function person(data: unknown): Partner {
	if (!isRecord(data) || typeof data.nickname !== 'string' ||
		!(data.avatarUrl === null || typeof data.avatarUrl === 'string')) invalid()
	return { nickname: data.nickname, avatarUrl: data.avatarUrl }
}

function space(data: unknown): Space {
	if (!isRecord(data) || typeof data.id !== 'string' || !isRecord(data.settings)) invalid()
	const { id, anniversary, daysTogether } = data
	const { partnerAlias, shareTaste, notifyMenu } = data.settings
	if (!(partnerAlias === null || typeof partnerAlias === 'string') ||
		typeof shareTaste !== 'boolean' || typeof notifyMenu !== 'boolean' ||
		!(anniversary === null || typeof anniversary === 'string') ||
		!(daysTogether === null || typeof daysTogether === 'number')) invalid()
	return { id, anniversary, daysTogether, partner: person(data.partner), settings: { partnerAlias, shareTaste, notifyMenu } }
}

export function current(silent = false) {
	return request('/couples/current', data => {
		if (!isRecord(data)) invalid()
		return data.space === null ? null : space(data.space)
	}, { silent })
}

export function invite() {
	return request('/couples/invitations', (data): Invite => {
		if (!isRecord(data) || typeof data.invitationId !== 'string' || typeof data.code !== 'string' ||
			!/^\d{6}$/.test(data.code) || typeof data.expiresAt !== 'string') invalid()
		return { invitationId: data.invitationId, code: data.code, expiresAt: data.expiresAt }
	}, { method: 'POST', data: {} })
}

export function preview(code: string) {
	return request('/couples/invitations/preview', data => {
		if (!isRecord(data) || typeof data.invitationId !== 'string') invalid()
		return { invitationId: data.invitationId, inviter: person(data.inviter) }
	}, { method: 'POST', data: { code } })
}

export function accept(code: string, invitationId: string) {
	return request('/couples/invitations/accept', space, { method: 'POST', data: { code, invitationId } })
}

export function anniversary(id: string, date: string) {
	return request(`/couples/${id}/anniversary`, space, { method: 'PUT', data: { anniversary: date } })
}

export function settings(id: string, data: Partial<Settings>) {
	return request(`/couples/${id}/settings`, space, { method: 'POST', data })
}

export function unlink(id: string) {
	return request(`/couples/${id}/unlink`, data => {
		if (!isRecord(data) || data.unlinked !== true) invalid()
	}, { method: 'POST', data: { confirm: true } })
}
