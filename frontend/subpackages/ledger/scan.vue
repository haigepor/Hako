<template>
	<crop v-if="cropIndex !== null" :src="photos[cropIndex].path" @close="cropIndex = null" @done="cropped" />
	<template v-else>
		<hako-header :title="finished ? '识别结果' : 'AI 图片记账'" intercept @back="back" />
		<hako-empty v-if="!book.recognition" :art="artwork + 'ledger/book.png'" :title="unavailable"
			hint="你可以先手动记账，并附上图片凭证。" action="手动记账" @action="emit('manual')" />
		<view v-else class="body" :class="{ scanning: busy && photos.length === 1 }">
			<template v-if="busy || finished">
				<scan-progress v-if="busy" :recognizing="recognizing" :src="photos[position].path"
					:retry="!!photos[position].prior" :auto="auto" :stopped="stopped"
					:current="position + 1" :count="photos.length" @preview="preview(photos[position])" />
				<template v-else>
					<view v-if="posted.length" class="panel summary">
						<view class="between"><text>本批已入账 · {{ posted.length }} 笔</text>
							<button hover-class="none" v-if="!retry.length" class="link" :disabled="undoing" @click="undoBatch">撤销本批</button>
						</view>
						<view class="amount">{{ show(total) }}</view>
						<view v-if="pending.length">{{ pendingText }}</view>
						<view v-else>已同步到双人账本</view>
					</view>
					<view v-else class="panel undecided">
						<view class="row heading"><hako-icon name="receipt" :size="23" color="#966024" />
							{{ singleDuplicate ? '疑似重复，已拦截' : pendingText }}
						</view>
						<view>{{ singleDuplicate ? '请先与已有账单对比，本次没有新增支出。' : '尚未计入支出，仅你可见。' }}</view>
					</view>
					<view v-if="paused" class="alert">{{ paused }}</view>
				</template>
				<view v-for="(p,i) in photos" :key="p.clientId" v-show="!busy || photos.length > 1" class="panel ticket"
					:class="{ active: busy && position === i }">
					<button hover-class="none" class="row result" :disabled="undoing" @click="handle(p)">
						<view class="thumb"><hako-photo :src="p.path" mode="aspectFit" /></view>
						<view class="fill">
							<view class="ellipsis heading">{{ p.result ? title(p.result) : '凭证 ' + (i + 1) }}</view>
							<view class="muted">{{ status(p,i) }}</view>
						</view>
						<text v-if="p.result?.amountCents" class="price">{{ show(p.result.amountCents) }}</text>
						<text v-else-if="!busy" class="accent">{{ p.result ? '核对' : p.error ? '重试' : '识别' }}</text>
						<hako-icon :name="busy ? 'overview' : 'next'" :size="15" color="#8390a5" />
					</button>
					<view v-if="!busy && p.result" class="breakdown">
						<view v-if="p.result.reason && !p.result.duplicateId" class="reason">{{ p.result.reason }}</view>
						<view v-for="(item,j) in p.result.items" :key="j" class="row product">
							<text class="fill">{{ item.name }}</text>
							<text class="category">{{ item.category }}</text>{{ show(item.amountCents) }}
						</view>
						<view v-if="p.result.items.length" class="between subtotal">商品小计<text>{{ show(subtotal(p.result)) }}</text></view>
						<view v-if="p.result.amountCents && subtotal(p.result) > p.result.amountCents" class="between reduction">
							{{ p.result.reason ? '待核对差额' : '整单优惠' }}<text>−{{ show(subtotal(p.result) - p.result.amountCents) }}</text>
						</view>
						<button hover-class="none" class="between result-link" :disabled="undoing" @click="review(p.result)">
							<text class="muted ellipsis">{{ p.result.spentAt.slice(5).replace('T',' ') }} · {{ p.result.category }}</text>
							<text class="accent">{{ p.result.duplicateId ? '对比账单' : p.result.status === 'posted' ? '账单详情' : '核对并调整' }} ›</text>
						</button>
					</view>
				</view>
				<view v-if="!busy || photos.length > 1" class="footer">
					<button hover-class="none" v-if="busy" class="pill soft" :disabled="stopped" @click="stopped = true">{{ stopped ? '正在完成当前图片' : '停止后续识别' }}</button>
					<button hover-class="none" v-else-if="remaining.length" class="pill" @click="run(remaining)">继续识别剩余 {{ remaining.length }} 张</button>
					<button hover-class="none" v-else-if="pending.length" class="pill" @click="handle(pending[0])">{{ pending[0].result?.duplicateId ? '对比重复账单' : '核对账单 · ' + pending.length + ' 笔' }}</button>
					<button hover-class="none" v-else class="pill" :disabled="undoing" @click="finish">查看账本</button>
				</view>
			</template>
			<template v-else>
				<view v-if="!photos.length" class="panel options">
					<view class="between intro">
						<view class="fill">
							<view class="headline">拍一张，记一笔</view>
							<view class="muted">小票、支付截图、订单详情</view>
							<view class="muted">自动提取实付和商品分类</view>
						</view>
						<view class="paper" aria-hidden="true">
							<view class="slip"><text>¥</text><view /><view /><view /></view>
							<view class="seal center"><hako-icon name="check" color="#fff" :size="22" /></view>
						</view>
					</view>
					<view class="row pickers">
						<button hover-class="none" class="fill" @click="pick('camera')"><hako-icon name="camera" :size="30" :color="theme.accent" />拍照<text class="muted">拍摄一张小票</text></button>
						<button hover-class="none" class="fill" @click="pick('album')"><hako-icon name="photo" :size="30" color="#087c69" />从相册选择<text class="muted">一次最多 9 张</text></button>
					</view>
				</view>
				<view v-else-if="!retry.length">
					<view class="between heading">已选 {{ photos.length }} 张<button hover-class="none" class="link" :disabled="photos.length >= 9" @click="pick('album')">＋ 继续添加</button></view>
					<view class="grid" :class="{ single: photos.length === 1 }">
						<view v-for="(p,i) in photos" :key="p.clientId" class="shot" @click="cropIndex = i">
							<hako-photo :src="p.path" :mode="photos.length === 1 ? 'aspectFit' : 'aspectFill'" />
							<button hover-class="none" class="center remove" aria-label="移除图片" @click.stop="photos.splice(i,1)"><hako-icon name="x" color="#fff" :size="16" /></button>
						</view>
					</view>
					<view class="notice">点按图片可裁剪或打码</view>
				</view>
				<view v-else class="panel options">
					<view class="heading">重新识别 {{ retry.length }} 张图片</view>
					<view class="row photos"><view v-for="p in photos" :key="p.clientId" class="thumb"><hako-photo :src="p.path" /></view></view>
					<view v-if="retry.length > 1" class="muted">保留每笔原有的付款人和凭证设置。</view>
				</view>
				<view class="panel options">
					<button hover-class="none" v-if="retry.length <= 1" class="between opt" @click="payer = payer === book.userId ? book.partnerId : book.userId">付款人<view class="row payer"><text class="ellipsis">{{ names[payer === book.userId ? 0 : 1] }}</text><hako-icon name="next" :size="16" /></view></button>
					<view v-if="retry.length <= 1" class="between opt">保留图片凭证<switch :color="theme.accent" :checked="keep" @change="keep = !keep" /></view>
					<view v-if="!keep && retry.length <= 1" class="muted">待处理时暂存供核对，入账或跳过后解除关联，由系统在 24 小时后清理无引用图片。</view>
					<view class="between opt">自动入账<switch :color="theme.accent" :checked="auto" @change="toggleAuto" /></view>
					<view class="muted">{{ auto ? '本机记住此选择。只自动记入金额明确、对账通过且不重复的消费，可撤销。' : '先核对再入账。开启后，本机会为你在此空间记住选择。' }}</view>
				</view>
				<view class="notice">每张图只放一笔消费。上传前请遮挡姓名、账号和订单号。图片由云端 AI 识别，保留的凭证入账后双方可见。</view>
				<view v-if="photos.length" class="footer"><button hover-class="none" class="pill" @click="run(photos)"><hako-icon name="photo" color="#fff" />开始识别 {{ photos.length }} 张图片</button></view>
			</template>
		</view>
	</template>
