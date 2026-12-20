<template>
	<view class="life couple" :class="page" :style="{ '--accent': theme.accent }">
		<hako-header :title="titles[page]" intercept @back="previous" />
		<view v-if="space.failed" class="space-unavailable">
			<image class="house" :src="artwork + 'account/invite.jpg'" mode="aspectFit" />
			<view class="headline">双人空间加载失败</view>
			<view class="subtitle">检查网络连接后再试试。</view>
			<button class="pill" hover-class="none" @click="space.refresh()">重新加载</button>
		</view>
		<hako-skeleton v-else-if="!space.signedIn || space.pair === undefined" layout="profile" label="正在读取空间" />
		<template v-else-if="page === 'invite'">
			<image class="house" :src="artwork + 'account/invite.jpg'" mode="aspectFit" />
			<view class="headline">一起用 Hako</view>
			<view class="subtitle">一起选菜，记录两个人的日常</view>
			<view class="panel ticket">
				<view>我的邀请码</view>
				<button hover-class="none" v-if="space.invitation && !expired" aria-label="复制邀请码" class="center code" @click="copy">
					{{ space.invitation.code }}<view class="copy"><hako-icon name="copy" color="#535967" /></view>
				</button>
				<button hover-class="none" v-else class="center generate accent" :disabled="busy" @click="generate">{{ busy ? '正在生成…' : expired ? '已过期，重新生成' : '生成邀请码' }}</button>
				<view class="tip" :class="{ accent: copied }">{{ copied ? '邀请码已复制' : expired ? '邀请码已过期' : space.invitation ? '24 小时内有效' : '生成后 24 小时内有效' }}</view>
			</view>
			<view class="notice" :class="{ error: error && !sheet }">{{ sheet ? '' : error || feedback }}</view>
			<view class="invite-actions">
				<button class="pill" hover-class="none" :disabled="busy" @click="share"><image class="wx-mark" src="/static/wechat.png" mode="aspectFit" aria-hidden="true" />发给微信好友</button>
				<button hover-class="none" class="center link" @click="inputCode">输入对方的邀请码</button>
			</view>
		</template>
		<template v-else-if="page === 'join' && candidate">
			<view class="center faces">
				<image class="avatar" mode="aspectFill" :src="candidate.inviter.avatarUrl || '/static/life/yu.jpg'" />
				<image class="avatar second" mode="aspectFill" :src="dinner.avatar" />
				<image class="heart" src="/static/life/heart.png" />
			</view>
			<view class="headline ellipsis">{{ candidate.inviter.nickname }}邀请你加入</view>
			<view class="subtitle">请先确认对方身份和共享范围</view>
			<view class="panel features">
				<view v-for="item in features" :key="item.title" class="entry row">
					<view class="center tile"><hako-icon :name="item.icon" :size="29" /></view>
					<view class="fill"><view class="heading">{{ item.title }}</view><view class="muted">{{ item.description }}</view></view>
				</view>
			</view>
			<view class="notice error">{{ error }}</view>
			<view class="invite-actions">
				<button hover-class="none" class="pill" :disabled="busy" @click="accept">接受邀请</button>
				<button hover-class="none" class="link center" :disabled="busy" @click="home()">暂不加入</button>
			</view>
		</template>
		<template v-else-if="space.pair">
			<template v-if="page === 'paired'">
				<view class="center faces">
					<image class="avatar" :src="dinner.avatar" mode="aspectFill" />
					<image class="avatar second" :src="space.partnerAvatar" mode="aspectFill" />
					<image class="heart" src="/static/life/heart.png" />
				</view>
				<view class="center names"><text class="ellipsis">{{ dinner.me }}</text><text class="muted">和</text><text class="ellipsis">{{ dinner.partner }}</text></view>
				<view v-if="space.pair.anniversary" class="center days">在一起<text class="accent">{{ space.pair.daysTogether }}</text>天</view>
				<button hover-class="none" v-else class="center days accent" @click="open('date')">设置恋爱纪念日</button>
				<image class="scenery" :src="artwork + 'account/space.jpg'" mode="aspectFill" />
			</template>
			<view class="panel details">
				<button hover-class="none" class="row entry" @click="open('date')"><hako-icon name="calendar" :color="theme.accent" /><text class="fill">恋爱纪念日</text><text class="muted">{{ date || '未设置' }}</text><hako-icon name="next" :size="15" /></button>
				<button hover-class="none" class="row entry" @click="open('alias')"><hako-icon name="heart" color="#f06482" /><text class="fill">对方的称呼</text><text class="muted alias ellipsis">{{ dinner.partner }}</text><hako-icon name="next" :size="15" /></button>
				<button hover-class="none" v-if="page === 'paired'" class="row entry" @click="page = 'settings'"><hako-icon name="settings" /><text class="fill">空间设置</text><hako-icon name="next" :size="15" /></button>
			</view>
			<template v-if="page === 'settings'">
				<view class="panel options">
					<button hover-class="none" v-for="item in options" :key="item.key" class="between entry" role="switch" :aria-checked="space.pair.settings[item.key]"
						:disabled="busy" @click="change({ [item.key]: !space.pair.settings[item.key] })">
						{{ item.title }}<view class="toggle" :class="{ on: space.pair.settings[item.key] }"><view /></view>
					</button>
				</view>
				<view class="notice">关闭后不再共享个人口味。写在菜单里的本次口味仍然对双方可见。</view>
				<button hover-class="none" class="panel center remove" @click="open('remove')">解除关联</button>
			</template>
			<view v-if="!sheet" class="error notice">{{ error }}</view>
		</template>
		<hako-editor class="editor" v-if="sheet === 'date' || sheet === 'alias'" :title="sheets[sheet]" :date="sheet === 'date'"
			:initial="sheet === 'date' ? dinner.anniversary : dinner.partner" :suggestions="space.demo ? suggestions[sheet] : []" :error="error"
			:busy="busy" @close="close" @confirm="edit" />
		<hako-sheet v-else-if="sheet" :title="sheets[sheet]" @close="close">
			<template v-if="sheet === 'share'">
				<view class="row card">
					<image :src="artwork + 'account/share.jpg'" mode="aspectFill" />
					<view class="heading">一起用 Hako<view class="muted">邀请码　{{ space.invitation?.code }}</view></view>
				</view>
				<view class="center message">通过微信发送这张邀请卡片</view>
			</template>
			<template v-if="sheet === 'input'">
				<input v-model="code" class="code-input" placeholder="输入 6 位邀请码" type="number" :maxlength="6" :disabled="busy" />
				<view class="between tools"><button hover-class="none" class="link" @click="paste">粘贴邀请码</button><button hover-class="none" class="link" :disabled="!code" @click="code = ''">清空</button></view>
			</template>
			<view v-if="sheet === 'invalid'" class="message">请核对 6 位邀请码，或请对方重新邀请。</view>
			<view v-if="sheet === 'remove'" class="message">解除后，你们都无法再查看或编辑原空间的菜单、相册、账本和其他共同内容。<view>原空间会被归档。即使重新配对，也不会恢复旧空间。双方的个人账号仍可使用。</view></view>
			<view v-if="error" class="error">{{ error }}</view>
			<view class="decisions">
				<button hover-class="none" v-if="sheet !== 'invalid'" class="pill cancel" :disabled="busy" @click="close">取消</button>
				<button hover-class="none" v-if="sheet === 'share' && nativeShare && !space.demo" class="pill" open-type="share" @click="close">分享给好友</button>
				<button hover-class="none" v-else class="pill" :class="{ destructive: sheet === 'remove' }" :disabled="busy || (sheet === 'input' && code.length !== 6)" @click="confirm">{{ labels[sheet] }}</button>
			</view>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { computed, onUnmounted, ref, watch } from 'vue'
	import { onLoad, onShareAppMessage, onShow, onHide } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoEditor from '@/components/hako-editor/hako-editor.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useSpace } from '@/stores/space'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import { useDinner } from '@/stores/dinner'
	import { useAuthStore } from '@/stores/auth'
	import { ApiError } from '@/api/request'
	import * as api from '@/api/couples'
	import { account, back, home } from '@/utils/navigation'
	import { useForm } from './forms'

	const { theme } = useTheme()
	const auth = useAuthStore()
	const dinner = useDinner()
	const space = useSpace()
	const { busy, error, run } = useForm()
	useSpaceSync('space')
	const titles = { invite: '邀请另一半', join: '加入双人空间', paired: '我们的空间', settings: '空间设置' }
	const sheets = { date: '恋爱纪念日', alias: '对方的称呼', share: '邀请另一半', input: '输入对方的邀请码', invalid: '邀请码无效或已过期', remove: '解除双人空间关联？' }
	const labels = { share: '分享给好友', input: '下一步', invalid: '重新输入', remove: '解除关联' }
	const suggestions = { date: ['2025-06-01','2025-05-20','2025-07-18'], alias: ['阿屿','大厨','小海'] }
	const options = [{ title: '对方可见我的口味', key: 'shareTaste' }] as const
	const features = [
		{ title: '双人厨房', icon: 'pot', description: '共享菜单、当餐口味和买菜清单' },
		{ title: '日常与账本', icon: 'wallet', description: '双方可看已发布的日常、共同相册、已入账的共同账单和保留的凭证' },
		{ title: '纪念日与旅行', icon: 'calendar', description: '共享共同纪念日和双人行程，个人行程不会自动分享' }
	] as const
	const page = ref<keyof typeof titles>('invite')
	const sheet = ref<keyof typeof sheets | ''>('')
	const date = computed(() => dinner.anniversary.replace(/-/g,'.'))
	const candidate = ref<Awaited<ReturnType<typeof api.preview>>>()
	const code = ref('')
	const copied = ref(false)
	const feedback = ref('')
	const now = ref(Date.now())
	const expired = computed(() => Boolean(space.invitation && Date.parse(space.invitation.expiresAt) <= now.value))
	let visible = false
	let checking = false
	let nextCheck = 0
	const timer = setInterval(async () => {
		if (!visible) return
		now.value = Date.now()
		if (space.demo || page.value !== 'invite' || !space.invitation || expired.value ||
			busy.value || checking || now.value < nextCheck) return
		checking = true
		nextCheck = now.value + 5000
		try { await space.refresh() }
		finally { checking = false }
	}, 1000)
	onUnmounted(() => clearInterval(timer))
	let nativeShare = false
	// #ifdef MP-WEIXIN
	nativeShare = true
	// #endif
	let incoming = ''
	let shown = false

	onShareAppMessage(() => {
		const token = space.invitation?.code
		if (!token || expired.value || space.demo || page.value !== 'invite') return { title: 'Hako', path: '/pages/index/index' }
		return { title: '一起用 Hako', path: '/subpackages/account/space?code=' + token, imageUrl: artwork + 'account/share.jpg' }
	})
	onLoad(q => {
		if (q?.code && /^\d{6}$/.test(q.code)) incoming = q.code
		watch([() => auth.busy, () => space.signedIn, () => space.pair?.id, () => space.pair === null], () => {
			if (auth.busy) return
			if (!space.signedIn) { account('login', incoming ? 'code=' + incoming : '', true); return }
			if (space.pair) {
				page.value = 'paired'
				sheet.value = ''
				if (incoming) error.value = '你已经关联了双人空间'
				incoming = ''
			} else if (space.pair === null) {
				page.value = 'invite'
				sheet.value = ''
				if (incoming) { code.value = incoming; incoming = ''; checkCode() }
				else if (space.demo && !space.invitation) void generate()
			}
		}, { immediate: true })
	})
	onHide(() => { visible = false })
	onShow(() => {
		visible = true
		nextCheck = Date.now() + 5000
		now.value = Date.now()
		if ((shown || space.failed || space.pair !== undefined) && !busy.value && !dinner.scope) void space.refresh()
		shown = true
	})

	function open(name: keyof typeof sheets) {
		error.value = ''
		sheet.value = name
	}
	function close() {
		if (!busy.value) { sheet.value = ''; error.value = '' }
	}
	function previous() {
		if (busy.value) return
		if (sheet.value) close()
		else if (page.value === 'settings') page.value = 'paired'
		else if (page.value === 'join') page.value = 'invite'
		else back()
	}
	function generate() {
		return run(async () => {
			space.invitation = space.demo
				? { invitationId: 'preview', code: '368251', expiresAt: new Date(Date.now() + 86400000).toISOString() }
				: await api.invite()
			copied.value = false
		})
	}
	function copy() {
		if (!space.invitation || expired.value) return
		uni.setClipboardData({
			data: space.invitation.code,
			success() { copied.value = true; setTimeout(() => { copied.value = false }, 2400) },
			fail() { error.value = '复制失败，请手动输入' }
		})
	}
	async function share() {
		if (!space.invitation || expired.value) await generate()
		if (space.invitation && !expired.value) open('share')
	}
	function inputCode() {
		code.value = ''
		open('input')
	}
	function paste() {
		if (space.demo) { code.value = '368251'; return }
		uni.getClipboardData({
			success({ data }) {
				const match = data.match(/(?:^|\D)(\d{6})(?!\d)/)
				if (match) { code.value = match[1]; error.value = '' }
				else error.value = '剪贴板中没有 6 位邀请码'
			},
			fail() { error.value = '无法读取剪贴板，请手动输入' }
		})
	}
	function checkCode() {
		if (!/^\d{6}$/.test(code.value) || (space.demo && code.value !== '368251')) { open('invalid'); return }
		void run(async () => {
			try {
				candidate.value = space.demo ? { invitationId: 'preview', inviter: { nickname: '阿屿', avatarUrl: null } } : await api.preview(code.value)
				page.value = 'join'
				sheet.value = ''
			} catch (e) {
				if (e instanceof ApiError && e.code === 'invitation_invalid') open('invalid')
				else throw e
			}
		})
	}
	function accept() {
		const preview = candidate.value
		if (!preview) return
		void run(async () => {
			if (space.demo) { space.preview('paired'); return }
			try { space.update(await api.accept(code.value, preview.invitationId)) }
			catch (e) {
				await space.refresh()
				if (space.pair) return
				page.value = 'invite'
				if (e instanceof ApiError && e.code === 'invitation_invalid') open('invalid')
				else throw e
			}
		})
	}
	function confirm() {
		if (sheet.value === 'invalid') return inputCode()
		if (sheet.value === 'input') return checkCode()
		if (sheet.value === 'share') {
			if (space.demo) feedback.value = '已分享邀请卡片'
			else { copy(); feedback.value = '请将邀请码发给微信好友' }
			close()
		} else if (sheet.value === 'remove') {
			void save(async id => {
				if (!space.demo) await api.unlink(id)
				space.update(null)
				home()
			})
		}
	}
	function save(action: (id: string) => Promise<void>) {
		const id = space.pair?.id
		if (!id) return
		return run(async () => {
			try {
				await action(id)
				sheet.value = ''
			} catch (e) {
				if (e instanceof ApiError && e.code === 'couple_not_found') await space.refresh()
				throw e
			}
		})
	}
	function change(settings: Partial<api.Settings>) {
		void save(async id => {
			const pair = space.pair!
			space.update(space.demo ? { ...pair, settings: { ...pair.settings, ...settings } } : await api.settings(id, settings))
		})
	}
	function edit(value: string) {
		if (sheet.value === 'alias') return change({ partnerAlias: value })
		void save(async id => {
			const daysTogether = Math.floor((Date.now() + 8 * 3600000) / 86400000) - Date.parse(value) / 86400000 + 1
			space.update(space.demo ? { ...space.pair!, anniversary: value, daysTogether } : await api.anniversary(id, value))
		})
	}

	usePullRefresh(async () => {
		if (space.signedIn && !space.demo) await space.refresh()
	})
