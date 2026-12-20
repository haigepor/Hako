import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import * as auth from '@/api/auth'
import { ApiError } from '@/api/request'
import { clearToken, getToken } from '@/utils/session'
import type { EmailAccount, UserProfile } from '@/types/auth'

export const useAuthStore = defineStore('auth', () => {
	const user = shallowRef<UserProfile | null>(null)
	const busy = ref(false)
	const signedIn = computed(() => user.value !== null)
	const hasSession = computed(() => Boolean(getToken()))
	watch(getToken, () => { user.value = null }, { flush: 'sync' })

	async function run<T>(action: () => Promise<T>) {
		if (busy.value) throw new ApiError(0, 'AUTH_BUSY', '正在处理登录状态，请稍后重试')
		busy.value = true
		try {
			return await action()
		} finally {
			busy.value = false
		}
	}

	async function loadProfile(expectedId?: string) {
		const profile = await auth.getProfile()
		if (expectedId && profile.userId !== expectedId) {
			clearToken()
			throw new ApiError(0, 'ACCOUNT_MISMATCH', '用户身份不一致，请重新登录')
		}
		user.value = profile
		return profile
	}

	function restore() {
		if (!getToken()) return Promise.resolve(null)
		return run(async () => {
			try {
				return await loadProfile()
			} catch (error) {
				if (error instanceof ApiError && error.status === 401) return null
				throw error
			}
		})
	}

	function loginPassword(account: string, password: string) {
		return run(async () => loadProfile(await auth.loginPassword(account, password)))
	}

	function loginWechat(register = false) {
		return run(async () => loadProfile(await auth.loginWechat(register)))
	}

	function bind(action: () => Promise<void>) {
		return run(async () => {
			const before = user.value ?? await loadProfile()
			await action()
			return loadProfile(before.userId)
		})
	}

	function logout() {
		return run(async () => {
			try {
				if (getToken()) await auth.signOut()
			} finally {
				clearToken()
			}
		})
	}

	return {
		user, signedIn, hasSession, busy, restore, loginPassword, loginWechat, logout,
		registerEmail: (account: EmailAccount) => run(() => auth.registerEmail(account)),
		resendVerification: (email: string) => run(() => auth.resendVerification(email)),
		verifyEmail: (email: string, otp: string) => run(() => auth.verifyEmail(email, otp)),
		bindWechat: () => bind(auth.bindWechat),
		requestEmailBinding: (email: string) => run(() => auth.requestEmailBinding(email)),
		bindEmail: (input: EmailAccount & { otp: string }) => bind(() => auth.bindEmail(input))
	}
})