</template>
<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { computed,onUnmounted,ref } from 'vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { ledger,ledgerError,ledgerMessage,type Bill,type Month } from './api'
	import { ApiError } from '@/api/request'
	import { submissionId } from '@/api/records'
	import { displayImage,imageBatch } from '@/api/images'
	import { useTheme } from '@/composables/useTheme'
	import { confirm,money,title,image } from './helpers'
	import Crop from './crop.vue'
	import ScanProgress from './scan-progress.vue'

	import type { PropType } from 'vue'
	const props = defineProps({
		hiddenAmounts: Boolean,
		space: { type: String,required: true },
		book: { type: Object as PropType<Month>,required: true },
		retry: { type: Array as PropType<Bill[]>,required: true },
		names: { type: Array as PropType<string[]>,required: true }
	})
	const emit = defineEmits<{ close: [];manual: [];review: [bill: Bill];saved:[bill: Bill];refresh: [] }>()
	type Photo = { path: string;clientId: string;prior?: Bill; result?: Bill; error?: string }
	const photos = ref<Photo[]>(props.retry.map(prior => ({ path: image(prior.imageIds[0]),clientId: prior.clientId,prior })))
	const { theme } = useTheme()
	const api = ledger(props.space)
	const batchId = submissionId()
	const upload = imageBatch()
	const payer = ref(props.retry[0]?.payerId || props.book.userId)
	const keep = ref(props.retry[0]?.keepPhoto ?? true)
	const preference = 'hako:ledger:auto:' + props.book.userId + ':' + props.space
	const auto = ref(uni.getStorageSync(preference) === true)
	function toggleAuto() {
		auto.value = !auto.value
		uni.setStorageSync(preference,auto.value)
	}
	let unavailable = '请在微信小程序内使用图片记账'
	// #ifdef MP-WEIXIN
	unavailable = __HAKO_LOCAL_API__ ? '本地环境未连接云识别' : '云端识别暂未开通'
	// #endif
	const show = (value: number) => props.hiddenAmounts ? '••••' : money(value)
	const subtotal = (bill: Bill) => bill.items.reduce((sum,item) => sum + item.amountCents,0)
	const recognizing = ref(false)
	const undoing = ref(false)
	const busy = ref(false)
	const finished = ref(false)
	const stopped = ref(false)
	const paused = ref('')
	const position = ref(0)
	const cropIndex = ref<number|null>(null)
	const posted = computed(() => photos.value.flatMap(p => p.result?.status === 'posted' ? [p.result] : []))
	const pending = computed(() => photos.value.filter(p => p.result?.status !== 'posted'))
	const remaining = computed(() => photos.value.filter(p => !p.result))
	const total = computed(() => posted.value.reduce((sum,b) => sum + b.amountCents,0))
	const singleDuplicate = computed(() => photos.value.length === 1 && !!photos.value[0].result?.duplicateId)
	const pendingText = computed(() => {
		const count = pending.value.length - remaining.value.length
		return [count && count + ' 笔待核对', remaining.value.length && remaining.value.length + ' 张未完成'].filter(Boolean).join(' · ')
	})
	function status(photo: Photo,index: number) {
		const bill = photo.result
		if (!bill) {
			if (photo.error) return photo.error
			if (!busy.value) return '尚未识别'
			if (index !== position.value) return stopped.value ? '本次不再识别' : '等待中'
			return recognizing.value ? '识别中' : photo.prior ? '读取中' : '上传中'
		}
		if (bill.status === 'posted') return '已入账'
		if (bill.duplicateId) return '疑似重复 · 未入账'
		return bill.status === 'failed' ? '未识别 · 可补录' : '待核对 · 未入账'
	}
	function finish() {
		if (posted.value.length === 1) emit('saved',posted.value[0])
		else emit('close')
	}
	let closed = false
	onUnmounted(() => { closed = true })
	async function canLeave() {
		if (!finished.value || props.retry.length || !remaining.value.length) return true
		return confirm('离开本批识别？','还有 ' + remaining.value.length + ' 张图片未确认结果，离开后需重新选择。已保存的账单不受影响。','离开')
	}
	async function back() {
		if (busy.value && photos.value.length === 1) {
			uni.showToast({ title: '正在处理这张凭证，请稍候',icon: 'none' })
		} else if (busy.value) stopped.value = true
		else if (await canLeave()) emit('close')
	}
	async function review(bill: Bill) {
		if (await canLeave()) emit('review',bill)
	}
	function pick(kind: 'album'|'camera') {
		uni.chooseImage({ count: kind === 'camera' ? 1 : 9 - photos.value.length,sourceType: [kind],
			success: r => {
				for (const path of r.tempFilePaths) {
					if (photos.value.length < 9) photos.value.push({ path,clientId: submissionId() })
				}
			},
			fail: error => {
				if (/cancel/i.test(error.errMsg)) return
				const denied = /auth|permission|deny/i.test(error.errMsg)
				uni.showToast({ icon:'none',title:denied ? '请在微信设置中允许访问相机或相册' : '选图失败，请重新选择' })
			}
		})
	}
	function cropped(path: string) {
		if (cropIndex.value !== null) photos.value[cropIndex.value].path = path
		cropIndex.value = null
	}
	async function run(targets: Photo[]) {
		if (busy.value) return
		busy.value = true
		finished.value = false
		paused.value = ''
		uni.pageScrollTo({ scrollTop:0,duration:0 })
		stopped.value = false
		for (const p of targets) {
			if (stopped.value || closed) break
			if (p.result) continue
			position.value = photos.value.indexOf(p)
			p.error = ''
			recognizing.value = false
			try {
				const imageId = await upload(p.path,'receipt',props.space)
				if (closed) return
				recognizing.value = true
				p.result = await api.scan({
					clientId: p.clientId,imageId,batchId: p.prior?.batchId || batchId,auto: auto.value,
					keepPhoto: props.retry.length > 1 && p.prior ? p.prior.keepPhoto : keep.value,
					payerId: props.retry.length > 1 && p.prior ? p.prior.payerId : payer.value
				},p.prior)
				if (p.result.scanStopped) paused.value = '云端暂时无法继续识别，可能受额度或访问限制。已处理的账单会保留，请稍后重试。'
			} catch (e) {
				p.error = ledgerMessage(e)
				if (e instanceof ApiError && (e.status === 0 || e.status === 401 || e.status === 429 || e.status >= 500)) {
					paused.value = p.error
				}
			}
			if (paused.value) break
		}
		if (closed) return
		busy.value = false
		finished.value = true
		uni.pageScrollTo({ scrollTop:0,duration:0 })
		emit('refresh')
	}
	async function preview(photo: Photo) {
		try {
			const url = await displayImage(photo.path)
			if (!closed) await uni.previewImage({ urls: [url] })
		} catch {
			uni.showToast({ title: '暂时无法查看凭证', icon: 'none' })
		}
	}
	function handle(photo: Photo) {
		if (busy.value) void preview(photo)
		else if (photo.result) void review(photo.result)
		else void run([photo])
	}
	async function undoBatch() {
		const hint = remaining.value.length ? '未确认结果的图片需重新选择。' : ''
		if (!await confirm('撤销本批入账？','移除本批已入账 ' + posted.value.length + ' 笔，共 ' + money(total.value) + '。待处理记录保留。' + hint,'确认撤销')) return
		if (undoing.value) return
		undoing.value = true
		try { await api.undoBatch(batchId,posted.value); emit('close') }
		catch (e) { ledgerError(e) }
		finally { undoing.value = false }
	}
