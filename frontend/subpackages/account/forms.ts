import { computed, onUnmounted, ref } from 'vue'
import { ApiError } from '@/api/request'

export function mask(email: string) {
	return email.replace(/^(.).*@/, '$1***@')
}

export function validEmail(email: string) {
	return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
}

export function validUser(name: string) {
	return /^[A-Za-z0-9_.]{3,32}$/.test(name)
}

const errors: Record<string, string> = {
	INVALID_EMAIL_OR_PASSWORD: '账号或密码不正确', INVALID_USERNAME_OR_PASSWORD: '账号或密码不正确',
	USER_ALREADY_EXISTS: '邮箱已注册，请直接登录', USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: '邮箱已注册，请直接登录',
	USERNAME_IS_ALREADY_TAKEN: '账号名已被使用', INVALID_OTP: '验证码不正确，请重新输入',
	OTP_EXPIRED: '验证码已过期，请重新获取', TOO_MANY_ATTEMPTS: '尝试次数过多，请重新获取验证码',
	EMAIL_NOT_VERIFIED: '请使用邮箱登录并完成验证', UNAUTHORIZED: '请重新登录',
	SESSION_NOT_FRESH: '为保护账号安全，请重新登录后再试',
	self_invitation: '不能使用自己的邀请码', already_paired: '你或对方已经关联了双人空间',
	future_anniversary: '纪念日不能晚于今天', couple_not_found: '空间已变更，请重新查看',
	invitation_unavailable: '暂时无法生成邀请码，请稍后重试'
}
export function message(e: unknown) {
	if (e instanceof ApiError) {
		if (e.status === 429) return '操作太频繁，请稍后重试'
		if (errors[e.code]) return errors[e.code]
		if (/[\u4e00-\u9fff]/.test(e.message)) return e.message
	}
	return '操作失败，请稍后重试'
}

export function useForm() {
	const busy = ref(false)
	const error = ref('')
	const seconds = ref(0)
	const sendLabel = computed(() => seconds.value ? seconds.value + ' 秒后重发' : '获取验证码')
	let timer: ReturnType<typeof setInterval>
	function countdown(duration = 60) {
		clearInterval(timer)
		const end = Date.now() + duration * 1000
		seconds.value = duration
		if (duration) timer = setInterval(() => {
			seconds.value = Math.max(0, Math.ceil((end - Date.now()) / 1000))
			if (!seconds.value) clearInterval(timer)
		}, 1000)
	}
	onUnmounted(() => clearInterval(timer))
	async function run(action: () => Promise<void>) {
		if (busy.value) return
		error.value = ''
		busy.value = true
		try { await action() }
		catch (e) { error.value = message(e) }
		finally { busy.value = false }
	}
	return { busy, run, error, seconds, sendLabel, countdown }
}
