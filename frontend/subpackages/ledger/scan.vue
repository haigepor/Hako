<template>
	<crop v-if="cropIndex !== null" :src="photos[cropIndex].path" @close="cropIndex = null" @done="cropped" />
	<template v-else>
		<hako-header :title="busy ? '智能识别' : finished ? '识别结果' : '图片记账'" intercept @back="back" />
		<hako-empty v-if="!book.recognition" art="/static/life/diary.webp" title="图片识别暂未开启"
			hint="可以先手动记一笔，把小票或支付截图附在账单里。" action="手动记账" @action="emit('manual')" />
		<view v-else class="body">
			<hako-empty v-if="!busy && paused" compact art="/subpackages/ledger/static/book.webp"
				title="识别已暂停" hint="服务暂不可用。已有结果可以核对，未处理的图片可稍后重试，离开后需重新选择。" />
			<hako-empty v-else-if="!busy && finished && !posted.length" compact art="/static/life/diary.webp"
				title="暂未入账" hint="点下方图片核对账单或重试。" />
			<view v-else-if="busy || finished" class="panel summary">
				<view class="heading">{{ busy ? '正在识别 ' + (position + 1) + ' / ' + photos.length : '已入账 ' + posted.length + ' 笔' }}</view>
				<view v-if="!busy" class="amount">{{ money(total) }}</view>
				<view v-else class="track"><view :style="{ width: (position+1)/photos.length * 100 + '%' }" /></view>
			</view>
			<template v-if="busy || finished">
				<view v-if="finished && pending.length" class="between heading">待处理 {{ pending.length }} 笔<text class="muted">未计入支出</text></view>
				<view v-if="busy || pending.length" class="panel">
					<button v-for="(p,i) in busy ? photos : pending" :key="p.clientId" class="row result" :disabled="busy" @click="handle(p)">
						<view class="thumb"><hako-photo :src="p.path" /></view>
						<view class="fill"><view class="ellipsis">{{ p.result?.merchant || '图片 ' + (i+1) }}</view>
							<view class="muted">{{ p.result ? p.result.reason || (p.result.status === 'posted' ? '已入账' : '待核对') : p.failed ? '上传或识别失败' : !busy ? '尚未识别' : i === position ? '识别中…' : '等待中' }}</view>
						</view>
						<text class="accent" v-if="!busy">{{ p.result ? '查看' : p.failed ? '重试' : '识别' }} ›</text>
					</button>
				</view>
				<view v-if="finished && posted.length">
					<view class="between heading">已入账 {{ posted.length }} 笔<button class="link" v-if="!retry.length" @click="undoBatch">撤销本批</button></view>
					<view class="panel">
						<button v-for="b in posted" :key="b.id" class="between result" @click="review(b)"><text class="fill ellipsis">{{ title(b) }}</text><text>−{{ money(b.amountCents) }}</text></button>
					</view>
				</view>
				<view class="footer">
					<button v-if="busy" class="pill soft" :disabled="stopped" @click="stopped = true">{{ stopped ? '完成当前图片后停止' : '停止后续识别' }}</button>
					<button v-else-if="remaining.length" class="pill" @click="run(remaining)">继续识别剩余 {{ remaining.length }} 张</button>
					<button v-else class="pill" @click="pending.length ? handle(pending[0]) : emit('close')">{{ pending.length ? '处理剩余 ' + pending.length + ' 笔' : '完成' }}</button>
				</view>
			</template>
			<template v-else>
				<view v-if="!photos.length" class="panel options">
					<view class="between intro">
						<view class="fill">
							<view class="heading">选择小票或支付截图</view>
							<view class="muted">每张图片对应一笔账单</view>
						</view>
						<image src="/static/life/diary.webp" mode="aspectFit" />
					</view>
					<view class="row pickers">
						<button class="fill" @click="pick('camera')"><hako-icon name="camera" :size="36" :color="theme.accent" />拍照<text class="muted">拍摄一张小票</text></button>
						<button class="fill" @click="pick('album')"><hako-icon name="photo" :size="36" color="#169379" />从相册选择<text class="muted">最多选 9 张</text></button>
					</view>
				</view>
				<view v-else-if="!retry.length">
					<view class="between heading">已选 {{ photos.length }} 张<button class="link" :disabled="photos.length >= 9" @click="pick('album')">＋ 继续添加</button></view>
					<view class="grid" :class="{ single: photos.length === 1 }">
						<view v-for="(p,i) in photos" :key="p.clientId" class="shot" @click="cropIndex = i">
							<hako-photo :src="p.path" :mode="photos.length === 1 ? 'aspectFit' : 'aspectFill'" />
							<button class="center remove" aria-label="移除图片" @click.stop="photos.splice(i,1)"><hako-icon name="x" color="#fff" :size="16" /></button>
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
					<button v-if="retry.length <= 1" class="between opt" @click="payer = payer === book.userId ? book.partnerId : book.userId">付款人<view class="row payer"><text class="ellipsis">{{ names[payer === book.userId ? 0 : 1] }}</text><hako-icon name="next" :size="16" /></view></button>
					<view v-if="retry.length <= 1" class="between opt">保留图片凭证<switch :color="theme.accent" :checked="keep" @change="keep = !keep" /></view>
					<view v-if="!keep && retry.length <= 1" class="muted">待处理时暂存供核对，入账或跳过后解除关联，由系统在 24 小时后清理无引用图片。</view>
					<view class="between opt">本批自动入账<switch :color="theme.accent" :checked="auto" @change="auto = !auto" /></view>
					<view class="muted">{{ auto ? '实付明确、对账通过且未发现重复时直接入账，可撤销。' : '每笔都先核对再保存。' }}</view>
				</view>
				<view class="notice">小票将交给云端 AI 识别。请先遮挡账号和姓名，金额不确定时需要你核对。</view>
				<view v-if="photos.length" class="footer"><button class="pill" @click="run(photos)"><hako-icon name="photo" color="#fff" />开始识别 {{ photos.length }} 张图片</button></view>
			</template>
		</view>
	</template>