</script>
<style scoped>
	.body { padding: 8px 16px calc(122px + env(safe-area-inset-bottom)); }
	.body .panel { border-radius: 24px; }
	.intro { gap: 8px; }

	.photos { gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
	.payer { max-width: 64%; gap: 4px; }
	.opt + .opt,.result + .result { border-top: 1px solid var(--line); }
	.body .footer { padding: 12px 16px max(20px,env(safe-area-inset-bottom)); background: #fffffff7; border-top: 1px solid #e4e4e7; }
	.options { padding: 16px; margin-bottom: 12px; }
	.body .heading { margin: 8px 0; }
	.options .opt { width: 100%; height: 54px; font-weight: 600; }
	.pickers { margin-top: 16px; gap: 10px; }
	.pickers button { background: var(--tint); min-height: 114px; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 8px; border-radius: 16px; font-weight: 600; transition: transform 140ms var(--out), opacity 140ms ease; }
	.pickers button:active { transform: scale(.97); opacity: .9; }
	.pickers button + button { background: #e3faf5; }
	.grid { display: grid; grid-template-columns: repeat(3,1fr); gap: 8px; }
	.shot { height: 115px; position: relative; border-radius: 14px; background: white; }
	.shot .remove { position: absolute; right: -3px; top: -3px; background: radial-gradient(circle,#111b 0 13px,transparent 14px); width: 44px; height: 44px; border-radius: 50%; }
	.single { grid-template-columns: 1fr; }
	.single .shot { height: 36vh; }
	.body .summary { padding: 18px; margin-bottom: 14px; background: linear-gradient(118deg,#e4fff6,#c8f6ef 67%,#d9efff); color: #173d40; }
	.body .undecided { padding: 12px 16px 18px; background: #fff5de; color: #784817; margin-bottom: 14px; font-size: 14px; line-height: 22px; }
	.undecided .heading { gap: 8px; }
	.summary .link { color: #166754; min-height: 44px; margin: -10px 0; }
	.amount { font-size: 34px; font-weight: 700; margin: 6px 0; letter-spacing: -1px; }
	.body.scanning { padding: 0 16px; }
	.body .ticket { margin-bottom: 12px; overflow: hidden; transition: box-shadow .25s ease; }
	.body .ticket.active { box-shadow: inset 0 0 0 1.5px #55c6af, 0 4px 12px #0764580a; }
	.ticket.active .muted { color: #087661; }
	@media (prefers-reduced-motion: no-preference) {
		.summary, .undecided, .breakdown, .alert { animation: reveal .28s ease-out; }
	}
	@keyframes reveal {
		from { opacity: 0; transform: translateY(6px); }
		to { opacity: 1; transform: translateY(0); }
	}
	.body .result { width: 100%; padding: 14px; gap: 9px; text-align: left; }
	.body .result .heading { font-size: 16px; margin: 0 0 4px; }
	.thumb { overflow: hidden; flex: none; width: 46px; height: 54px; border-radius: 9px; background: #f3f6fa; }
	.price { font-size: 18px; font-weight: 700; }
	.breakdown { margin: 0 16px; border-top: 1px dashed #d7e0ed; padding-top: 8px; font-variant-numeric: tabular-nums; }
	.product { gap: 10px; min-height: 40px; overflow-wrap: anywhere; }
	.category { flex-shrink: 0; white-space: nowrap; font-size: 13px; padding: 4px 8px; border-radius: 9px; color: #4b607a; background: #f0f5fb; }
	.subtotal,.reduction { padding: 6px 0; font-size: 14px; }
	.reduction { color: #087661; }
	.result-link { width: 100%; border-top: 1px solid var(--line); margin-top: 8px; min-height: 50px; gap: 6px; }
	.result-link .accent { flex: none; font-weight: 600; }
	.reason,.alert { padding: 10px 12px; line-height: 22px; font-size: 14px; background: #fff4dc; color: #875416; border-radius: 14px; margin-bottom: 10px; }
	.headline { font-size: 21px; font-weight: 700; margin-bottom: 6px; }
	.options .muted { line-height: 21px; }
	.paper { position: relative; margin-right: 6px; width: 78px; height: 86px; }
	.slip { margin-left: 7px; padding: 5px 10px 12px; width: 62px; box-sizing: border-box; border: 2px solid white; background: linear-gradient(155deg,#e2faff,#9fd9ff); border-radius: 10px; box-shadow: 0 6px 12px #7ba7c746; transform: rotate(11deg); color: #1c6198; font-weight: 800; font-size: 23px; }
	.slip view { border-radius: 4px; height: 4px; background: #65a9db; margin-top: 6px; }
	.slip view:last-child { width: 60%; }
	.seal { position: absolute; right: -4px; bottom: 0; background: linear-gradient(140deg,#50e3c5,#0c9f86); border: 2px solid white; width: 34px; height: 34px; border-radius: 50%; box-shadow: 0 5px 8px #06665b26; }
</style>
