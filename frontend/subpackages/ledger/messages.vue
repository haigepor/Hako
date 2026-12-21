<template>
	<view class="panel discussion">
		<view class="between">
			<text class="heading">账单留言</text>
			<button hover-class="none" class="link center" :disabled="busy || subscribing" @click="refresh"><hako-icon name="retry" :size="15" :color="theme.accent" />刷新</button>
		</view>
		<view v-if="error" class="notice">留言加载失败，点刷新重试</view>
		<hako-skeleton v-else-if="!messages.length && busy && !sending" layout="comment" :rows="2" label="正在读取留言" />
		<view v-else-if="!messages.length" class="center muted quiet">
			<text v-if="busy">{{ sending ? '正在发送…' : '正在读取留言…' }}</text>
			<template v-else>
				<hako-icon name="chat" :size="20" :color="theme.accent" />
				<text>还没有留言，聊聊这笔开销吧</text>
			</template>
		</view>
		<view v-for="m in messages" :key="m.id" class="line" :class="{ mine: m.authorId === userId }">
			<view class="between muted"><text class="fill ellipsis">{{ m.authorId === userId ? '我' : partner }}</text><text>{{ time(m.createdAt) }}</text></view>
			<view class="content">{{ m.content }}</view>
		</view>
		<view class="row send">
			<input v-model="draft" class="field fill" maxlength="300" confirm-type="send" :disabled="sending" placeholder="给对方留言" @confirm="send" />
			<button hover-class="none" class="link" :disabled="sending || !draft.trim()" @click="send">{{ sending ? '发送中' : '发送' }}</button>
		</view>
		<button hover-class="none" class="link center subscribe" :disabled="subscribing || (status !== 'idle' && status !== 'failed')" @click="subscribe">
			<hako-icon :name="status === 'waiting' ? 'checkCircle' : 'bell'" :size="16" :color="theme.accent" />
			{{ subscribing && !prompt ? '正在订阅…' : labels[status] }}
		</button>
	</view>
	<hako-subscription v-if="prompt" :state="prompt" @close="cancel" @confirm="confirm" />
</template>
<script setup lang="ts">
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { ref,onMounted } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { ledger,ledgerError } from './api'
	import { submissionId } from '@/api/records'
	import { messageSubscription, prepareSubscriptions, subscriptionTemplate, saveActivitySubscription, type MessageStatus } from '@/api/notifications'
	import HakoSubscription from '@/components/hako-subscription/hako-subscription.vue'
	import { useSubscription } from '@/composables/useSubscription'

	const props = defineProps<{ space: string; billId: string; userId: string; partner: string }>()
	const api = ledger(props.space)
	const { theme } = useTheme()
	const messages = ref<Awaited<ReturnType<typeof api.messages>>>([])
	const draft = ref('')
	const busy = ref(false)
	const error = ref(false)
	const sending = ref(false)
	const subscribing = ref(false)
	const { prompt, requestSubscription, confirm, cancel } = useSubscription()
	const status = ref<MessageStatus|'loading'|'unknown'>('loading')
	const labels = {
		idle:'有新留言时用微信提醒我', waiting:'已开启下一条留言提醒', delivering:'提醒发送中，稍后点刷新',
		failed:'上次未确认送达，提醒我下一条', loading:'正在读取提醒状态…', unknown:'提醒状态读取失败，请点刷新'
	}
	let statusRevision = 0
	let pending: { clientId: string;content: string } | undefined
	let revision = 0
	const time = (value: string) => new Date(Date.parse(value)+28800000).toISOString().slice(5,16).replace('T',' ')
	async function readStatus() {
		const number = ++statusRevision
		status.value = 'loading'
		try {
			const result = await messageSubscription(props.space,props.billId)
			if (number === statusRevision) status.value = result
		} catch {
			if (number === statusRevision) status.value = 'unknown'
		}
	}
	async function refresh() {
		const number = ++revision
		busy.value = true
		void prepareSubscriptions()
		void readStatus()
		try {
			const result = await api.messages(props.billId)
			if (revision === number) { messages.value = result; error.value = false }
		} catch { if (revision === number) error.value = true }
		finally { if (revision === number) busy.value = false }
	}
	onMounted(refresh)
	async function send() {
		const content = draft.value.trim()
		if (!content || sending.value) return
		sending.value = busy.value = true
		revision++
		try {
			if (pending?.content !== content) pending = { clientId: submissionId(),content }
			messages.value = await api.messages(props.billId,pending)
			pending = undefined
			draft.value = ''
			error.value = false
		} catch (e) { ledgerError(e) }
		finally { sending.value = busy.value = false }
	}
	async function subscribe() {
		if (subscribing.value || (status.value !== 'idle' && status.value !== 'failed')) return
		subscribing.value = true
		try {
			if (!await requestSubscription({
				template: () => subscriptionTemplate('message'), subject: '账单留言',
				timing: (props.partner || '对方') + '下次在这笔账单留言时'
			})) return
			const subscribed = await saveActivitySubscription(props.space,'message',props.billId)
			if (subscribed) status.value = 'waiting'
			else await readStatus()
		} catch (e) {
			ledgerError(e)
			await readStatus()
		} finally { subscribing.value = false }
	}
</script>
<style scoped>
	.discussion { padding: 8px 16px 12px; border-radius: 24px; }
	.quiet { min-height: 54px; gap: 8px; line-height: 22px; }
	.discussion .subscribe { width: 100%; min-height: 46px; background: var(--tint); border-radius: 16px; margin-top: 12px; }
	.line .muted { font-size: 13px; gap: 8px; }
	.mine .muted .fill { color: var(--accent); }
	.send input { min-height: 22px; font-size: 15px; }
	.discussion .link,.send { gap: 8px; }
	.send { margin-top: 10px; }
	.send button { min-width: 44px; text-align: center; }
	.line { border-top: 1px solid #f1f2f6; padding: 10px 0; }
	.content { overflow-wrap: anywhere; white-space: pre-wrap; margin-top: 5px; }
</style>
