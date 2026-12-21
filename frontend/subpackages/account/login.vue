<template>
	<view class="life auth-page" :class="[step, { demo: space.demo }]" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<hako-header :title="step === 'done' ? '重置密码' : invite && step === 'welcome' ? '双人空间邀请' : ''" intercept @back="previous" />
		<view v-if="space.demo" class="preview">交互预览 · 使用示例资料，不发送邮件</view>
		<template v-if="step === 'welcome'">
			<view v-if="invite" class="invited"><invitation-letter /></view>
			<image v-else class="poster" :src="artwork + 'account/welcome.jpg'" mode="aspectFit" />
			<view class="body">
				<button class="pill wechat" hover-class="none" @click="intent('wechat')"><image class="wx-mark" src="/static/wechat.png" mode="aspectFit" aria-hidden="true" />微信一键登录</button>
				<button class="pill soft" hover-class="none" @click="go('login')">账号登录</button>
				<button hover-class="none" class="center switcher" @click="go('register')">还没有账号？<text class="accent">注册</text></button>
				<agreement v-model="agreed" />
			</view>
		</template>
		<view v-else-if="step === 'success'" class="result">
			<image class="house" :src="artwork + 'account/invite.jpg'" mode="aspectFit" />
			<view class="title">欢迎来到 Hako</view>
			<view class="summary">账号已创建，邀请另一半一起使用吧。</view>
			<button hover-class="none" class="pill" @click="account('space', '', true)">邀请另一半</button>
			<button hover-class="none" class="link center" @click="home()">稍后再说</button>
		</view>
		<view v-else-if="step === 'done'" class="result">
			<view class="tick center"><hako-icon name="checkCircle" :size="87" :color="theme.accent" /></view>
			<view class="title">密码已重置</view>
			<view class="summary">请使用新密码登录</view>
			<button hover-class="none" class="pill" @click="go('login')">返回登录</button>
		</view>
		<view v-else class="body">
			<view class="hero">
				<view class="title">{{ headings[step] }}</view>
				<image class="illustration" :src="pictures[step]" mode="aspectFit" />
			</view>
			<template v-if="step === 'verify'">
				<view class="lead">{{ space.demo ? '首次在此设备登录，请验证邮箱' : '请验证你的登录邮箱' }}</view>
				<view class="summary">验证码已发送至 {{ mask(email) }}</view>
				<view class="between digits" :class="{ invalid: wrong }" @click="fillExample">
					<view v-for="n in 6" :key="n" class="center digit" :class="{ cursor: otp.length === n - 1 }">{{ otp[n-1] }}</view>
					<input class="hidden-input" v-model="otp" aria-label="六位验证码" type="number" :maxlength="6" />
				</view>
				<view class="between resend">
					<text v-if="error" class="error">{{ error }}</text>
					<button hover-class="none" v-else class="muted touch" @click="send">{{ seconds ? seconds + ' 秒后重新发送' : '重新发送' }}</button>
					<button hover-class="none" class="link" @click="error = ''; sheet = 'help'">收不到验证码？</button>
				</view>
				<button hover-class="none" class="pill verify-button" :class="{ pale: otp.length !== 6 }" :disabled="busy" @click="verify">{{ wrong ? '重新输入' : '验证并登录' }}</button>
				<button hover-class="none" class="center link return" @click="go('login')">返回账号登录</button>
			</template>
			<template v-else>
				<view class="fields">
					<form-field class="username" v-if="step !== 'reset'" v-model="username" label="账号" icon="user" :locked="locked" :placeholder="step === 'register' ? '设置账号名' : '输入账号或邮箱'" />
					<template v-if="step === 'register' || step === 'reset'">
						<form-field v-model="email" :label="step === 'reset' ? '绑定邮箱' : '邮箱'" icon="mail" :locked="locked" placeholder="输入邮箱地址" />
						<form-field v-model="otp" label="邮箱验证码" icon="shield" class="code-field" :code="sendLabel" placeholder="6 位验证码" @send="send" />
					</template>
					<form-field class="password" :key="step" v-model="password" :label="step === 'reset' ? '新密码' : '密码'" icon="lock" :locked="locked"
						:placeholder="step === 'register' || step === 'reset' ? '设置密码' : '输入密码'" />
				</view>
				<view v-if="step === 'register'" class="agree"><agreement v-model="agreed" /></view>
				<view v-if="step === 'bind'" class="muted hint">绑定后可用微信进入原来的双人空间。</view>
				<view class="between warning">
					<text class="error fill">{{ error }}</text>
					<button hover-class="none" v-if="step === 'login'" class="link" @click="go('reset')">忘记密码？</button>
				</view>
				<button class="pill" hover-class="none" :disabled="busy || auth.busy" @click="intent('submit')">{{ busy ? '处理中…' : actions[step] }}</button>
				<template v-if="step === 'login'">
					<button hover-class="none" class="center switcher" @click="go('register')">还没有账号？<text class="accent">注册</text></button>
					<button hover-class="none" class="center other" @click="intent('wechat')"><image class="wx-mark" src="/static/wechat.png" mode="aspectFit" aria-hidden="true" />微信一键登录</button>
					<agreement v-model="agreed" />
				</template>
				<button hover-class="none" v-if="step === 'register'" class="center switcher" @click="go('login')">已有账号？<text class="accent">登录</text></button>
			</template>
		</view>
		<hako-sheet class="overlay" v-if="sheet" :title="sheets[sheet]" @close="close">
			<view v-if="sheet === 'wechat'" class="identity row">
				<image class="wx-art" src="/static/wechat.png" mode="aspectFit" aria-hidden="true" />
				<view class="identity-copy">
					<view class="identity-title">使用当前微信身份登录 Hako</view>
					<button class="bind-link accent" hover-class="none" :disabled="busy" @click="go('bind')">绑定已有账号</button>
				</view>
			</view>
			<view v-if="sheet === 'consent' || sheet === 'wechat'" class="policy-list">
				<button class="policy-link row" hover-class="none" :disabled="busy" @click="account('legal')">
					<hako-icon name="book" :size="20" :color="theme.accent" />
					<text class="fill">用户协议</text>
					<hako-icon name="next" :size="16" color="#8b909b" />
				</button>
				<button class="policy-link row" hover-class="none" :disabled="busy" @click="account('legal','type=privacy')">
					<hako-icon name="shield" :size="20" :color="theme.accent" />
					<text class="fill">隐私政策</text>
					<hako-icon name="next" :size="16" color="#8b909b" />
				</button>
			</view>
			<view v-if="sheet === 'create'" class="message">当前微信尚未绑定。创建新账号，或登录已有账号后绑定微信。</view>
			<view v-if="sheet === 'help'" class="message">确认邮箱地址正确，并检查垃圾邮件。<view>仍未收到时，可以重新发送。</view></view>
			<view v-if="error && sheet !== 'consent'" class="error">{{ error }}</view>
			<view class="decisions">
				<button hover-class="none" class="pill cancel" :disabled="busy" @click="cancel">{{ left[sheet] }}</button>
				<button hover-class="none" class="pill" :disabled="busy" @click="confirm">{{ busy ? '处理中…' : sheet === 'wechat' && agreed ? '微信登录' : right[sheet] }}</button>
			</view>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { computed, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import FormField from './form-field.vue'
	import Agreement from './agreement.vue'
	import InvitationLetter from './invitation-letter.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useAuthStore } from '@/stores/auth'
	import { useSpace } from '@/stores/space'
	import { ApiError } from '@/api/request'
	import { requestReset, resetPassword } from '@/api/auth'
	import { account, back, home } from '@/utils/navigation'
	import { mask, validUser, validEmail, useForm } from './forms'

	const { theme } = useTheme()
	const auth = useAuthStore()
	const space = useSpace()
	const { busy, run, error, seconds, sendLabel, countdown } = useForm()
	const headings = { login: '账号登录', bind: '绑定已有账号', register: '注册账号', verify: '邮箱验证', reset: '找回密码' }
	const pictures = { login: artwork + 'account/login.png', bind: artwork + 'account/login.png', register: artwork + 'account/register.png', verify: artwork + 'account/verify.jpg', reset: artwork + 'account/reset.jpg' }
	const actions = { login: '登录', register: '注册', bind: '验证并绑定', reset: '重置密码' }
	const sheets = { consent: '请阅读以下协议', wechat: '微信登录', create: '创建 Hako 账号？', help: '收不到验证码？' }
	const left = { consent: '暂不同意', wechat: '取消', create: '绑定已有账号', help: '返回' }
	const right = { consent: '同意并继续', wechat: '同意协议并登录', create: '创建账号', help: '重新发送' }
	type Step = keyof typeof headings | 'welcome' | 'success' | 'done'
	type Intent = 'wechat' | 'submit' | 'send'
	const step = ref<Step>('welcome')
	const sheet = ref<keyof typeof sheets | ''>('')
	const agreed = ref(false)
	const username = ref('')
	const email = ref('')
	const password = ref('')
	const otp = ref('')
	const wrong = ref(false)
	const registered = ref(false)
	const locked = computed(() => busy.value || (step.value === 'register' && registered.value))
	let pending: Intent = 'wechat'
	const invite = ref('')
	let resume = false
	let binding = false

	onLoad(q => {
		if (q?.code && /^\d{6}$/.test(q.code)) invite.value = q.code
		resume = q?.resume === '1'
		if (space.signedIn) finish()
		else if (q?.reset === 'done') go('done')
	})

	function finish() {
		if (invite.value) account('space', 'code=' + invite.value, true)
		else if (resume || getCurrentPages().length > 1) back()
		else home()
	}
	function go(next: Step) {
		sheet.value = ''
		step.value = next
		error.value = ''
		wrong.value = false
		otp.value = ''
		countdown(0)
		if (next === 'verify') {
			countdown(space.demo ? 48 : 60)
			if (space.demo) otp.value = '268'
			return
		}
		registered.value = false
		username.value = space.demo ? 'xiaoman' : ''
		email.value = space.demo ? space.demoEmail : ''
		password.value = space.demo ? 'Hako-preview' : ''
	}
	function previous() {
		if (busy.value) return
		if (sheet.value) return close()
		if (step.value === 'welcome') return back()
		if (step.value === 'success' || auth.signedIn) return finish()
		if (step.value === 'bind') { go('welcome'); sheet.value = 'wechat' }
		else go(step.value === 'login' ? 'welcome' : 'login')
	}
	function intent(action: Intent) {
		if (busy.value || auth.busy) return
		error.value = ''
		if (action === 'wechat') {
			sheet.value = 'wechat'
		} else if (!agreed.value && step.value !== 'reset') {
			pending = action
			sheet.value = 'consent'
		} else if (action === 'send') send()
		else submit()
	}
	function close() {
		if (!busy.value) { sheet.value = ''; error.value = '' }
	}
	function cancel() {
		if (sheet.value === 'create') go('bind')
		else close()
	}
	function confirm() {
		switch (sheet.value) {
			case 'consent': agreed.value = true; close(); intent(pending); break
			case 'wechat':
				agreed.value = true
				void wechat()
				break
			case 'create': void wechat(); break
			case 'help': send()
		}
	}
	async function wechat() {
		await run(async () => {
			const create = sheet.value === 'create'
			if (space.demo) space.preview(invite.value ? 'single' : 'paired')
			else {
				// #ifdef H5
				if (!space.demo) { error.value = '请在微信小程序中使用微信登录'; return }
				// #endif
				// #ifdef MP-WEIXIN
				try { await auth.loginWechat(create) }
				catch (e) {
					if (e instanceof ApiError && e.code === 'WECHAT_NOT_BOUND') { sheet.value = 'create'; return }
					throw e
				}
				// #endif
			}
			if (create && !invite.value) go('success')
			else finish()
		})
	}
	function send() {
		if (seconds.value && !(space.demo && sheet.value === 'help')) {
			error.value = seconds.value + ' 秒后可重新发送'
			return
		}
		email.value = email.value.trim()
		username.value = username.value.trim()
		if (!validEmail(email.value)) { error.value = '请输入正确的邮箱地址'; return }
		if (step.value === 'register') {
			if (!validUser(username.value)) { error.value = '账号为 3–32 位字母、数字、下划线或点'; return }
			if (password.value.length < 12) { error.value = '获取验证码前，请先设置至少 12 位密码'; return }
			if (!agreed.value) return intent('send')
		}
		void run(async () => {
			if (step.value === 'reset') {
				if (!space.demo) await requestReset(email.value)
			} else if (step.value === 'register' && !registered.value) {
				if (!space.demo) await auth.registerEmail({ username: username.value, email: email.value, password: password.value })
				registered.value = true
			} else if (!space.demo) await auth.resendVerification(email.value)
			otp.value = space.demo ? '268315' : ''
			wrong.value = false
			sheet.value = ''
			countdown()
		})
	}
	async function login() {
		if (space.demo) { go('verify'); return }
		try { await auth.loginPassword(username.value, password.value) }
		catch (e) {
			if (!(e instanceof ApiError && e.code === 'EMAIL_NOT_VERIFIED' && validEmail(username.value))) throw e
			email.value = username.value
			await auth.resendVerification(email.value)
			go('verify')
			return
		}
		await completeLogin()
	}
	async function completeLogin() {
		if (binding && !space.demo) {
			try { await auth.bindWechat() }
			catch {
				binding = false
				account('security', 'bind=failed', true)
				return
			}
		}
		finish()
	}
	function submit() {
		username.value = username.value.trim()
		email.value = email.value.trim()
		if (step.value === 'login' || step.value === 'bind') {
			binding = step.value === 'bind'
			if (!username.value || !password.value) { error.value = binding ? '请填写原账号和密码' : '请填写账号和密码'; return }
			// #ifdef H5
			if (binding && !space.demo) { error.value = '请在微信小程序中绑定账号'; return }
			// #endif
			void run(login)
			return
		}
		const register = step.value === 'register'
		if (!validEmail(email.value) || !/^\d{6}$/.test(otp.value) || !password.value || (register && !username.value)) {
			error.value = register ? '请填写账号、邮箱、验证码和密码' : '请先填写邮箱、验证码和新密码'
			return
		}
		if (password.value.length < 12) { error.value = '请设置至少 12 位密码'; return }
		if (register && !registered.value) { error.value = '请先获取验证码'; return }
		if (space.demo && otp.value !== '268315') { error.value = '验证码不正确，请重新输入'; return }
		void run(async () => {
			if (register) {
				if (space.demo) space.preview('single')
				else {
					await auth.verifyEmail(email.value, otp.value)
					const name = username.value
					const secret = password.value
					try { await auth.loginPassword(name, secret) }
					catch (err) { go('login'); username.value = name; throw err }
				}
				if (invite.value) finish()
				else go('success')
			} else {
				if (!space.demo) await resetPassword(email.value, otp.value, password.value)
				go('done')
			}
		})
	}
	function fillExample() {
		if (space.demo && otp.value.length < 6) otp.value = '268315'
	}
	function verify() {
		if (wrong.value) { wrong.value = false; otp.value = ''; error.value = ''; return }
		if (otp.value.length !== 6) {
			if (space.demo) { otp.value = '268316'; wrong.value = true; error.value = '验证码不正确，请重新输入' }
			else error.value = '请输入 6 位验证码'
			return
		}
		void run(async () => {
			if (space.demo) {
				if (otp.value !== '268315') { wrong.value = true; error.value = '验证码不正确，请重新输入'; return }
				space.preview(invite.value ? 'single' : 'paired')
			} else {
				try { await auth.verifyEmail(email.value, otp.value) }
				catch (e) { wrong.value = e instanceof ApiError && e.code === 'INVALID_OTP'; throw e }
				const secret = password.value
				const name = username.value
				try { await auth.loginPassword(name, secret) }
				catch (err) { go('login'); username.value = name; throw err }
			}
			await completeLogin()
		})
	}
</script>

<style scoped>
	.auth-page { background: var(--page-glow); padding-bottom: max(30px,env(safe-area-inset-bottom)); }
	.preview { line-height: 22px; text-align: center; font-size: 12px; color: #405978; }
	.poster, .house, .verify .illustration, .reset .illustration { mask-image: linear-gradient(transparent,#000 10%,#000 87%,transparent); -webkit-mask-image: linear-gradient(transparent,#000 10%,#000 87%,transparent); }
	.poster { width: 100%; height: min(57.58vh,124.62vw,calc(100vh - 355px)); margin: 3px 0 10px; }
	.demo .poster { height: min(55vh,124.62vw,calc(100vh - 377px)); }
	.body { padding: 0 20px; }
	.invited { margin-bottom: clamp(16px,3vh,32px); }
	.welcome .pill { height: 51px; }
	.welcome .wechat { background: #07974b; margin-bottom: 13px; gap: 8px; }
	.body .switcher { gap: 5px; font-size: 15px; min-height: 44px; margin: 15px auto 11px; }
	.welcome .switcher { margin: 12px auto 9px; }
	.hero { height: 133px; margin-right: -20px; display: flex; justify-content: space-between; align-items: center; }
	.title { font-weight: 700; color: #141c2f; font-size: 28px; line-height: 40px; }
	.illustration { height: 128px; width: 160px; margin-top: 5px; }
	.verify .illustration, .reset .illustration { -webkit-mask-image: linear-gradient(transparent,#000 12%,#000 82%,transparent),linear-gradient(90deg,transparent,#000 20%); mask-image: linear-gradient(transparent,#000 12%,#000 82%,transparent),linear-gradient(90deg,transparent,#000 20%); mask-composite: intersect; -webkit-mask-composite: source-in; }
	.register .illustration { width: 137px; }
	.verify .illustration { width: 148px; }
	.fields { display: flex; flex-direction: column; gap: 19px; padding-top: 15px; }
	.register .fields { gap: 9px; padding-top: 1px; }
	.reset .fields { gap: 23px; padding-top: 30px; }
	.bind .fields { gap: 25px; padding-top: 31px; }
	.warning { min-height: 44px; gap: 8px; margin: 7px 0 31px; }
	.agree { margin-top: 17px; }
	.register .warning { margin: 0; }
	.reset .warning { margin: 8px 0 15px; }
	.hint { margin: 35px 0 0; }
	.bind .warning { margin: 20px 0; }
	.body .other { gap: 7px; margin: 60px 0 43px; height: 44px; }
	.welcome .wechat .wx-mark { width: 31px; height: 31px; filter: drop-shadow(0 1px 2px rgba(0,70,30,.32)); }
	.other::before, .other::after { content: ""; height: 1px; background: #e4e8ee; flex: 1; border: 0; position: static; transform: none; margin: 0 8px; }
	.lead { font-size: 17px; margin-top: 20px; font-weight: 600; }
	.summary { margin-top: 11px; color: #535967; }
	.digits { position: relative; gap: 10px; margin-top: 39px; }
	.digit { height: 61px; flex: 1; border-radius: 13px; background: #eaf0f8; font-size: 24px; font-weight: 600; }
	.digit.cursor { box-shadow: inset 0 0 0 1.5px var(--accent); }
	.invalid .digit { color: #e63646; background: #fff0f2; }
	.hidden-input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; }
	.resend { margin-top: 16px; gap: 6px; }
	.body .verify-button { margin-top: 36px; }
	.pale { opacity: .48; }
	.body .return { margin-top: clamp(36px,calc(100vh - 660px),196px); }
	.result { text-align: center; }
	.house { margin: 12px auto 41px; width: 100%; height: 266px; }
	.result .summary { margin: 21px 10px 0; }
	.result .pill { margin: clamp(32px,calc(100vh - 680px),164px) 20px 10px; }
	.tick { margin: 134px auto 50px; }
	.done .pill { margin-top: 98px; }
	.identity { gap: 14px; margin: 2px 0 14px; }
	.wx-art { width: 64px; height: 64px; flex: none; }
	.identity-copy { min-width: 0; padding-top: 8px; }
	.identity-title { font-size: 16px; font-weight: 600; line-height: 23px; }
	.identity .bind-link { min-height: 44px; margin-bottom: -6px; font-size: 14px; font-weight: 500; }
	.policy-list { margin-top: 4px; border-radius: 18px; background: #f5f6f8; padding: 0 15px; }
	.policy-list .policy-link { width: 100%; min-height: 53px; gap: 12px; font-size: 15px; font-weight: 500; text-align: left; }
	.policy-link + .policy-link { border-top: 1px solid #e7e9ee; }
	.message view { margin-top: 12px; }
	@media (max-width: 360px) { .title { font-size: 23px; } .illustration { max-width: 47%; } }
	@media (max-height: 740px) {
		.welcome .poster { height: min(50vh,112vw,max(240px,calc(100vh - 344px))); }
		.body .hero { height: 92px; }
		.body .other { margin: 20px 0 12px; }
		.house { height: 29vh; margin-bottom: 24px; }
		.hero .illustration { height: 90px; width: 115px; }
		.fields { padding-top: 4px; gap: 12px; }
		.body .switcher, .warning { margin: 5px auto; }
	}
</style>
