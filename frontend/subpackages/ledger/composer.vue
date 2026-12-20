<template>
	<hako-header :title="refund ? '记录退款' : review ? '核对账单' : bill ? '编辑账单' : '手动记账'" intercept @back="back" />
	<view class="form">
		<view v-if="refund && bill" class="panel row summary"><text class="symbol">{{ icon }}</text>
			<view class="fill"><view class="ellipsis heading">{{ title(bill) }}</view><view class="ellipsis sub">{{ who(bill.payerId) }}支付 · {{ when(bill.spentAt) }}</view></view>
			<view class="limit"><view class="sub">可退金额</view>{{ money(net(bill)) }}</view></view>
		<template v-if="review && bill">
			<view v-if="bill.imageIds.length" class="receipt" @click="preview = 0"><hako-photo :src="image(bill.imageIds[0])" mode="aspectFit" /></view>
			<view class="review-hint">{{ bill.reason || '请核对实付金额和商品分类' }}</view>
			<view v-if="bill.candidates.length" class="chips"><button hover-class="none" v-for="n in bill.candidates" :key="n" class="chip" :class="{ chosen: n === amount }" @click="setAmount(n)"><hako-icon v-if="n === amount" name="checkCircle" :size="16" :color="theme.accent" />{{ money(n) }}</button></view>
		</template>
		<view class="amount" :class="{ invalid: !!warning }">
			<view class="between"><text>{{ refund ? '退款金额' : '支出金额' }}</text>
				<button hover-class="none" v-if="refund && bill" class="accent touch" @click="setAmount(net(bill))">全部退回</button>
				<button hover-class="none" v-else-if="input && keys" class="clear center touch" aria-label="清空金额" @click="input = ''"><hako-icon name="x" :size="17" color="#385959" /></button>
				<button hover-class="none" v-else class="clear center touch" aria-label="编辑金额" @click="keys = true"><hako-icon name="edit" :size="17" color="#385959" /></button>
			</view>
			<button hover-class="none" class="value row" :class="{ faint: !input, over: !!warning, compact: input.length > 8 }" @click="keys = !keys" aria-label="切换数字键盘"><text>¥</text>{{ input || '0.00' }}<view v-if="keys" class="cursor" /></button>
			<view v-if="warning" class="error">{{ warning }}</view>
			<view v-else-if="refund && bill" class="after">退款后支出 {{ money(net(bill) - amount) }}</view>
		</view>
		<view v-if="!refund" class="panel picker">
			<button hover-class="none" class="between touch" @click="categoryIndex = -1"><text class="heading">快捷分类</text><view class="row muted">{{ isQuick ? '全部' : form.category }}<hako-icon name="next" :size="14" /></view></button>
			<button hover-class="none" v-if="!options.length" class="quick-hint row touch" @click="categoryIndex = -1">
				<hako-icon name="add" :size="18" :color="theme.accent" />在「管理」中添加常用分类
			</button>
			<view v-else class="row">
				<button hover-class="none" v-for="c in options" :key="c.name" class="fill option" :class="{ chosen: form.category === c.name }" @click="form.category = c.name">
					<view class="symbol">{{ c.icon }}</view><view class="ellipsis">{{ c.name }}</view><view v-if="form.category === c.name" class="tick"><hako-icon name="checkCircle" :size="16" :color="theme.accent" /></view>
				</button>
			</view>
		</view>
		<view class="panel">
			<button hover-class="none" v-if="!refund" class="entry row" @click="payer = true"><text class="fill">付款人</text><image class="avatar" :src="avatar(form.payerId)" mode="aspectFill" /><text class="selected-name ellipsis">{{ who(form.payerId) }}</text><hako-icon name="next" :size="14" /></button>
			<view class="entry row">
				<text class="fill">{{ refund ? '退款' : '消费' }}时间</text>
				<picker mode="date" class="date-control" :start="refund && bill ? bill.spentAt.slice(0,10) : '1900-01-01'" :value="form.spentAt.slice(0,10)" :end="now().slice(0,10)" @change="form.spentAt = $event.detail.value + form.spentAt.slice(10)">{{ form.spentAt.slice(0,10) === now().slice(0,10) ? '今天' : form.spentAt.slice(0,10) }}</picker>
				<picker mode="time" class="date-control" :value="form.spentAt.slice(11)" @change="form.spentAt = form.spentAt.slice(0,11) + $event.detail.value">{{ form.spentAt.slice(11) }}</picker><hako-icon name="next" :size="14" />
			</view>
			<view v-if="review || form.merchant" class="entry row"><text>商家</text><input v-model="form.merchant" maxlength="80" class="fill" @focus="keys = false" placeholder="填写商家" /></view>
			<view class="entry row"><hako-icon name="edit" :size="16" /><input v-model="form.note" class="fill" maxlength="100" :placeholder="refund ? '添加退款备注' : '添加备注'" @focus="keys = false" />
				<button hover-class="none" v-if="!refund && (!review || bill?.keepPhoto)" class="touch center" aria-label="添加凭证" @click="choose"><hako-icon name="camera" /></button>
			</view>
			<view v-if="paths.length && (!review || bill?.voice || paths.length > 1)" class="row thumbs">
				<view class="photo" v-for="(path,i) in paths" :key="path" @click="preview = i"><hako-photo :src="path" />
					<button hover-class="none" class="remove center" aria-label="移除图片" v-if="!review || bill?.voice || i !== 0" @click.stop="paths.splice(i,1)"><hako-icon name="x" color="white" :size="16" /></button>
				</view>
			</view>
		</view>
		<view v-if="keys && bill && !refund" class="keypad">
			<button v-for="key in pad" :key="key" hover-class="none" @click="input = keypad(input,key)">{{ key }}</button>
		</view>
		<view v-if="!refund && (bill?.batchId && !bill.voice || form.items.length)" class="panel">
			<view class="between entry heading">商品明细<button hover-class="none" v-if="form.items.length < 100" class="link" @click="editItem(form.items.length)">＋ 补一项</button></view>
			<view v-if="form.items.length" class="notice">点商品调整名称或小计，点分类单独修改。月报按商品分类分摊实付。</view>
			<view v-if="form.items.length > 1" class="row entry">
				<text class="fill muted">整单分类 · {{ form.category }}</text>
				<button hover-class="none" class="link" @click="applyCategory">应用到全部商品</button>
			</view>
			<view v-for="(line,i) in form.items" :key="i" class="row entry">
				<button hover-class="none" class="fill item-name" @click="editItem(i)">{{ line.name }}</button>
				<button hover-class="none" class="link row item-link" @click="categoryIndex = i">{{ line.category }}<hako-icon name="down" :color="theme.accent" :size="14" /></button>
				<button hover-class="none" class="row item-link" @click="editItem(i)">{{ money(line.amountCents) }}<hako-icon name="edit" :color="theme.accent" :size="14" /></button>
			</view>
			<view v-if="form.items.length && gross !== amount" class="between entry">{{ gross > amount ? '明细高于实付' : '明细低于实付' }}<text>{{ money(Math.abs(gross-amount)) }}</text></view>
			<view v-if="form.items.length && gross !== amount" class="notice">请核对优惠、运费和缺漏项。</view>
		</view>
		<view v-if="refund" class="notice">仅记录已收到的退款，不会发起转账</view>
		<view v-if="last" class="between saved">上一笔 {{ money(last.amountCents) }} 已保存<button hover-class="none" @click="undoLast">撤销</button></view>
		<view v-if="keys && (!bill || refund)" class="keypad">
			<button v-for="key in pad" :key="key" hover-class="none" @click="input = keypad(input,key)">{{ key }}</button>
		</view>
		<view class="footer actions">
			<button hover-class="none" v-if="!bill" class="pill soft" :disabled="disabled" @click="submit(true)">再记一笔</button>
			<button hover-class="none" class="pill" :disabled="disabled" @click="submit(false)">{{ busy ? '保存中…' : refund ? '保存退款记录' : review ? '确认入账 ' + money(amount) : bill ? '保存修改' : '保存' }}</button>
		</view>
	</view>
	<hako-sheet v-if="editing" :title="editing.index === form.items.length ? '补充商品' : '修改商品'" @close="editing = null">
		<view class="heading">商品名称</view>
		<input v-model="editing.name" class="field" maxlength="60" placeholder="填写小票上的商品名" />
		<view class="heading">本行小计（元）</view>
		<input v-model="editing.subtotal" class="field" type="digit" placeholder="不扣除整单优惠" />
		<view class="actions">
			<button hover-class="none" v-if="editing.index < form.items.length" class="pill danger" @click="form.items.splice(editing.index,1); editing = null">移除商品</button>
			<button hover-class="none" class="pill" :disabled="!validItem" @click="saveItem">确定</button>
		</view>
	</hako-sheet>
	<hako-sheet v-if="payer" title="选择付款人" @close="payer = false">
		<button hover-class="none" v-for="id in [book.userId,book.partnerId]" :key="id" class="row person" :class="{ chosen: id === form.payerId }" @click="form.payerId = id; payer = false">
			<image class="avatar" :src="avatar(id)" mode="aspectFill" /><text class="fill ellipsis">{{ who(id) }}{{ id === book.userId ? '（我）' : '' }}</text>
			<hako-icon v-if="id === form.payerId" name="checkCircle" :color="theme.accent" />
		</button>
		<view class="notice">付款人不影响账单的记录人</view>
	</hako-sheet>
	<categories v-if="categoryIndex !== null" :book="book" :space="space" :selected="categoryIndex === -1 ? form.category : form.items[categoryIndex].category" @close="categoryIndex = null" @choose="selectCategory" @updated="emit('refresh')" />
	<hako-gallery v-if="preview !== null" :photos="paths" :start="preview" @close="preview = null" />
