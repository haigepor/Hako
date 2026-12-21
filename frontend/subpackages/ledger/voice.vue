<template>
	<hako-header title="语音记账" intercept @back="back" />
	<view v-if="results.length" class="outcome">
		<view class="heading">{{ posted.length ? '已记入 ' + posted.length + ' 笔' : '请核对这次消费' }}</view>
		<view class="total" v-if="posted.length">{{ amount(sum) }}</view>
		<view class="muted" v-if="posted.length !== results.length">待核对的消费仅自己可见，暂不计入支出</view>
		<view class="panel list">
			<button hover-class="none" v-for="bill in results" :key="bill.id" class="row entry" @click="emit('review',bill)">
				<view class="fill"><view>{{ title(bill) }}</view>
					<view class="muted">{{ bill.category }} · {{ bill.status === 'posted' ? '已入账' : bill.duplicateId ? '疑似重复' : '待核对' }}</view>
				</view>
				<text>{{ bill.amountCents ? amount(bill.amountCents) : '补金额' }}</text>
				<hako-icon name="next" :size="16" color="#71717a" />
			</button>
		</view>
		<view class="footer actions">
			<button hover-class="none" v-if="posted.length" class="pill soft" :disabled="undoing" @click="undo">撤销入账</button>
			<button hover-class="none" class="pill" :disabled="undoing" @click="back">返回账本</button>
		</view>
	</view>
	<view v-else class="voice">
		<view class="row state">
			<view class="dot" :class="{ live: listening }" />
			<text>{{ label }}</text>
			<text v-if="listening" class="clock">00:{{ seconds < 10 ? '0' : '' }}{{ seconds }}</text>
		</view>
		<view class="script">
			<textarea v-if="editing" v-model="text" :focus="editing" :maxlength="600" placeholder="说说今天花了多少钱" />
			<scroll-view v-else scroll-y :scroll-into-view="tail" class="words">
				<view v-if="text"><text v-for="(part,i) in parts" :key="i" :class="{ accent:i%2 === 1 }">{{ part }}</text><text v-if="listening" class="caret" /></view>
				<view v-else-if="listening || busy" class="placeholder">{{ listening ? '说说今天的消费…' : '正在整理录音…' }}</view>
				<view v-else>今天花了多少钱？<view class="example">试试说「早餐 12 元，地铁 3 元，下午喝咖啡花了 16 块 5 毛。」</view></view>
				<view :id="tail" class="end" />
			</scroll-view>
		</view>
		<view v-if="error" class="error">{{ error }}</view>
		<button hover-class="none" v-if="denied" class="touch accent" open-type="openSetting" @opensetting="denied = false">打开麦克风权限设置</button>
		<view class="row mode">
			<hako-icon name="book" :size="20" :color="theme.accent" />
			<text>自动入账</text>
			<text class="fill muted">{{ auto ? '疑似重复先核对' : '确认后再入账' }}</text>
			<switch :checked="auto" :color="theme.accent" :disabled="busy" @change="auto = !auto" />
		</view>
		<view v-if="editing" class="actions">
			<button hover-class="none" class="pill soft" :disabled="busy" @click="reset">取消</button>
			<button hover-class="none" class="pill" :disabled="!text.trim() || busy" @click="submit">分析并记账</button>
		</view>
		<view v-else class="dock">
			<view v-if="listening || busy" class="wave" aria-hidden="true">
				<view v-for="(bar,i) in wave" :key="i" class="bar" :style="bar" />
			</view>
			<view v-else class="hint">最多 45 秒 · 可一次说多笔</view>
			<view class="row controls">
				<button v-if="showSides" class="side" hover-class="none" @click="canRetake ? cancel(false) : text ? reset() : edit()">
					<view class="round center"><hako-icon :name="canRetake || text ? 'x' : 'edit'" color="#52627a" :size="21" /></view>
					<text>{{ canRetake ? '取消' : text ? '清空' : '文字输入' }}</text>
				</button>
				<view v-else class="side" />
				<button hover-class="none" class="record center" :disabled="busy" :aria-label="listening ? '结束录音' : '开始录音'"
					@touchstart="touch" @touchend="release" @touchcancel="cancel(false)" @click="tap">
					<view v-if="listening" class="square" />
					<view v-else-if="busy" class="spinner" />
					<hako-icon v-else name="microphone" :size="34" color="#fff" />
				</button>
				<button v-if="showSides" class="side" hover-class="none" @click="canRetake ? cancel(true) : text ? edit() : examples()">
					<view class="round center"><hako-icon :name="canRetake ? 'retry' : text ? 'edit' : 'menu'" color="#52627a" :size="21" /></view>
					<text>{{ canRetake ? '重录' : text ? '修改' : '示例' }}</text>
				</button>
				<view v-else class="side" />
			</view>
			<view class="muted">{{ busy ? label : listening ? held ? '松开结束录音' : '点击结束录音' : '点击开始，或按住说话' }}</view>
		</view>
		<view v-if="!listening && !busy && !editing" class="privacy">录音由 Command Code 转交 MiMo 转写，请勿说出账号或密码。仅入账结果与另一半共享。</view>
	</view>
