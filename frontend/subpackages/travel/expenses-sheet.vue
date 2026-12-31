<template>
	<hako-sheet travel title="账本花销" @close="emit('close')">
		<view class="travel expenses">
			<view class="summary-card">
				<view class="between">
					<text class="hint">{{ data ? `${data.startDate} 至 ${data.endDate} 自动归集` : '正在读取双人账本…' }}</text>
					<button hover-class="none" class="accent small edit-budget" @click="editingBudget = !editingBudget">
						{{ editingBudget ? '取消' : budgetCents ? '改预算' : '设预算' }}
					</button>
				</view>
				<view v-if="data" class="total-amount">¥{{ formatYuan(data.totalCents) }}</view>
				<view v-if="editingBudget" class="row budget-editor">
					<text class="strong">¥</text>
					<input v-model="budgetInput" class="grow budget-input" type="digit" maxlength="8" placeholder="输入旅行总预算（元）" />
					<button hover-class="none" class="center save-budget" @click="saveBudget">保存</button>
				</view>
				<view v-else-if="budgetCents > 0" class="budget-bar">
					<view class="track">
						<view class="fill-bar" :class="{ over: overBudget }" :style="{ width: Math.min(100, budgetRatio) + '%' }" />
					</view>
					<view class="between budget-meta">
						<text class="hint">预算 ¥{{ formatYuan(budgetCents) }}</text>
						<text :class="overBudget ? 'danger' : 'accent'">
							{{ overBudget ? '已超支 ¥' + formatYuan((data?.totalCents ?? 0) - budgetCents) : '剩余 ¥' + formatYuan(budgetCents - (data?.totalCents ?? 0)) }}
						</text>
					</view>
				</view>
				<view v-if="data" class="row split-row">
					<view class="split-box grow">
						<view class="hint">我支付</view>
						<view class="strong">¥{{ formatYuan(data.mineCents) }}</view>
					</view>
					<view class="split-box grow">
						<view class="hint">{{ partnerLabel }}支付</view>
						<view class="strong">¥{{ formatYuan(data.partnerCents) }}</view>
					</view>
				</view>
			</view>

			<view v-if="loading" class="center status-box hint">正在同步双人账本明细…</view>
			<view v-else-if="error" class="center status-box">
				<text class="hint">账单加载失败</text>
				<button hover-class="none" class="accent small" @click="load">重试</button>
			</view>
			<template v-else-if="data">
				<view v-if="data.breakdown.length" class="breakdown">
					<view class="strong section-title">支出分类</view>
					<view v-for="cat in data.breakdown.slice(0, 5)" :key="cat.category" class="cat-row">
						<view class="between cat-head">
							<text>{{ cat.category }}</text>
							<text class="strong">¥{{ formatYuan(cat.amountCents) }}</text>
						</view>
						<view class="cat-track">
							<view class="cat-fill" :style="{ width: catPercent(cat.amountCents) + '%', backgroundColor: theme.accent }" />
						</view>
					</view>
				</view>

				<view class="between section-title">
					<text class="strong">账单（{{ data.count }} 笔）</text>
					<text class="hint">按日期或备注中的行程名匹配</text>
				</view>
				<scroll-view v-if="data.bills.length" scroll-y class="bill-list">
					<view v-for="b in data.bills" :key="b.id" class="between bill-row">
						<view class="grow bill-copy">
							<view class="strong ellipsis">{{ b.merchant || b.note || b.category }}</view>
							<view class="hint ellipsis">{{ b.category }} · {{ b.mine ? '我' : partnerLabel }}支付 · {{ b.spentAt.replace('T', ' ') }}</view>
						</view>
						<text class="bill-price">−¥{{ formatYuan(b.amountCents) }}</text>
					</view>
				</scroll-view>
				<view v-else class="center empty-bills hint">
					行程期间暂无记账，在双人账本记一笔后会自动归集到这里（提前订机酒时在备注写上行程名也可归集）。
				</view>
			</template>

			<button hover-class="none" class="pill go-ledger sheet-submit" @click="goLedger">
				<hako-icon name="wallet" :size="17" color="#ffffff" />去记一笔
			</button>
		</view>
	</hako-sheet>
</template>