</template>
<script setup lang="ts">
	import { computed,ref } from 'vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoGallery from '@/components/hako-gallery/hako-gallery.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import Categories from './categories.vue'
	import { useTheme } from '@/composables/useTheme'
	import { ledger,ledgerError,type Bill,type Month,type Fields } from './api'
	import { ApiError } from '@/api/request'
	import { submissionId } from '@/api/records'
	import { imageBatch } from '@/api/images'
	import { confirm,fields,image,keypad,money,net,now,title,when } from './helpers'

	import type { PropType } from 'vue'
	const props = defineProps({
		space: { type: String,required: true },
		book: { type: Object as PropType<Month>,required: true },
		bill: Object as PropType<Bill>,
		refund: Boolean,
		names: { type: Array as PropType<string[]>,required: true },
		avatars: { type: Array as PropType<string[]>,required: true }
	})
	const emit = defineEmits<{ saved: [result: Bill,prior?: Bill]; close: []; refresh: [] }>()
	const { theme } = useTheme()
	const api = ledger(props.space)
	const review = !!props.bill && props.bill.status !== 'posted'
	const blank = (): Fields => ({ amountCents: 0,spentAt: now(),note: '',merchant: '',category: '餐饮',payerId: props.book.userId,imageIds: [],items: [] })
	const form = ref(props.bill && !props.refund ? fields(props.bill) : blank())
	const paths = ref(form.value.imageIds.map(image))
	const input = ref(form.value.amountCents ? (form.value.amountCents / 100).toFixed(2) : '')
	const keys = ref(!props.bill || props.refund || !props.bill.amountCents)
	const amount = computed(() => Math.round(Number(input.value) * 100))
	const gross = computed(() => form.value.items.reduce((sum,i) => sum + i.amountCents,0))
	const warning = computed(() => {
		if (!props.bill) return ''
		const remaining = net(props.bill)
		const refunded = props.bill.amountCents - remaining
		if (props.refund && amount.value > remaining) return '最多可退 ' + money(remaining)
		if (!props.refund && amount.value < refunded) return '不得低于已退金额 ' + money(refunded)
		return ''
	})
	const busy = ref(false)
	const disabled = computed(() => busy.value || !!warning.value || !amount.value)
	const pad = ['1','2','3','4','5','6','7','8','9','.','0','⌫']
	const payer = ref(false)
	const preview = ref<number|null>(null)
	const categoryIndex = ref<number|null>(null)
	const editing = ref<{ index:number; name:string; subtotal:string } | null>(null)
	const validItem = computed(() => editing.value?.name.trim() && /^\d{1,7}(\.\d{1,2})?$/.test(editing.value.subtotal))
	function editItem(index: number) {
		const line = form.value.items[index]
		editing.value = { index,name: line?.name ?? '',subtotal: line ? (line.amountCents / 100).toFixed(2) : '' }
		keys.value = false
	}
	function saveItem() {
		if (!editing.value || !validItem.value) return
		const { index,name,subtotal } = editing.value
		const category = form.value.items[index]?.category ?? form.value.category
		form.value.items.splice(index,1,{ name:name.trim(),category,amountCents: Math.round(Number(subtotal) * 100) })
		editing.value = null
	}
	const options = computed(() => props.book.categories.filter(c => c.quick))
	const isQuick = computed(() => options.value.some(c => c.name === form.value.category))
	const icon = computed(() => props.book.categories.find(c => c.name === props.bill?.category)?.icon)
	const last = ref<Bill>()
	const who = (id: string) => props.names[id === props.book.userId ? 0 : 1]
	const avatar = (id: string) => props.avatars[id === props.book.userId ? 0 : 1]
	const upload = imageBatch()
	let clientId = submissionId()
	function setAmount(n: number) {
		input.value = (n / 100).toFixed(2)
		keys.value = false
	}
	async function applyCategory() {
		const category = form.value.category
		if (await confirm('统一商品分类？','将本单全部商品改为「' + category + '」，保存账单后生效。','统一分类')) {
			for (const item of form.value.items) item.category = category
		}
	}
	function selectCategory(name: string) {
		const index = categoryIndex.value
		if (index === -1) form.value.category = name
		else if (index !== null) form.value.items[index].category = name
		categoryIndex.value = null
	}
	function choose() {
		if (paths.value.length >= 3) return uni.showToast({ title: '最多添加 3 张凭证',icon: 'none' })
		uni.chooseImage({ count: 3 - paths.value.length,success: r => { paths.value.push(...r.tempFilePaths) } })
	}
	const labels: Record<keyof Fields,string> = { amountCents:'金额',spentAt:'时间',category:'分类',note:'备注',merchant:'商家',payerId:'付款人',items:'商品明细',imageIds:'凭证' }
	const keysOfFields = Object.keys(labels) as (keyof Fields)[]
	function display(data: Fields,key: keyof Fields) {
		if (key === 'amountCents') return money(data[key])
		if (key === 'payerId') return who(data[key])
		if (key === 'imageIds') return data[key].length + ' 张'
		if (key === 'items') return data.items.map(i => i.name + ' ' + money(i.amountCents) + ' · ' + i.category).join('、') || '无'
		return data[key] || '空'
	}
	function changed(a: Fields,b: Fields,key: keyof Fields) {
		return JSON.stringify(a[key]) !== JSON.stringify(b[key])
	}
	async function back() {
		if (busy.value) return
		if (props.bill && !props.refund) {
			const old = fields(props.bill)
			const next = { ...form.value,amountCents: amount.value,imageIds: paths.value }
			const diff = keysOfFields.filter(k => k === 'imageIds' ? JSON.stringify(paths.value) !== JSON.stringify(old.imageIds.map(image)) : changed(old,next,k))
			const text = diff.map(k => labels[k] + '：' + display(old,k) + ' → ' + display(next,k)).join('\n')
			if (text && !await confirm('放弃这次修改？',text,'放弃修改')) return
		}
		emit('close')
	}
	async function undoLast() {
		if (!last.value || busy.value) return
		try { await api.remove(last.value); last.value = undefined; emit('refresh') }
		catch (e) { ledgerError(e) }
	}
	async function edit(prior: Bill,data: Fields) {
		try {
			if (prior.status === 'duplicate' && !await confirm('仍要新增这笔支出？','已有相似账单。继续将再计入 ' + money(data.amountCents) + '，不会覆盖原账单。','仍要入账')) return
			const saved = await api.save(prior,data,prior.status === 'duplicate')
			emit('saved',saved,prior)
		} catch (err) {
			if (!(err instanceof ApiError && err.code === 'bill_changed')) throw err
			const current = await api.get(prior.id)
			if (prior.status !== 'posted' || current.status !== 'posted') throw err
			const old = fields(prior)
			const merged = fields(current)
			for (const key of keysOfFields) {
				if (!changed(old,data,key)) continue
				if (changed(old,merged,key) && changed(data,merged,key) && !await confirm('双方都修改了' + labels[key],
					'当前：' + display(merged,key) + '\n我的：' + display(data,key) + '\n取消则保留当前值。','用我的')) continue
				Object.assign(merged,{ [key]: data[key] })
			}
			if (await confirm('保存合并后的账单？','未冲突的字段保留双方各自的修改。','保存')) {
				emit('saved',await api.save(current,merged),current)
			}
		}
	}
	async function submit(more: boolean) {
		if (disabled.value) return
		busy.value = true
		try {
			if (props.refund && props.bill) {
				if (amount.value === net(props.bill) && !await confirm('记录全额退款？','本次退款 ' + money(amount.value) + '，实际支出将归零，保留原账单和凭证。','确认记录')) return
				const result = await api.refund(props.bill,{ amountCents: amount.value,spentAt: form.value.spentAt,note: form.value.note })
				emit('saved',result)
				return
			}
			const imageIds = []
			for (const path of paths.value) imageIds.push(await upload(path,'receipt',props.space))
			const data = { ...form.value,imageIds,amountCents: amount.value }
			if (props.bill) return await edit(props.bill,data)
			const saved = await api.create(clientId,data)
			if (!more) return emit('saved',saved)
			last.value = saved
			clientId = submissionId()
			form.value = { ...blank(),payerId: data.payerId,category: data.category }
			paths.value = []
			input.value = ''
			keys.value = true
			emit('refresh')
		} catch (e) { ledgerError(e) }
		finally { busy.value = false }
	}
