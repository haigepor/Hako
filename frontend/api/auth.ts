import type { EmailAccount, UserProfile } from '@/types/auth'
import { ApiError, isRecord, request } from './request'

function invalidResponse(): never {
	throw new ApiError(200, 'INVALID_RESPONSE', '账号接口返回格式错误')
}

function nullableString(value: unknown): value is string | null {
	return value === null || typeof value === 'string'
}

function profile(data: unknown): UserProfile {
	if (!isRecord(data)) return invalidResponse()
	const { userId, username, role, email, emailVerified, hasPassword, wechatBound, nickname, avatarUrl, bio, birthday } = data
	if (typeof userId !== 'string' || !userId || typeof nickname !== 'string' ||
		!nullableString(username) || !nullableString(role) || !nullableString(email) ||
		!nullableString(avatarUrl) || !nullableString(birthday) || !nullableString(bio) ||
		typeof emailVerified !== 'boolean' || typeof hasPassword !== 'boolean' || typeof wechatBound !== 'boolean') {
		return invalidResponse()
	}
	return { userId, username, role, email, emailVerified, hasPassword, wechatBound, nickname, avatarUrl, bio, birthday }
}

function accountId(data: unknown) {
	if (!isRecord(data) || !isRecord(data.user) || typeof data.user.id !== 'string' || !data.user.id) {
		return invalidResponse()
	}
	return data.user.id
}

function confirmed(field: string) {
	return (data: unknown) => {
		if (!isRecord(data) || data[field] !== true) invalidResponse()
	}
}

function wechatCode(): Promise<string> {
	return new Promise((resolve, reject) => {
		const fail = () => reject(new ApiError(0, 'WECHAT_LOGIN_FAILED', '无法获取微信登录凭证'))
		uni.login({
			provider: 'weixin', timeout: 8000,
			success: result => result.code ? resolve(result.code) : fail(),
			fail
		})
	})
}

export function saveProfile(data: { nickname: string; bio: string | null; birthday: string | null; avatarImageId?: string }) {
	return request('/users/me', profile, { method: 'POST', data })
}

export function getProfile() {
	return request('/users/me', profile)
}

export function sendFeedback(clientId: string, content: string) {
	return request('/users/me/feedback', data => {
		if (!isRecord(data) || typeof data.id !== 'string' || !data.id) return invalidResponse()
		return data.id
	}, { method: 'POST', data: { clientId, content } })
}

export function registerEmail({ username, email, password }: EmailAccount) {
	return request('/auth/sign-up/email', accountId, {
		auth: 'public', method: 'POST',
		data: { name: username.trim(), username: username.trim(), email: email.trim(), password }
	})
}

export function resendVerification(email: string) {
	return request('/auth/email-otp/send-verification-otp', confirmed('success'), {
		auth: 'public', method: 'POST', data: { email: email.trim(), type: 'email-verification' }
	})
}

export function verifyEmail(email: string, otp: string) {
	return request('/auth/email-otp/verify-email', confirmed('status'), {
		auth: 'public', method: 'POST', data: { email: email.trim(), otp: otp.trim() }
	})
}

export function loginPassword(account: string, password: string) {
	const field = account.includes('@') ? 'email' : 'username'
	return request(`/auth/sign-in/${field}`, accountId, {
		auth: 'login', method: 'POST', data: { [field]: account.trim(), password }
	})
}

export async function loginWechat(register: boolean) {
	const code = await wechatCode()
	return request('/auth/wechat/login', data => {
		if (!isRecord(data) || typeof data.userId !== 'string' || !data.userId) return invalidResponse()
		return data.userId
	}, { auth: 'login', method: 'POST', data: { code, register } })
}

export async function bindWechat() {
	const code = await wechatCode()
	return request('/auth/wechat/bind', confirmed('bound'), { method: 'POST', data: { code } })
}

export async function replaceWechat(password: string) {
	const code = await wechatCode()
	return request('/auth/wechat/replace', confirmed('success'), { method: 'POST', data: { code, password } })
}

export function replaceEmail(newEmail: string, otp: string, password: string) {
	return request('/auth/email-otp/replace-email', confirmed('success'), {
		method: 'POST', data: { newEmail: newEmail.trim(), otp, password }
	})
}

export function requestEmailBinding(email: string) {
	return request('/auth/email-otp/request-email-change', confirmed('success'), {
		method: 'POST', data: { newEmail: email.trim() }
	})
}

export function bindEmail({ email, username, password, otp }: EmailAccount & { otp: string }) {
	return request('/auth/email-otp/change-email', confirmed('success'), {
		method: 'POST', data: { newEmail: email.trim(), username: username.trim(), password, otp: otp.trim() }
	})
}

export function signOut() {
	return request('/auth/sign-out', confirmed('success'), { method: 'POST', data: {} })
}

export function requestReset(email: string) {
	return request('/auth/email-otp/request-password-reset', confirmed('success'), {
		auth: 'public', method: 'POST', data: { email }
	})
}

export function resetPassword(email: string, otp: string, password: string) {
	return request('/auth/email-otp/reset-password', confirmed('success'), {
		auth: 'public', method: 'POST', data: { email, otp, password }
	})
}

export type Device = { id: string; name: string; current: boolean; time: string }

export async function loadDevices() {
	const current = await request('/auth/get-session', data => {
		if (!isRecord(data) || !isRecord(data.session) || typeof data.session.id !== 'string') invalidResponse()
		return data.session.id
	})
	// 会话凭证仅由撤销操作持有，不传给小程序视图层。
	const tokens = new Map<string, string>()
	const devices = await request('/auth/list-sessions', data => {
		if (!Array.isArray(data)) invalidResponse()
		return data.map((item): Device => {
			if (!isRecord(item) || typeof item.id !== 'string' || typeof item.token !== 'string' ||
				typeof item.updatedAt !== 'string') invalidResponse()
			const ua = typeof item.userAgent === 'string' ? item.userAgent : ''
			const name = ua.match(/iPhone|iPad|Android|Windows|Macintosh|Linux/i)?.[0] || '未知设备'
			if (item.id !== current) tokens.set(item.id, item.token)
			const time = new Date(item.updatedAt)
			return { id: item.id, name, current: item.id === current, time: time.toLocaleString() }
		})
	})
	return { devices, async revoke(id: string) {
		const token = tokens.get(id)
		if (!token) throw new Error('设备已变更，请重新加载')
		await request('/auth/revoke-session', confirmed('status'), { method: 'POST', data: { token } })
		tokens.delete(id)
	} }
}
