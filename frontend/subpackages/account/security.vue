<template>
	<view class="life security" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<hako-header class="nav" :title="titles[page]" intercept @back="previous" />
		<hako-skeleton v-if="!space.signedIn" layout="profile" label="正在读取账号" />
		<view v-else-if="page === 'main'" class="groups">
			<view v-for="(group,i) in groups" :key="i" class="panel">
				<button v-for="item in group" :key="item.name" class="entry row" hover-class="none" @click="open(item.target)">
					<image v-if="item.target === 'wechat'" class="wx-mark" src="/static/wechat.png" mode="aspectFit" aria-hidden="true" />
					<hako-icon v-else :name="item.icon" :color="item.color" :size="21" />
					<text class="fill">{{ item.name }}</text>
					<text class="muted ellipsis value">{{ item.value }}</text>
					<hako-icon name="next" :size="15" color="#71717a" />
				</button>
			</view>
			<button hover-class="none" class="panel center exit" @click="dialog = 'logout'">退出登录</button>
			<view v-if="feedback" class="center feedback">{{ feedback }}</view>
		</view>
		<view v-else-if="page === 'devices'" class="device-list">
			<hako-skeleton v-if="busy && !list.length" layout="profile" label="正在读取登录设备" />
			<template v-for="section in (reauth || busy && !list.length ? [] : sections)" :key="section.label">
				<view class="heading">{{ section.label }}</view>
				<view v-if="section.items.length" class="panel">
					<view v-for="item in section.items" :key="item.id" class="row entry">
						<hako-icon :name="item.name === 'iPad' ? 'tablet' : 'phone'" :color="theme.accent" :size="26" />
						<view class="fill">
							<view class="heading">{{ item.name }}</view>
							<view class="muted">{{ item.current ? '正在使用' : '上次登录 · ' + item.time }}</view>
						</view>
						<button hover-class="none" v-if="!item.current" class="touch remove" @click="selected = item; dialog = 'remove'">移除</button>
					</view>
				</view>
				<view v-if="!busy && !error && !section.items.length" class="center panel no-device">
					<hako-icon name="shield" :size="25" :color="theme.accent" />
					{{ section.label === '其他设备' ? '暂无其他登录设备' : '未识别当前设备' }}
				</view>
			</template>
			<view v-if="busy" class="notice">正在处理…</view>
			<view v-if="reauth" class="panel reauth">
				<view class="heading">请重新验证身份</view>
				<view class="muted">为保护账号安全，查看登录设备前需要重新登录。</view>
				<button hover-class="none" class="pill" @click="error = ''; dialog = 'logout'">重新登录</button>
			</view>
			<button hover-class="none" v-else-if="error && !dialog" class="center link" @click="devices">重新加载</button>
		</view>
		<view v-else class="form">
			<view class="lead">{{ page === 'email' ? '验证新邮箱' : '使用邮箱验证身份' }}</view>
			<view class="muted">{{ mask(email) || '未绑定邮箱' }}</view>
			<view class="fields">
				<form-field v-if="page === 'email'" label="新邮箱" placeholder="输入邮箱地址" icon="mail" v-model="address" :locked="busy" />
				<form-field :label="page === 'email' ? '新邮箱验证码' : '邮箱验证码'" placeholder="6 位验证码" icon="shield" v-model="otp" class="code-field" :locked="busy" :code="sendLabel" @send="send" />
				<form-field v-if="!email" label="账号" placeholder="设置账号名" icon="user" v-model="username" />
				<form-field v-if="page === 'password' || !email" label="新密码" placeholder="设置密码" icon="lock" v-model="password" />
				<form-field v-else-if="!space.demo" label="当前密码" placeholder="验证账号密码" icon="lock" v-model="password" :locked="busy" />
			</view>
			<view class="annotation">
				<text v-if="error" class="error">{{ error }}</text>
				<text v-else-if="!space.demo && page === 'email' && email" class="muted">换绑后所有设备将退出登录，账号和密码不变。</text>
				<text v-else-if="!space.demo && (page === 'password' || (page === 'email' && !email))" class="muted">{{ page === 'password' ? '密码至少 12 位，修改后所有设备需重新登录。' : '请设置至少 12 位密码，绑定后可用邮箱或账号登录。' }}</text>
			</view>
			<button hover-class="none" class="pill" :disabled="busy || otp.length !== 6 || (!space.demo && !password)" @click="submit">{{ busy ? '正在验证…' : '确认修改' }}</button>
		</view>
		<view v-if="error && !dialog && !reauth && (page === 'main' || page === 'devices')" class="notice error">{{ error }}</view>
		<hako-sheet v-if="dialog" :title="reauth ? '退出并重新登录？' : sheets[dialog]" @close="close">
			<template v-if="dialog === 'wechat'">
				<view class="row binding">
					<image class="wx-mark" src="/static/wechat.png" mode="aspectFit" aria-hidden="true" /><text class="fill">微信</text><text class="muted">{{ bound ? '已绑定' : '未绑定' }}</text>
				</view>
				<template v-if="bound && !space.demo">
					<view v-if="!email" class="message">请先绑定邮箱并设置密码，再从新微信登录此账号。</view>
					<template v-else>
						<view class="message">请在新微信中用账号密码登录。换绑到当前微信后，所有设备将退出登录，旧微信的待发提醒将取消。</view>
						<form-field label="当前密码" placeholder="验证账号密码" icon="lock" v-model="password" :locked="busy" />
					</template>
				</template>
			</template>
			<view v-else-if="dialog === 'remove'" class="message">下次在这台 {{ selected?.name }} 登录时，需要重新验证。</view>
			<view v-else class="message">{{ reauth ? '确认后将返回登录页。' : '下次使用时需要重新登录。' }}</view>
			<view v-if="error" class="error">{{ error }}</view>
			<button hover-class="none" v-if="dialog === 'wechat' && bound && !space.demo && !email" class="pill" @click="close(); open('email')">去绑定邮箱</button>
			<view v-else class="decisions">
				<button hover-class="none" class="pill cancel" :disabled="busy" @click="close">取消</button>
				<button hover-class="none" class="pill" :class="{ destructive: dialog !== 'wechat' }" :disabled="busy" @click="confirm">{{ dialog === 'wechat' ? (bound ? '更改绑定' : '绑定微信') : dialog === 'remove' ? '移除设备' : reauth ? '重新登录' : '退出登录' }}</button>
			</view>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { computed, onUnmounted, ref, watch } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import FormField from './form-field.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useSpace } from '@/stores/space'
	import { useAuthStore } from '@/stores/auth'
	import { ApiError } from '@/api/request'
	import { clearToken } from '@/utils/session'
	import { account, home, back } from '@/utils/navigation'
	import { loadDevices, requestReset, resetPassword, replaceEmail, replaceWechat, type Device } from '@/api/auth'
	import { mask, useForm, validEmail, validUser } from './forms'

	const { theme } = useTheme()
	const space = useSpace()
	const auth = useAuthStore()
	const { busy, error, run, countdown, sendLabel, seconds } = useForm()
	const email = computed(() => space.demo ? space.demoEmail : auth.user?.email || '')
	const name = computed(() => space.demo ? 'xiaoman' : auth.user?.username || '')
	const bound = computed(() => space.demo ? space.demoWechat : auth.user?.wechatBound)
	const titles = { main: '账号与安全', password: '修改密码', email: '更换邮箱', devices: '登录设备' }
	const sheets = { logout: '退出登录？', remove: '移除这台设备？', wechat: '微信绑定' }
	const page = ref<keyof typeof titles>('main')
	const dialog = ref<keyof typeof sheets | ''>('')
	const feedback = ref('')
	const address = ref('')
	const otp = ref('')
	const password = ref('')
	const username = ref('')
	const list = ref<Device[]>([])
	const reauth = ref(false)
	const selected = ref<Device>()
	let revoke: ((id: string) => Promise<void>) | undefined
	let leaving = false
	let notifyTimer: ReturnType<typeof setTimeout> | undefined
	onUnmounted(() => clearTimeout(notifyTimer))
	const sections = computed(() => [
		{ label: '当前设备', items: list.value.filter(d => d.current) },
		{ label: '其他设备', items: list.value.filter(d => !d.current) }
	])
	const groups = computed(() => [
		[
			{ name: '账号', icon: 'user', color: theme.value.accent, value: name.value || '未设置', target: 'copy' },
			{ name: '邮箱', icon: 'mail', color: '#f5932f', value: mask(email.value) || '未绑定', target: 'email' },
			{ name: '微信', value: bound.value ? '已绑定' : '未绑定', target: 'wechat' }
		],
		[
			{ name: '修改密码', icon: 'lock', color: theme.value.accent, value: '', target: 'password' },
			{ name: '登录设备', icon: 'phone', color: '#8763d6', value: '', target: 'devices' }
		]
	] as const)

	watch([() => auth.busy, () => space.signedIn], () => {
		if (!auth.busy && !space.signedIn && !leaving) account('login','',true)
	}, { immediate: true })

	onLoad(q => {
		if (q?.bind === 'failed') error.value = '账号登录成功，微信未绑定，请重新绑定'
	})

	function close() {
		if (!busy.value) { dialog.value = ''; error.value = ''; password.value = '' }
	}
	function previous() {
		if (busy.value) return
		if (dialog.value) return close()
		if (page.value === 'main') return back()
		page.value = 'main'
		list.value = []
		reauth.value = false
		revoke = undefined
		error.value = ''
		address.value = ''
		username.value = ''
		password.value = ''
		otp.value = ''
		countdown(0)
	}
	function notify(text: string) {
		feedback.value = text
		clearTimeout(notifyTimer)
		notifyTimer = setTimeout(() => { feedback.value = '' }, 2300)
	}
	function open(target: 'copy' | 'email' | 'wechat' | 'password' | 'devices') {
		error.value = ''
		if (target === 'copy') {
			if (!name.value) { error.value = '请先绑定邮箱并设置账号'; return }
			uni.setClipboardData({ data: name.value, success: () => notify('账号已复制'), fail: () => { error.value = '无法复制账号' } })
		} else if (target === 'wechat') dialog.value = 'wechat'
		else if (target === 'devices') devices()
		else {
			page.value = email.value ? target : 'email'
			if (space.demo) { address.value = 'man@example.com'; password.value = 'Hako-preview' }
		}
	}
	function devices() {
		page.value = 'devices'
		return run(async () => {
			if (space.demo) {
				list.value = [{ id: 'phone', name: 'iPhone', current: true, time: '' }]
				if (space.demoTablet) list.value.push({ id: 'tablet', name: 'iPad', current: false, time: '昨天 20:30' })
			} else {
				const result = await loadDevices().catch(e => {
					reauth.value = e instanceof ApiError && e.code === 'SESSION_NOT_FRESH'
					throw e
				})
				list.value = result.devices
				revoke = result.revoke
			}
		})
	}
	function send() {
		if (seconds.value) return
		void run(async () => {
			address.value = address.value.trim()
			if (page.value === 'email' && !validEmail(address.value)) { error.value = '请输入正确的邮箱地址'; return }
			if (space.demo) otp.value = '268315'
			else if (page.value === 'password') await requestReset(email.value)
			else await auth.requestEmailBinding(address.value)
			countdown()
		})
	}
	function changed() {
		leaving = true
		password.value = ''
		otp.value = ''
		clearToken()
		uni.reLaunch({ url: '/subpackages/account/login', success: () => {
			uni.showToast({ icon: 'none', title: '换绑成功，请重新登录' })
		} })
	}
	function submit() {
		void run(async () => {
			const changing = page.value === 'email'
			if (!/^\d{6}$/.test(otp.value) || (changing && !validEmail(address.value))) {
				error.value = '请先完成填写与验证'
				return
			}
			if ((!changing || !email.value) && password.value.length < 12) { error.value = '请设置至少 12 位密码'; return }
			if (space.demo) {
				if (otp.value !== '268315') { error.value = '验证码不正确，请重新输入'; return }
				if (changing) space.demoEmail = address.value
			} else if (changing) {
				if (email.value) {
					await replaceEmail(address.value, otp.value, password.value)
					return changed()
				}
				if (!validUser(username.value)) { error.value = '账号为 3–32 位字母、数字、下划线或点'; return }
				await auth.bindEmail({ username: username.value, password: password.value, email: address.value, otp: otp.value })
			} else {
				await resetPassword(email.value, otp.value, password.value)
				leaving = true
				clearToken()
				uni.reLaunch({ url: '/subpackages/account/login?reset=done' })
				return
			}
			password.value = ''
			otp.value = ''
			countdown(0)
			page.value = 'main'
			notify(changing ? '邮箱已绑定' : '密码已修改')
		})
	}
	function confirm() {
		void run(async () => {
			if (dialog.value === 'logout') {
				leaving = true
				if (space.demo) space.preview('guest')
				else {
					try { await auth.logout() }
					catch { uni.showToast({ icon: 'none', title: '本机已退出，服务端未确认' }) }
				}
				if (reauth.value) uni.reLaunch({ url: '/subpackages/account/login' })
				else home()
			} else if (dialog.value === 'remove' && selected.value) {
				const id = selected.value.id
				if (space.demo) space.demoTablet = false
				else if (revoke) await revoke(id)
				else return
				list.value = list.value.filter(item => item.id !== id)
				selected.value = undefined
			} else if (dialog.value === 'wechat') {
				if (space.demo) space.demoWechat = !bound.value
				else {
					// #ifdef H5
					error.value = '请在微信小程序中绑定微信'
					return
					// #endif
					// #ifdef MP-WEIXIN
					if (bound.value) {
						if (!password.value) { error.value = '请输入当前账号密码'; return }
						await replaceWechat(password.value)
						return changed()
					}
					await auth.bindWechat()
					// #endif
				}
			}
			dialog.value = ''
		})
	}

	usePullRefresh(async () => {
		if (page.value === 'devices' && !busy.value) await devices()
		else if (page.value === 'main' && !busy.value && space.signedIn && !space.demo) await auth.restore().catch(() => {})
	})