</template>

<script setup lang="ts">
	import { computed, onUnmounted, ref, watch } from 'vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { ledger, ledgerMessage, ledgerError, type Bill } from './api'
	import { submissionId } from '@/api/records'
	import { useTheme } from '@/composables/useTheme'
	import { confirm, money, title } from './helpers'
	import { audioFile, record, stopRecording } from './recorder'

	const props = defineProps<{ space:string; recording:boolean; visible:boolean; hiddenAmounts:boolean }>()
	const emit = defineEmits<{ close:[]; review:[bill:Bill]; refresh:[] }>()
	const api = ledger(props.space)
	const { theme } = useTheme()
	const auto = ref(true)
	const text = ref('')
	const editing = ref(!props.recording)
	const results = ref<Bill[]>([])
	const posted = computed(() => results.value.filter(r => r.status === 'posted'))
	const sum = computed(() => posted.value.reduce((s,b) => s + b.amountCents,0))
	const amount = (value:number) => props.hiddenAmounts ? '••••' : money(value)
	const undoing = ref(false)
	const error = ref('')
	const denied = ref(false)
	const seconds = ref(0)
	const held = ref(false)
	const phase = ref<'idle'|'starting'|'recording'|'final'|'analysis'>('idle')
	const listening = computed(() => phase.value === 'recording')
	const canRetake = computed(() => listening.value || phase.value === 'final')
	const showSides = computed(() => canRetake.value || phase.value === 'idle')
	const busy = computed(() => !listening.value && phase.value !== 'idle')
	const label = computed(() => ({
		idle: editing.value ? '输入今天的消费' : '准备录音', starting:'准备麦克风', recording:'正在听',
		final:'正在校对全文', analysis:'正在拆分消费'
	})[phase.value])
	const parts = computed(() => text.value.replace(/([，。；])(?=.)/g,'$1\n').split(/(\d+(?:\.\d+)?|[零一二两三四五六七八九十百千万]+(?=元|块|角|毛|分))/g))
	const tail = computed(() => 'bottom' + text.value.length)
	const wave = Array.from({ length:43 },(_,i) => ({
		height:(5 + 40*Math.sin(i*Math.PI/42)*(.35+.65*Math.pow(Math.cos(i*.3),2)))+'px',
		animationDelay:-(i%11)*.083+'s', background:'rgb('+ (69-i) +',' + (217-i*2) +','+(174+i*1.9)+')'
	}))
	let generation = 0
	let batchId = submissionId()
	let submitted = ''
	let timer: ReturnType<typeof setInterval> | undefined
	let holdTimer: ReturnType<typeof setTimeout> | undefined
	let suppressUntil = 0
	let restart = false
	let disposed = false
	let stopping = false

	function examples() {
		uni.showModal({
			title:'可以这样说',showCancel:false,confirmText:'知道了',
			content:'单笔：今天买水果花了 28 元 5 角。\n多笔：午饭 32 元，打车 18 元。\n说出每笔用途和实付金额，不必再报总价。'
		})
	}

	function edit() {
		editing.value = true
		error.value = ''
	}
	function reset() {
		editing.value = !props.recording
		text.value = error.value = submitted = ''
		seconds.value = 0
	}
	function touch() {
		if (phase.value !== 'idle') return
		holdTimer = setTimeout(() => {
			held.value = true
			begin()
		},350)
	}
	function release() {
		clearTimeout(holdTimer)
		if (!held.value) return
		suppressUntil = Date.now()+500
		held.value = false
		if (listening.value) finish()
		else if (phase.value === 'starting') cancel(false)
	}
	function tap() {
		if (Date.now() < suppressUntil) return
		if (listening.value) finish()
		else if (phase.value === 'idle') begin()
	}
	function begin() {
		if (disposed || !props.visible || phase.value !== 'idle') return
		reset()
		denied.value = false
		const id = ++generation
		phase.value = 'starting'
		uni.authorize({
			scope:'scope.record',
			success() {
				if (generation !== id) return
				capture(id)
			},
			fail() {
				if (generation !== id) return
				phase.value = 'idle'
				denied.value = true
				error.value = '麦克风未授权，也可以使用键盘输入。'
			}
		})
	}
	function capture(id:number) {
		let bytes = new Uint8Array(0)
		let pending = false
		let last = 0
		let started = 0
		record({
			started() {
				if (generation !== id) return stopRecording()
				started = Date.now()
				phase.value = 'recording'
				timer = setInterval(() => { seconds.value = Math.min(45,Math.floor((Date.now()-started)/1000)) },500)
			},
			async frame(chunk) {
				if (generation !== id || !listening.value) return
				// Send cumulative audio, never append two overlapping transcripts.
				const next = new Uint8Array(bytes.length + chunk.byteLength)
				next.set(bytes)
				next.set(new Uint8Array(chunk),bytes.length)
				bytes = next
				if (pending || Date.now()-last < 5000) return
				pending = true
				last = Date.now()
				try {
					const words = await api.transcribe(uni.arrayBufferToBase64(next.buffer),true)
					if (generation === id && listening.value) { text.value = words; error.value = '' }
				} catch {
					if (generation === id && listening.value) error.value = '字幕暂未更新，结束后会用完整录音校对。'
				} finally { pending = false }
			},
			stopped(path) {
				stopping = false
				clearInterval(timer)
				if (restart) { restart = false; phase.value = 'idle'; begin(); return }
				if (generation !== id) return
				if (!started || Date.now()-started < 800) {
					phase.value = 'idle'
					error.value = '录音太短，请再说一次。'
					return
				}
				void finalize(path,id)
			},
			failed() {
				stopping = false
				clearInterval(timer)
				if (generation !== id && !restart) return
				restart = false
				phase.value = 'idle'
				error.value = '录音中断，请重试或使用文字输入。'
			}
		})
	}
	function finish() {
		stopping = true
		phase.value = 'final'
		stopRecording()
	}
	function cancel(again:boolean) {
		clearTimeout(holdTimer)
		held.value = false
		restart = again
		if (!canRetake.value && phase.value !== 'starting') return
		generation++
		clearInterval(timer)
		if (phase.value === 'final' && !stopping) {
			restart = false
			phase.value = 'idle'
			reset()
			if (again) begin()
			return
		}
		phase.value = again ? 'starting' : 'idle'
		reset()
		if (!stopping) stopRecording()
	}
	async function finalize(path:string,id:number) {
		phase.value = 'final'
		error.value = ''
		try {
			const audio = await audioFile(path)
			if (id !== generation) return
			const words = await api.transcribe(audio)
			if (id !== generation) return
			text.value = words
			await submit()
		} catch (err) {
			if (id !== generation) return
			phase.value = 'idle'
			error.value = ledgerMessage(err) + (text.value ? '。当前仅有部分字幕，请核对后再提交。' : '')
		}
	}
	async function submit() {
		if (phase.value === 'analysis' || !text.value.trim()) return
		phase.value = 'analysis'
		editing.value = false
		error.value = ''
		if (submitted !== text.value) { batchId = submissionId(); submitted = text.value }
		try {
			results.value = await api.voice(text.value,batchId,auto.value)
			if (!disposed) emit('refresh')
		} catch (err) {
			error.value = ledgerMessage(err)
			editing.value = true
		} finally { phase.value = 'idle' }
	}
	function back() {
		if (phase.value === 'analysis' || undoing.value) return uni.showToast({ title:'账单处理中，请稍候',icon:'none' })
		cancel(false)
		generation++
		emit('close')
	}
	async function undo() {
		if (undoing.value || !await confirm('撤销本次入账？','移除这次已入账的消费，待核对记录会保留。','撤销')) return
		undoing.value = true
		try { await api.undoBatch(batchId,posted.value); emit('close') }
		catch (err) { ledgerError(err) }
		finally { undoing.value = false }
	}
	watch(() => props.visible,visible => { if (!visible) cancel(false) })
	onUnmounted(() => { disposed = true; cancel(false); generation++ })
