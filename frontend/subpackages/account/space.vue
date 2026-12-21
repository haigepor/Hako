<template>
	<view class="life couple" :class="page" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<hako-header :title="page === 'paired' && justPaired ? '配对成功' : titles[page]" intercept @back="previous" />
		<view v-if="space.failed" class="space-unavailable">
			<image class="house" :src="pictures.invite" mode="aspectFit" />
			<view class="headline">双人空间加载失败</view>
			<view class="subtitle">检查网络连接后再试试。</view>
			<button class="pill" hover-class="none" @click="space.refresh()">重新加载</button>
		</view>
		<hako-skeleton v-else-if="!space.signedIn || space.pair === undefined" layout="profile" label="正在读取空间" />
		<template v-else-if="page === 'invite'">
			<view class="invitation">
				<view class="headline">{{ expired ? '邀请码已过期' : space.waiting ? '等另一半加入' : '开启双人空间' }}</view>
				<view class="subtitle">{{ expired ? '生成新邀请码，再发给另一半吧' : space.waiting ? '对方接受邀请后，这里会自动更新' : '一起选菜、计划旅行，记下两个人的日常' }}</view>
				<view class="scene" aria-hidden="true">
					<image class="cottage" :src="pictures.invite" mode="aspectFit" />
				</view>
				<view class="panel ticket">
					<view v-if="space.invitation && !expired" class="ticket-body">
						<view class="between ticket-head">
							<text>我的邀请码</text>
							<view class="row validity"><hako-icon name="time" :size="15" color="#697488" />{{ validity }}</view>
						</view>
						<button class="between code" hover-class="pressed" :aria-label="'复制邀请码 ' + space.invitation.code" @click="copy()">
							<text class="digits">{{ space.invitation.code }}</text>
							<view class="copy center soft">
								<hako-icon :name="copied ? 'check' : 'copy'" :color="theme.accent" :size="17" />{{ copied ? '已复制' : '复制' }}
							</view>
						</button>
					</view>
					<button v-else class="center ticket-body generate" hover-class="pressed" :disabled="busy" @click="generate">
						<view class="row accent"><hako-icon name="add" :color="theme.accent" :size="20" />{{ busy ? '正在生成…' : expired ? '重新生成邀请码' : '生成邀请码' }}</view>
						<text class="validity">生成后 24 小时内有效</text>
					</button>
					<view class="perforation" aria-hidden="true" />
					<button class="pill send" hover-class="pressed" :disabled="busy" @click="share">
						<image class="wx-mark" src="/static/wechat.png" mode="aspectFit" aria-hidden="true" />发给微信好友
					</button>
				</view>
				<view v-if="!sheet && (error || feedback)" class="notice" :class="{ error }">{{ error || feedback }}</view>
				<button class="center enter-code" hover-class="pressed" @click="inputCode">
					输入对方的邀请码<hako-icon name="next" :size="15" color="#59657a" />
				</button>
			</view>
		</template>
		<template v-else-if="page === 'join'">
			<template v-if="candidate">
				<invitation-letter :inviter="candidate.inviter">
					<button class="scope center" hover-class="pressed" @click="open('scope')">
						<hako-icon name="shield" :color="theme.accent" :size="17" />加入后会共享什么？<hako-icon name="next" :color="theme.accent" :size="14" />
					</button>
				</invitation-letter>
				<view class="invite-actions">
					<view v-if="error" class="notice error">{{ error }}</view>
					<button hover-class="pressed" class="pill" :disabled="busy" @click="accept">
						<hako-icon name="heart" :size="20" color="#fff" />{{ busy ? '正在加入…' : '接受邀请' }}
					</button>
					<button hover-class="pressed" class="link center" :disabled="busy" @click="home()">暂不加入</button>
				</view>
			</template>
			<hako-skeleton v-else-if="busy && !sheet" layout="profile" label="正在查看邀请" />
			<view v-else class="space-unavailable">
				<image class="house" :src="pictures.invite" mode="aspectFit" />
				<view class="headline">{{ invalid ? '邀请已失效' : '暂时无法查看邀请' }}</view>
				<view class="subtitle">{{ invalid ? '请对方重新发一份邀请，或输入新的邀请码。' : error }}</view>
				<button class="pill" hover-class="pressed" @click="invalid ? inputCode() : checkCode()">{{ invalid ? '输入新邀请码' : '重新加载' }}</button>
				<button class="link center" hover-class="pressed" @click="home()">返回首页</button>
			</view>
		</template>
		<template v-else-if="space.pair">
			<view v-if="page === 'paired'" class="panel keepsake">
				<view class="dinner-scene">
					<image :src="artwork + 'account/paired-dinner.webp'" mode="aspectFit" aria-hidden="true" />
				</view>
				<view class="center partners">
					<view class="person">
						<image class="avatar" :src="dinner.avatar" mode="aspectFill" />
						<view class="ellipsis">{{ dinner.me }}</view>
					</view>
					<view class="center bond" aria-hidden="true"><hako-icon name="heartOn" color="#e96a63" :size="22" /></view>
					<view class="person">
						<image class="avatar" :src="space.partnerAvatar" mode="aspectFill" />
						<view class="ellipsis">{{ dinner.partner }}</view>
					</view>
				</view>
				<view v-if="justPaired || !space.pair.anniversary" class="wish">往后，餐桌上多一双筷子</view>
				<view v-if="space.pair.anniversary" class="center days" :class="{ compact: justPaired }">
					在一起<text>{{ space.pair.daysTogether }}</text>天
				</view>
			</view>
			<view v-if="error && !sheet" class="error notice">{{ error }}</view>
			<view v-if="page === 'paired'" class="cook">
				<button hover-class="pressed" class="pill" @click="kitchen('choose')">
					<hako-icon name="pot" color="#fff" :size="20" />一起选菜
				</button>
			</view>
			<view class="panel details">
				<button hover-class="pressed" class="row entry" @click="open('date')"><hako-icon name="calendar" :color="theme.accent" /><text class="fill">恋爱纪念日</text><text :class="date ? 'muted' : 'accent'">{{ date || '设置日期' }}</text><hako-icon name="next" :size="15" color="#9299a4" /></button>
				<button hover-class="pressed" class="row entry" @click="open('alias')"><hako-icon name="heart" color="#e96a63" /><text class="fill">对方的称呼</text><text class="muted alias ellipsis">{{ dinner.partner }}</text><hako-icon name="next" :size="15" color="#9299a4" /></button>
				<button hover-class="pressed" v-if="page === 'paired'" class="row entry" @click="page = 'settings'"><hako-icon name="settings" color="#626b79" /><text class="fill">空间设置</text><hako-icon name="next" :size="15" color="#9299a4" /></button>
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
		</template>
		<hako-editor class="editor" v-if="sheet === 'date' || sheet === 'alias'" :title="sheets[sheet]" :date="sheet === 'date'"
			:initial="sheet === 'date' ? dinner.anniversary : dinner.partner" :suggestions="space.demo ? suggestions[sheet] : []" :error="error"
			:busy="busy" @close="close" @confirm="edit" />
		<hako-sheet v-else-if="sheet === 'scope'" :title="sheets.scope" @close="close">
			<view v-for="item in features" :key="item.title" class="feature row">
				<hako-icon :name="item.icon" :color="theme.accent" :size="22" />
				<view class="fill"><view class="heading">{{ item.title }}</view><view class="muted">{{ item.description }}</view></view>
			</view>
			<view class="private muted">日常草稿、待核对账单和个人行程不会自动共享。个人口味档案默认仅自己可见，可在空间设置里更改。</view>
		</hako-sheet>
		<hako-sheet v-else-if="sheet === 'share'" :title="sheets.share" @close="close">
			<invitation-poster v-if="space.invitation && !expired" :key="space.invitation.invitationId"
				:code="space.invitation.code" :expires-at="space.invitation.expiresAt" :native-share="nativeShare">
				<button v-if="nativeShare && !space.demo" class="pill" hover-class="pressed" open-type="share" @click="close">
					<hako-icon name="plane" color="#fff" :size="18" />发给微信好友
				</button>
				<button v-else class="pill" hover-class="pressed" @click="confirm">
					<hako-icon :name="space.demo ? 'plane' : 'copy'" color="#fff" :size="18" />{{ space.demo ? '发给微信好友' : '复制邀请码' }}
				</button>
			</invitation-poster>
			<view v-else class="renew">
				<view class="notice">邀请码已过期，请生成新的邀请海报。</view>
				<button class="pill" hover-class="pressed" :disabled="busy" @click="share">{{ busy ? '正在生成…' : '重新生成' }}</button>
			</view>
			<view v-if="error" class="error notice">{{ error }}</view>
		</hako-sheet>
		<hako-sheet v-else-if="sheet" :title="sheets[sheet]" @close="close">
			<template v-if="sheet === 'input'">
				<input v-model="code" class="code-input" placeholder="输入 6 位邀请码" type="number" :maxlength="6" :disabled="busy" />
				<view class="between tools"><button hover-class="none" class="link" @click="paste">粘贴邀请码</button><button hover-class="none" class="link" :disabled="!code" @click="code = ''">清空</button></view>
			</template>
			<view v-if="sheet === 'invalid'" class="message">请核对 6 位邀请码，或请对方重新邀请。</view>
			<view v-if="sheet === 'remove'" class="message">解除后，你们都无法再查看或编辑原空间的菜单、相册、账本和其他共同内容。<view>原空间会被归档。即使重新配对，也不会恢复旧空间。双方的个人账号仍可使用。</view></view>
			<view v-if="error" class="error">{{ error }}</view>
			<view class="decisions">
				<button hover-class="none" v-if="sheet !== 'invalid'" class="pill cancel" :disabled="busy" @click="close">取消</button>
				<button hover-class="none" class="pill" :class="{ destructive: sheet === 'remove' }" :disabled="busy || (sheet === 'input' && code.length !== 6)" @click="confirm">{{ labels[sheet] }}</button>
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
	import { account, back, home, kitchen } from '@/utils/navigation'
	import { useForm } from './forms'
	import { shareCard } from './invitation'
	import InvitationLetter from './invitation-letter.vue'
	import InvitationPoster from './invitation-poster.vue'

	const pictures = { invite: artwork + 'account/invite.jpg' }
	const { theme } = useTheme()
	const auth = useAuthStore()
	const dinner = useDinner()
	const space = useSpace()
	const { busy, error, run } = useForm()
	useSpaceSync('space')
	const titles = { invite: '邀请另一半', join: '双人空间邀请', paired: '我们的空间', settings: '空间设置' }
	const sheets = { date: '恋爱纪念日', alias: '对方的称呼', share: '邀请海报', scope: '加入后，双方都能看到', input: '输入对方的邀请码', invalid: '邀请码无效或已过期', remove: '解除双人空间关联？' }
	const labels = { input: '下一步', invalid: '重新输入', remove: '解除关联' }
	const suggestions = { date: ['2025-06-01','2025-05-20','2025-07-18'], alias: ['阿屿','大厨','小海'] }
	const options = [{ title: '对方可见我的口味', key: 'shareTaste' }] as const
	const features = [
		{ title: '双人厨房', icon: 'pot', description: '共享菜单、当餐口味和买菜清单' },
		{ title: '日常与账本', icon: 'wallet', description: '已发布的日常、共同相册、已入账的共同账单和保留的凭证' },
		{ title: '纪念日与旅行', icon: 'calendar', description: '共同纪念日、双人行程和一起安排的灵感活动' }
	] as const
	const page = ref<keyof typeof titles>('invite')
	const justPaired = ref(false)
	const sheet = ref<keyof typeof sheets | ''>('')
	const date = computed(() => dinner.anniversary.replace(/-/g,'.'))
	const candidate = ref<Awaited<ReturnType<typeof api.preview>>>()
	const invalid = ref(false)
	const code = ref('')
	const copied = ref(false)
	const feedback = ref('')
	const now = ref(Date.now())
	const expired = computed(() => Boolean(space.invitation && Date.parse(space.invitation.expiresAt) <= now.value))
	const validity = computed(() => {
		if (!space.invitation) return ''
		const minutes = Math.ceil((Date.parse(space.invitation.expiresAt) - now.value) / 60000)
		const hours = Math.floor(minutes / 60)
		const time = [hours && hours + ' 小时', minutes % 60 && minutes % 60 + ' 分钟'].filter(Boolean).join(' ')
		return time + '后失效'
	})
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
	let copyTimer: ReturnType<typeof setTimeout> | undefined
	onUnmounted(() => {
		clearInterval(timer)
		clearTimeout(copyTimer)
	})
	let nativeShare = false
	// #ifdef MP-WEIXIN
	nativeShare = true
	// #endif
	const loaded = ref(false)
	let incoming = ''
	let fromCard = false
	let shown = false

	onShareAppMessage(() => {
		const token = space.invitation?.code
		if (!token || expired.value || space.demo || page.value !== 'invite') return { title: 'Hako', path: '/pages/index/index' }
		return { ...shareCard, path: '/subpackages/account/space?code=' + token }
	})
	// 仅从未配对切换到已配对时庆祝；首次读到已有空间时直接展示纪念日。
	watch([loaded, () => auth.busy, () => space.signedIn, () => space.pair && space.pair.id], ([ready], [, , , previousPair]) => {
		if (!ready || auth.busy) return
		if (!space.signedIn) { account('login', incoming ? 'code=' + incoming : '', true); return }
		if (space.pair) {
			justPaired.value = previousPair === null
			page.value = 'paired'
			sheet.value = ''
			if (incoming) error.value = '你已经关联了双人空间'
			incoming = ''
		} else if (space.pair === null) {
			page.value = incoming ? 'join' : 'invite'
			sheet.value = ''
			if (incoming) { code.value = incoming; incoming = ''; checkCode() }
		}
	}, { immediate: true })
	onLoad(q => {
		if (q?.code && /^\d{6}$/.test(q.code)) {
			incoming = q.code
			fromCard = true
			page.value = 'join'
		}
		loaded.value = true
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
		else if (page.value === 'join' && !fromCard) { page.value = 'invite'; error.value = '' }
		else back()
	}
	function generate() {
		return run(async () => {
			space.invitation = space.demo
				? { invitationId: 'preview', code: '368251', expiresAt: new Date(Date.now() + 86400000).toISOString() }
				: await api.invite()
			now.value = Date.now()
			copied.value = false
		})
	}
	function copy(onSuccess?: () => void) {
		if (!space.invitation || expired.value) return
		uni.setClipboardData({
			data: space.invitation.code,
			success() {
				copied.value = true
				clearTimeout(copyTimer)
				copyTimer = setTimeout(() => { copied.value = false }, 2400)
				onSuccess?.()
			},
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
	function invalidCode() {
		candidate.value = undefined
		if (page.value === 'join' && !sheet.value) invalid.value = true
		else open('invalid')
	}
	function checkCode() {
		if (!/^\d{6}$/.test(code.value) || (space.demo && code.value !== '368251')) return invalidCode()
		void run(async () => {
			try {
				const preview = space.demo ? { invitationId: 'preview', inviter: { nickname: '阿屿', avatarUrl: '/static/life/yu.jpg' } } : await api.preview(code.value)
				if (space.pair) return
				candidate.value = preview
				invalid.value = false
				page.value = 'join'
				sheet.value = ''
			} catch (e) {
				if (e instanceof ApiError && e.code === 'invitation_invalid') invalidCode()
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
				if (e instanceof ApiError && e.code === 'invitation_invalid') invalidCode()
				else throw e
			}
		})
	}
	function confirm() {
		if (sheet.value === 'invalid') return inputCode()
		if (sheet.value === 'input') return checkCode()
		if (sheet.value === 'share') {
			if (space.demo) {
				feedback.value = '交互预览，不会发送邀请'
				close()
			} else {
				copy(() => {
					feedback.value = '请将邀请码发给微信好友'
					close()
				})
			}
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
	.couple.invite {
		--paper: #f5f7fb;
		background: linear-gradient(180deg, var(--tint) 0%, var(--paper) 56%);
		padding-bottom: var(--safe);
	}
	.invitation { padding-top: clamp(20px,4.5vh,52px); }
	.invitation .headline { font-size: 27px; letter-spacing: .5px; }
	.invitation .subtitle { color: #52617a; font-size: 15px; padding: 0 16px; margin-top: 6px; line-height: 23px; }
	.scene {
		width: min(100%,45vh); margin: 12px auto 0;
		-webkit-mask-image: linear-gradient(90deg, transparent, #000 9%, #000 91%, transparent);
		mask-image: linear-gradient(90deg, transparent, #000 9%, #000 91%, transparent);
	}
	.cottage {
		width: 100%; height: min(68vw,30.75vh,328px);
		-webkit-mask-image: linear-gradient(transparent, #000 9%, #000 87%, transparent);
		mask-image: linear-gradient(transparent, #000 9%, #000 87%, transparent);
	}
	.invitation .ticket {
		position: relative; margin-top: -8px; padding: 0 20px 20px;
		box-shadow: 0 3px 6px #223f7005, 0 12px 32px #223f7010;
	}
	.ticket-body { display: flex; flex-direction: column; justify-content: center; min-height: 120px; gap: 8px; }
	.ticket-head { font-size: 15px; font-weight: 600; }
	.validity { gap: 4px; color: #697488; font-size: 13px; font-weight: 400; }
	.ticket .code { min-height: 48px; }
	.digits { font-size: clamp(29px,8.7vw,38px); font-weight: 700; letter-spacing: .17em; line-height: 1.25; font-variant-numeric: tabular-nums; }
	.copy { min-width: 84px; height: 36px; gap: 4px; font-weight: 600; font-size: 14px; border-radius: 24px; }
	.ticket .generate { width: 100%; }
	.generate .row { font-weight: 600; font-size: 18px; gap: 4px; }
	.perforation { position: relative; border-top: 1px dashed #d7dfeb; margin-bottom: 20px; }
	.perforation::before, .perforation::after {
		content: ''; position: absolute; top: -9px; width: 18px; height: 18px; border-radius: 50%; background: var(--paper);
	}
	.perforation::before { left: -29px; }
	.perforation::after { right: -29px; }
	.invitation .enter-code { margin: 16px auto 0; min-height: 48px; color: #43516b; font-weight: 500; gap: 4px; }
	.couple .pressed { opacity: .72; }
	.notice { min-height: 30px; line-height: 30px; }
	.couple.join { padding-bottom: var(--safe); }
	.join .scope { gap: 4px; margin: 16px 12px -12px; min-height: 48px; border-top: 1px dashed #e6e1db; color: var(--accent); font-size: 14px; }
	.invite-actions { padding: clamp(16px,3vh,32px) 20px 0; }
	.invite-actions .link { margin-top: 10px; font-size: 15px; color: #5e6470; }
	.feature { gap: 14px; padding: 12px 0; }
	.feature .muted { margin-top: 4px; }
	.private { padding: 14px 0 4px; margin-top: 6px; border-top: 1px solid var(--line); line-height: 1.6; }
	.couple.paired { background: linear-gradient(180deg,#ffedcf, #fff6e9 32%, var(--color-background) 68%); padding-bottom: var(--safe); }
	.paired .keepsake {
		margin-top: clamp(8px,2vh,24px); padding: 8px 8px 20px; text-align: center;
		box-shadow: 0 2px 4px #57340e05, 0 12px 32px #674f3110;
	}
	.dinner-scene { position: relative; padding-top: 50%; border-radius: 17px; overflow: hidden; background: #ffedd7; }
	.dinner-scene image { position: absolute; inset: 0; width: 100%; height: 100%; }
	.partners { --portrait: clamp(54px,16vw,72px); position: relative; margin: 18px auto 14px; max-width: 332px; }
	.person { width: 44%; font-size: 16px; font-weight: 600; }
	.person .avatar { width: var(--portrait); height: var(--portrait); margin: 0 auto 6px; border-width: 3px; box-shadow: 0 2px 9px #77492e24; }
	.bond { position: absolute; left: 50%; transform: translateX(-50%); top: 0; height: var(--portrait); width: calc(44% - var(--portrait) - 16px); gap: 6px; }
	.bond::before, .bond::after { content: ''; flex: 1; border-top: 1px dashed #edb8a6; }
	.wish { font-size: clamp(19px,5.8vw,25px); line-height: 1.45; font-weight: 700; color: #342720; }
	.days { gap: 8px; color: #453932; font-size: 18px; font-weight: 600; }
	.days text { color: #c5533c; font-size: 36px; line-height: 1.2; font-weight: 700; font-variant-numeric: tabular-nums; }
	.days.compact { margin-top: 6px; font-size: 14px; gap: 4px; font-weight: 400; color: var(--quiet); }
	.days.compact text { font-size: 17px; }
	.cook { margin: 20px 20px 0; }
	.couple .panel { margin-left: 16px; margin-right: 16px; }
	.details { margin-top: 20px; }
	.alias { max-width: 42%; }
	.settings .details { margin-top: 22px; }
	.settings .notice { margin: 10px 22px 0; line-height: 1.6; }
	.options { margin-top: 20px; }
	.options .entry { height: 61px; }
	.toggle { width: 49px; height: 30px; border-radius: 16px; background: #d6d9e1; padding: 2px; box-sizing: border-box; transition: background-color 180ms ease; }
	.toggle view { width: 26px; height: 26px; border-radius: 50%; background: white; box-shadow: 0 2px 4px #0002; transition: transform 180ms var(--out); }
	.toggle.on { background: var(--accent); }
	.on view { transform: translateX(19px); }
	.settings .remove { height: 53px; border-radius: 28px; color: #ef444e; margin-top: 44px; font-size: 16px; font-weight: 600; }
	.code-input { background: #f4f4f6; text-align: center; font-size: 20px; height: 63px; border-radius: 16px; }
	.tools { margin: 28px 0 67px; }
	.message view { margin-top: 9px; }
	@media (max-height: 730px) {
		.invitation { padding-top: 12px; }
		.scene { margin-top: 4px; }
		.ticket-body { min-height: 104px; gap: 4px; }
		.invitation .enter-code { margin-top: 8px; }
		.paired .keepsake { margin-top: 4px; padding-bottom: 12px; }
		.partners { --portrait: 50px; margin: 12px auto 8px; }
		.paired .details, .cook { margin-top: 12px; }
		.paired .entry { height: 50px; }
		.house { height: 25vh; }
		.invite-actions .link { margin-top: 4px; }
		.invite-actions { padding-top: 16px; }
		.join .scope { margin: 8px 8px -8px; min-height: 44px; }
	}
	@media (max-height: 620px) {
		.invitation { padding-top: 4px; }
		.invitation .headline { font-size: 24px; line-height: 34px; }
		.invitation .subtitle { font-size: 14px; margin-top: 2px; }
		.scene { width: 38vh; }
		.cottage { height: 26vh; }
		.perforation { margin-bottom: 12px; }
	}
</style>