</template>
<script setup lang="ts">
	import { computed,onUnmounted,ref } from 'vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { ledger,ledgerError,type Bill,type Month } from '@/api/ledger'
	import { ApiError } from '@/api/request'
	import { submissionId } from '@/api/records'
	import { imageBatch } from '@/api/images'
	import { useTheme } from '@/composables/useTheme'
	import { confirm,money,title,image } from './helpers'
	import Crop from './crop.vue'

	import type { PropType } from 'vue'
	const props = defineProps({
		space: { type: String,required: true },
		book: { type: Object as PropType<Month>,required: true },
		retry: { type: Array as PropType<Bill[]>,required: true },
		names: { type: Array as PropType<string[]>,required: true }
	})
	const emit = defineEmits<{ close: [];manual: [];review: [bill: Bill];saved:[bill: Bill];refresh: [] }>()
	type Photo = { path: string;clientId: string;prior?: Bill; result?: Bill; failed?: boolean }
	const photos = ref<Photo[]>(props.retry.map(prior => ({ path: image(prior.imageIds[0]),clientId: prior.clientId,prior })))
	const { theme } = useTheme()
	const api = ledger(props.space)
	const batchId = submissionId()
	const upload = imageBatch()
	const payer = ref(props.retry[0]?.payerId || props.book.userId)
	const keep = ref(props.retry[0]?.keepPhoto ?? true)
	const auto = ref(false)
	const busy = ref(false)
	const finished = ref(false)
	const stopped = ref(false)
	const paused = ref(false)
	const position = ref(0)
	const cropIndex = ref<number|null>(null)
	const posted = computed(() => photos.value.flatMap(p => p.result?.status === 'posted' ? [p.result] : []))
	const pending = computed(() => photos.value.filter(p => p.result?.status !== 'posted'))
	const remaining = computed(() => photos.value.filter(p => !p.result))
	const total = computed(() => posted.value.reduce((sum,b) => sum + b.amountCents,0))
	let closed = false
	onUnmounted(() => { closed = true })
	async function canLeave() {
		if (!finished.value || props.retry.length || !remaining.value.length) return true
		return confirm('离开本批识别？','还有 ' + remaining.value.length + ' 张图片未确认结果，离开后需重新选择。已保存的账单不受影响。','离开')
	}
	async function back() {
		if (busy.value) stopped.value = true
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
		paused.value = false
		stopped.value = false
		for (const p of targets) {
			if (stopped.value || closed) break
			if (p.result) continue
			position.value = photos.value.indexOf(p)
			p.failed = false
			try {
				const imageId = await upload(p.path,'receipt',props.space)
				if (closed) return
				p.result = await api.scan({
					clientId: p.clientId,imageId,batchId: p.prior?.batchId || batchId,auto: auto.value,
					keepPhoto: props.retry.length > 1 && p.prior ? p.prior.keepPhoto : keep.value,
					payerId: props.retry.length > 1 && p.prior ? p.prior.payerId : payer.value
				},p.prior)
				if (p.result.scanStopped) paused.value = true
			} catch (e) {
				p.failed = true
				ledgerError(e)
				if (e instanceof ApiError && (e.status === 0 || e.status === 401 || e.status === 429 || e.status >= 500)) {
					paused.value = true
				}
			}
			if (paused.value) break
		}
		if (closed) return
		busy.value = false
		finished.value = true
		if (!paused.value && photos.value.length === 1 && photos.value[0].result) {
			const b = photos.value[0].result
			if (b.status === 'posted') emit('saved',b)
			else emit('review',b)
		}
		emit('refresh')
	}
	function handle(photo: Photo) {
		if (photo.result) void review(photo.result)
		else void run([photo])
	}
	async function undoBatch() {
		const hint = remaining.value.length ? '未确认结果的图片需重新选择。' : ''
		if (!await confirm('撤销本批入账？','移除本批已入账 ' + posted.value.length + ' 笔，共 ' + money(total.value) + '。待处理记录保留。' + hint,'确认撤销')) return
		try { await api.undoBatch(batchId,posted.value); emit('close') }
		catch (e) { ledgerError(e) }
	}