</script>

<style scoped>
	.voice { min-height: calc(100vh - 94px); box-sizing: border-box; display: flex; flex-direction: column; padding: 0 14px var(--safe); }
	.state { margin: clamp(18px,5vh,54px) 12px 0; gap: 9px; color: #253851; font-size: 16px; font-weight: 550; }
	.clock { font-variant-numeric: tabular-nums; }
	.dot { border-radius: 50%; width: 10px; height: 10px; background: #a9bdd2; }
	.dot.live { background: #37dfae; }
	.script { margin: 24px 12px 8px; flex: 1; min-height: 146px; position: relative; }
	.words,.script textarea { position: absolute; inset: 0; width: 100%; height: 100%; font-size: clamp(21px,6.4vw,27px); font-weight: 550; line-height: 1.68; overflow-wrap: anywhere; }
	.caret { display: inline-block; height: 1em; width: 2px; margin-left: 3px; vertical-align: -.12em; background: var(--accent); }
	.example,.placeholder { font-size: 18px; line-height: 1.7; color: #707e94; margin-top: 10px; font-weight: 400; }
	.end { height: 4px; }
	.voice .mode { padding: 20px 10px 26px; gap: 9px; font-weight: 600; }
	.mode switch { transform: scale(.8); transform-origin: right; }
	.mode .muted { font-size: 12px; }
	.error { color: #96530a; padding: 0 12px; font-size: 14px; }
	.dock { border-radius: 30px; background: #fff; box-shadow: 0 8px 24px #20395b0d; padding: 18px 16px; text-align: center; }
	.wave,.hint { display: flex; align-items: center; justify-content: center; height: 46px; gap: 1.35%; font-size: 15px; color: #52627a; }
	.bar { background: #40cdaa; width: 3px; border-radius: 6px; animation: wave .85s ease-in-out infinite alternate; }
	@keyframes wave { from { transform: scaleY(.3); } to { transform: scaleY(1); } }
	.controls { margin: 22px 0 14px; justify-content: space-around; }
	.controls .side {
		width: 72px;
		height: 76px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 7px;
		background: transparent;
		color: #52627a;
		font-size: 13px;
		line-height: 18px;
	}
	.side .round { width: 44px; height: 44px; border-radius: 50%; background: #f1f5fa; }
	.controls .record { width: 76px; height: 76px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 8px var(--tint); }
	.square { width: 23px; height: 23px; border-radius: 6px; background: white; }
	.spinner { width: 22px; height: 22px; border-radius: 50%; border: 3px solid #ffffff60; border-top-color: white; animation: spin .8s linear infinite; }
	@keyframes spin { to { transform: rotate(360deg); } }
	.privacy { color: var(--quiet); margin: 14px 12px 0; font-size: 12px; line-height: 18px; }
	.outcome { padding: 36px 16px 130px; text-align: center; }
	.total { font-size: 34px; font-weight: 700; margin: 8px 0; }
	.list { margin-top: 24px; padding: 0 16px; }
	.list .entry { width: 100%; height: auto; margin: 0; box-sizing: border-box; padding: 14px 0; text-align: left; gap: 6px; font-weight: 600; }
	.entry + .entry { border-top: 1px solid var(--line); }
	.entry .muted { margin-top: 4px; }
</style>