</script>
<style scoped>
	.form { padding: 8px 16px calc(124px + env(safe-area-inset-bottom)); font-variant-numeric: tabular-nums; }
	.form .panel, .amount { margin-bottom: 12px; border-radius: 22px; }
	.amount { background: linear-gradient(115deg,#e6fff8,#c8f7f1); padding: 4px 16px 14px; font-weight: 600; border: 1px solid white; box-shadow: 0 5px 12px #aee7dc36; }
	.amount .between { font-size: 16px; }
	.amount .clear { margin-right: -10px; }
	.amount .after { font-size: 14px; color: #38645a; font-weight: 500; }
	.amount.invalid { background: linear-gradient(115deg,#fff5f1,#ffe5df); }
	.form .value { font-size: 40px; font-weight: 700; width: 100%; gap: 3px; min-height: 50px; line-height: 1.22; }
	.value text { font-size: 28px; }
	.form .compact { font-size: 32px; }
	.form .faint { color: #73918c; }
	.form .over { color: #cf243a; }
	.cursor { background: var(--accent); height: 34px; width: 2px; }
	.picker { padding: 3px 12px 12px; }
	.picker .between { width: 100%; padding: 0 4px; }
	.picker .quick-hint { justify-content: center; width: 100%; gap: 4px; font-size: 14px; border-radius: 14px; color: var(--accent); background: var(--tint); }
	.picker .option { min-width: 0; position: relative; border-radius: 14px; font-size: 14px; text-align: center; padding: 5px 2px; }
	.symbol { font-size: 30px; }
	.tick { position: absolute; right: 1px; top: 1px; }
	.form .entry { min-height: 50px; height: auto; gap: 8px; }
	.form button.entry { width: calc(100% - 32px); }
	.form .avatar,.person .avatar { width: 34px; height: 34px; }
	.person { gap: 10px; min-height: 60px; padding: 8px 12px; border-radius: 16px; width: 100%; }
	.selected-name { max-width: 48%; }
	.date-control { min-height: 44px; line-height: 44px; min-width: 46px; text-align: center; }
	.item-name { overflow-wrap: anywhere; padding: 12px 0; min-height: 44px; text-align: left; }
	.item-link { gap: 4px; min-height: 44px; }
	.keypad { display: grid; grid-template-columns: repeat(3,1fr); gap: 6px; margin: 12px 0; }
	.keypad button { height: clamp(44px,6vh,54px); background: white; border-radius: 12px; text-align: center; font-size: 24px; font-weight: 600; box-shadow: 0 2px 4px #1826470a; }
	.thumbs { padding: 12px; gap: 8px; }
	.photo { width: 82px; height: 82px; position: relative; border-radius: 12px; }
	.photo .remove { position: absolute; top: -6px; right: -6px; width: 44px; height: 44px; border-radius: 50%; background: radial-gradient(circle,#17203bd9 0 12px,transparent 13px); }
	.receipt { height: 170px; border-radius: 20px; background: #e7edf5; }
	.review-hint { color: #74440e; background: #fff4de; padding: 12px; border-radius: 14px; margin: 12px 0; }
	.chips { margin-bottom: 12px; }
	.chips .chip { min-height: 44px; gap: 6px; font-size: 16px; }
	.chips .chip:not(.chosen) { background: white; }
	.saved { background: #1e2a3e; border-radius: 14px; padding: 4px 12px; color: white; }
	.saved button { color: #90c7ff; height: 44px; min-width: 48px; text-align: center; }
	.summary { padding: 16px; gap: 10px; }
	.sub { font-size: 13px; color: #657080; }
	.limit { text-align: right; font-size: 18px; font-weight: 600; }
	.limit .sub { font-weight: 400; }
	.form .footer { padding: 12px 16px max(20px,env(safe-area-inset-bottom)); background: #f8fbfffa; border-top: 1px solid #e9eef6; }
	.form .actions .pill:last-child { flex: 1.5; }
	@media (max-width: 350px) {
		.form .compact { font-size: 28px; }
		.form .entry { gap: 5px; margin: 0 12px; }
		.form button.entry { width: calc(100% - 24px); }
		.symbol { font-size: 26px; }
		.picker { padding: 2px 8px 8px; }
	}
</style>