</script>
<style scoped>
	.body { padding: 8px 16px calc(122px + env(safe-area-inset-bottom)); }
	.body .panel { border-radius: 24px; }
	.intro { gap: 8px; }
	.intro image { width: min(20vw,80px); height: min(20vw,80px); }
	.photos { gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
	.payer { max-width: 64%; gap: 4px; }
	.opt + .opt,.result + .result { border-top: 1px solid var(--line); }
	.body .footer { padding: 12px 16px max(20px,env(safe-area-inset-bottom)); background: #f8fbfffa; border-top: 1px solid #e9eef6; }
	.options,.summary { padding: 16px; margin-bottom: 12px; }
	.body .heading { margin: 8px 0; }
	.options .opt { width: 100%; height: 54px; font-weight: 600; }
	.pickers { margin-top: 16px; gap: 10px; }
	.pickers button { background: #e3f0ff; min-height: 130px; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 8px; border-radius: 16px; font-weight: 600; }
	.pickers button + button { background: #e3faf5; }
	.grid { display: grid; grid-template-columns: repeat(3,1fr); gap: 8px; }
	.shot { height: 115px; position: relative; border-radius: 14px; background: white; }
	.shot .remove { position: absolute; right: -3px; top: -3px; background: radial-gradient(circle,#111b 0 13px,transparent 14px); width: 44px; height: 44px; border-radius: 50%; }
	.single { grid-template-columns: 1fr; }
	.single .shot { height: 36vh; }
	.body .summary { background: linear-gradient(110deg,#e0fff7,#bcf6ef); }
	.amount { font-size: 34px; font-weight: 700; }
	.track { background: white; height: 8px; border-radius: 12px; }
	.track view { height: 100%; background: var(--accent); border-radius: inherit; transition: width .2s; }
	.body .result { width: 100%; padding: 12px; gap: 12px; }
	.thumb { flex: none; width: 56px; height: 56px; border-radius: 10px; }
</style>