<script setup lang="ts">
	import { computed, ref, watch } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { travel, type TripExpenses } from './api'
	import { toast } from './actions'

	const props = defineProps<{
		spaceId: string
		tripId: string
		budgetCents: number
		partnerLabel: string
	}>()

	const emit = defineEmits<{
		close: []
		updateBudget: [cents: number]
	}>()

	const { theme } = useTheme()
	const data = ref<TripExpenses>()
	const loading = ref(false)
	const error = ref(false)
	const editingBudget = ref(false)
	const budgetInput = ref(props.budgetCents ? String(Math.round(props.budgetCents / 100)) : '')

	watch(() => props.budgetCents, v => {
		budgetInput.value = v ? String(Math.round(v / 100)) : ''
	})

	const overBudget = computed(() => props.budgetCents > 0 && (data.value?.totalCents ?? 0) > props.budgetCents)
	const budgetRatio = computed(() => props.budgetCents > 0 ? Math.round(((data.value?.totalCents ?? 0) / props.budgetCents) * 100) : 0)

	function formatYuan(cents: number) {
		return (cents / 100).toFixed(2).replace(/\.00$/, '')
	}

	function catPercent(cents: number) {
		const total = data.value?.totalCents || 1
		return Math.max(4, Math.round((cents / total) * 100))
	}

	async function load() {
		loading.value = true
		error.value = false
		try {
			data.value = await travel(props.spaceId).expenses(props.tripId)
		} catch {
			error.value = true
		} finally {
			loading.value = false
		}
	}

	watch([() => props.spaceId, () => props.tripId], () => { void load() }, { immediate: true })

	function saveBudget() {
		const yuan = Number(budgetInput.value)
		if (!Number.isFinite(yuan) || yuan < 0 || yuan > 1000000) return toast('请输入有效预算金额')
		emit('updateBudget', Math.round(yuan * 100))
		editingBudget.value = false
		toast('已更新旅行预算')
	}

	function goLedger() {
		emit('close')
		uni.navigateTo({ url: '/subpackages/ledger/index' })
	}
</script>

<style scoped>
	@import './travel.css';
	.expenses { display: flex; flex-direction: column; gap: 12px; }
	.summary-card {
		padding: 4px 0 16px; border-bottom: 1px solid #e4e4e7;
	}
	.edit-budget { font-weight: 600; }
	.total-amount { font-size: 32px; font-weight: 750; color: #18181b; margin: 4px 0 10px; font-variant-numeric: tabular-nums; }
	.budget-editor { gap: 8px; margin-bottom: 10px; background: #ffffff; border: 1px solid #e4e4e7; border-radius: 14px; padding: 4px 4px 4px 12px; }
	.budget-input { height: 36px; font-size: 15px; color: #18181b; }
	.save-budget { height: 44px; padding: 0 14px; border-radius: 999px; background: var(--accent); color: #ffffff; font-size: 13px; font-weight: 600; }
	.budget-bar { margin-bottom: 10px; }
	.track { height: 7px; border-radius: 999px; background: #e4e4e7; overflow: hidden; }
	.fill-bar { height: 100%; background: var(--accent); border-radius: 999px; transition: width 200ms ease; }
	.fill-bar.over { background: #e11d48; }
	.budget-meta { margin-top: 5px; font-size: 12px; font-weight: 550; }
	.split-row { gap: 8px; }
	.split-box { padding: 10px 12px; border-radius: 14px; background: #ffffff; }
	.split-box .strong { font-size: 15px; margin-top: 2px; font-variant-numeric: tabular-nums; }
	.status-box { min-height: 90px; flex-direction: column; gap: 8px; }
	.section-title { font-size: 14px; margin-bottom: 4px; }
	.breakdown { display: flex; flex-direction: column; gap: 8px; }
	.cat-head { font-size: 13px; margin-bottom: 3px; }
	.cat-track { height: 6px; border-radius: 999px; background: #f4f4f5; overflow: hidden; }
	.cat-fill { height: 100%; border-radius: 999px; }
	.bill-list { max-height: 28vh; }
	.bill-row { padding: 10px 2px; border-bottom: 1px solid #f4f4f5; gap: 10px; }
	.bill-copy { min-width: 0; }
	.bill-copy .hint { font-size: 12px; margin-top: 2px; }
	.bill-price { flex: none; font-weight: 650; color: #18181b; font-variant-numeric: tabular-nums; }
	.empty-bills { min-height: 76px; padding: 12px; text-align: center; line-height: 1.6; }
	.go-ledger { width: 100%; }
	.ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