</script>

<style scoped>
	.security { background: var(--page-glow); }
	.reauth { padding: 24px 18px; text-align: center; }
	.reauth .muted { margin: 12px 0 22px; }
	.groups { padding: 26px 16px; }
	.groups .entry { box-sizing: border-box; }
	.value { max-width: 52%; }
	.groups .panel + .panel { margin-top: 22px; }
	.groups .exit { height: 53px; border-radius: 27px; color: #ef444e; font-size: 16px; font-weight: 600; }
	.groups .panel + .exit { margin-top: 34px; }
	.feedback { width: max-content; max-width: calc(100% - 32px); box-sizing: border-box; margin: 32px auto; padding: 12px 22px; border-radius: 24px; color: white; background: #18181bd9; animation: hako-toast-up 180ms var(--out); }
	.binding { margin: 0 0 8px; height: 48px; gap: 10px; }
	.groups .wx-mark { margin: 0 -2px; }
	.device-list { padding: 25px 16px; }
	.device-list .panel { margin: 16px 0 39px; }
	.device-list .no-device { padding: 26px 0; gap: 10px; color: #505970; }
	.device-list .entry { height: 85px; }
	.device-list .muted { margin-top: 5px; font-size: 13px; }
	.device-list .remove { color: #ef444e; text-align: right; }
	.form { padding: 49px 20px calc(32px + env(safe-area-inset-bottom)); }
	.lead { font-size: 22px; font-weight: 600; margin-bottom: 15px; }
	.fields { display: flex; flex-direction: column; gap: 19px; margin-top: 31px; }
	.fields :deep(.box) { background: white; }
	.annotation { min-height: 84px; padding-top: 16px; }
</style>