</script>

<style scoped>
	.couple { background: var(--page-glow); padding-bottom: max(42px,env(safe-area-inset-bottom)); }
	.house { width: 100%; height: min(32vh,268px); margin: 8px 0 10px; mask-image: linear-gradient(transparent,#000 15%,#000 88%,transparent); }
	.headline { padding: 0 14px; font-size: 28px; font-weight: 700; text-align: center; line-height: 40px; }
	.subtitle { color: #535967; margin-top: 9px; font-size: 16px; text-align: center; }
	.space-unavailable .headline { font-size: 22px; line-height: 32px; }
	.space-unavailable .subtitle { font-size: 14px; }
	.space-unavailable .pill { width: 168px; margin: 24px auto; }
	.couple .ticket { margin: 23px 16px 0; background: #ffffffb5; padding: 17px 24px 0; height: 149px; box-sizing: border-box; color: #535967; }
	.ticket .code, .ticket .generate { height: 59px; position: relative; }
	.ticket .code { font-weight: 700; font-size: 30px; color: #131621; letter-spacing: 9px; padding-left: 9px; }
	.copy { position: absolute; right: 6px; }
	.tip { font-size: 13px; text-align: center; border-top: 1px solid #e2e6ef; line-height: 49px; }
	.notice { height: 30px; line-height: 30px; }
	.invite-actions { padding: 0 20px; }
	.invite-actions .link { margin-top: 10px; font-size: 16px; }
	.faces { position: relative; margin: 28px 0 17px; }
	.faces .avatar { width: 116px; height: 116px; border-width: 3px; box-shadow: 0 4px 11px #466e9821; }
	.second { margin-left: -9px; }
	.faces .heart { position: absolute; width: 35px; height: 29px; }
	.join .faces { margin: 16px 0; }
	.join .avatar { width: min(25vw,108px); height: min(25vw,108px); }
	.join .second { margin-left: -5px; }
	.join .features { margin: 22px 16px 12px; }
	.features .entry { height: auto; min-height: 82px; padding: 13px 0; box-sizing: border-box; }
	.tile { flex: none; width: 44px; height: 44px; background: var(--tint); border-radius: 14px; }
	.features .muted, .card .muted { margin-top: 6px; }
	.names { gap: 20px; font-weight: 600; font-size: 17px; padding: 0 20px; }
	.couple .days { gap: 10px; height: 63px; font-size: 24px; font-weight: 600; }
	.days text { font-weight: 700; font-size: 39px; }
	.scenery {
		width: 100%; height: 204px;
		-webkit-mask-image: linear-gradient(transparent, #000 19%, #000 75%, transparent);
		mask-image: linear-gradient(transparent, #000 19%, #000 75%, transparent);
	}
	.couple .panel { margin-left: 16px; margin-right: 16px; }
	.details { margin-top: 8px; }
	.alias { max-width: 42%; }
	.settings .details { margin-top: 22px; }
	.settings .notice { margin: 10px 22px 0; line-height: 1.6; }
	.options { margin-top: 20px; }
	.options .entry { height: 61px; }
	.toggle { width: 49px; height: 30px; border-radius: 16px; background: #d6d9e1; padding: 2px; box-sizing: border-box; }
	.toggle view { width: 26px; height: 26px; border-radius: 50%; background: white; box-shadow: 0 2px 4px #0002; }
	.toggle.on { background: var(--accent); }
	.on view { transform: translateX(19px); }
	.settings .remove { height: 53px; border-radius: 28px; color: #ef444e; margin-top: 44px; font-size: 16px; font-weight: 600; }
	.card { gap: 18px; padding: 12px; border-radius: 18px; margin-bottom: 20px; background: #edf4ff; }
	.card image { width: 111px; height: 100px; border-radius: 13px; }
	.code-input { background: #eef2f8; text-align: center; font-size: 20px; height: 63px; border-radius: 16px; }
	.tools { margin: 28px 0 67px; }
	.message view { margin-top: 9px; }
	@media (max-height: 730px) {
		.house { height: 25vh; }
		.scenery { height: 23vh; }
		.invite-actions .link { margin-top: 4px; }
	}
</style>
