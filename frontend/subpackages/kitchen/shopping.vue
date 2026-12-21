<template>
	<view class="life shopping" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<hako-header title="买菜清单" />
		<hako-skeleton v-if="store.loading && !store.groceries.length" layout="menu" label="正在同步清单" />
		<hako-empty v-else-if="store.failure" failed title="清单加载失败" :hint="store.failure" action="重新加载" @action="store.refresh()" />
		<template v-else>
			<view class="panel bill row">
				<image class="scene" :src="artwork + 'kitchen/grocery-banner.jpg'" mode="scaleToFill" aria-hidden="true" />
				<view class="progress">
					<view v-if="connection === 'retrying'" class="muted">同步暂停，正在重连…</view>
					<view v-else class="muted">{{ store.menuTitle }}{{ store.choices.length ? ' · ' + store.choices.length + ' 道菜' : '' }}</view>
					<view class="summary" v-if="store.missing">还差 <text>{{ store.missing }}</text> 样</view>
					<view class="summary" v-else-if="!store.groceries.length">清单还是空的</view>
					<view class="summary" v-else-if="missingRecipes.length">清单已勾完</view>
					<view class="summary row" v-else><hako-icon name="checkCircle" :color="theme.accent" :size="26" />已备齐</view>
					<view v-if="store.groceries.length" class="track" :aria-label="'已备 ' + doneCount + ' 样，共 ' + totalCount + ' 样'"><view :style="{ width: (totalCount ? doneCount / totalCount * 100 : 100) + '%' }" /></view>
					<view v-else-if="!missingRecipes.length" class="muted">选菜后自动汇总</view>
				</view>
			</view>
			<view v-if="missingRecipes.length" class="missing">{{ missingRecipes.join('、') }}还没填写食材，请在下方补充。</view>
			<view v-for="(group,index) in groups" :key="index">
				<view v-if="index && group.length" class="between heading ready">已有或已买<text class="muted">{{ group.length }} 样</text></view>
				<view v-if="!index || group.length" class="panel">
					<view v-for="item in group" :key="item.key" class="clip">
						<button hover-class="none" v-if="revealed === item.key" class="pill danger delete" :disabled="store.writing" @click="remove(item)">移除</button>
						<view class="row item" :class="{ shifted: revealed === item.key, bought: item.bought }"
							@touchstart="startSwipe($event)" @touchend="swipe(item.key,$event)" @longpress="reveal(item.key)">
							<button hover-class="none" class="row fill toggle" :aria-checked="item.bought" :disabled="store.writing || !item.amount" @click="check(item)">
								<view class="center check"><hako-icon v-if="item.bought" name="check" color="#fff" :size="15" /></view>
								<image v-if="item.icon" class="food" :src="categoryImage(item.icon)" mode="aspectFit" />
								<view class="fill">
									<view class="name">{{ item.name }}</view>
									<view v-if="editing === item.key && editHint" class="hint">{{ editHint }}</view>
									<view v-else-if="!item.amount" class="muted">本次不用买</view>
									<view v-else-if="item.prepared && !item.bought && item.unit !== '适量'" class="hint">已备 {{ item.prepared }}{{ item.unit }}，还差 {{ difference(item) }}{{ item.unit }}</view>
									<view v-else-if="!item.bought && item.needsReview" class="hint">用量已更新</view>
								</view>
							</button>
							<text v-if="item.unit === '适量'" class="muted">适量</text>
							<view v-else-if="editing === item.key" class="row editor">
								<input v-model="quantity" type="digit" focus :disabled="store.writing" confirm-type="done"
									:aria-label="item.name + '总用量'" :cursor-spacing="28" :selection-start="0" :selection-end="selectionEnd"
									@input="editHint = ''" @blur="commit(item.key)" @confirm="commit(item.key)" />
								<text v-if="!editHint">{{ item.unit }}</text>
								<button hover-class="none" v-else class="touch center" aria-label="放弃修改" @click="editing = ''"><hako-icon name="x" :size="17" /></button>
							</view>
							<button hover-class="none" v-else class="row amount" :disabled="store.writing" :aria-label="'修改' + item.name + '总用量'" @click="edit(item)">
								<text v-if="item.prepared && !item.bought" class="unit">共</text>
								<text>{{ item.amount }}</text><text class="unit">{{ item.unit }}</text>
							</button>
						</view>
					</view>
					<view v-if="!index" class="entry-box">
						<view class="row inputs">
							<input v-model="name" class="fill" maxlength="24" :disabled="adding" placeholder="添加食材" aria-label="食材名称"
								:cursor-spacing="40" confirm-type="next" :focus="focused === 'name'" @focus="focus('name')" @blur="blur('name')"
								@confirm="focus(unit.trim() === '适量' ? 'unit' : 'amount')" />
							<input v-model="amount" type="digit" :disabled="adding || unit.trim() === '适量'" placeholder="用量" aria-label="食材用量"
								:cursor-spacing="40" confirm-type="next" :focus="focused === 'amount'" @focus="focus('amount')" @blur="blur('amount')" @confirm="focus('unit')" />
							<input v-model="unit" maxlength="8" :disabled="adding" placeholder="单位" aria-label="食材单位"
								:cursor-spacing="40" confirm-type="done" :focus="focused === 'unit'" @focus="focus('unit')" @blur="blur('unit')" @confirm="add" />
							<button class="pill submit" aria-label="添加食材" :disabled="store.writing || adding" hover-class="none" @click="add">
								<hako-icon name="add" color="#fff" :size="22" />
							</button>
						</view>
					</view>
				</view>
			</view>
		</template>
		<view v-if="removed" class="between undo">
			<text class="fill ellipsis">已移除「{{ removed.name }}」</text>
			<button hover-class="none" class="touch center" :disabled="store.writing" @click="undo">撤销</button>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import { computed, ref, onUnmounted, watch } from 'vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import { useTheme } from '@/composables/useTheme'
	import { ingredientKey, useDinner } from '@/stores/dinner'
	import { categoryImage } from './category-art'

	const { theme } = useTheme()
	const store = useDinner()
	const connection = useSpaceSync('shopping')
	type Row = (typeof store.groceries)[number]
	const groups = computed(() => [false,true].map(bought => store.groceries.filter(item => item.bought === bought)))
	const totalCount = computed(() => store.groceries.filter(item => item.amount > 0).length)
	const doneCount = computed(() => store.groceries.filter(item => item.bought && item.amount > 0).length)
	const missingRecipes = computed(() => store.meal?.missingRecipes ?? [])
	const editing = ref('')
	const editHint = ref('')
	const quantity = ref('')
	const selectionEnd = ref(0)
	const adding = ref(false)
	type Field = 'name' | 'amount' | 'unit'
	const focused = ref<Field | ''>('')
	const name = ref('')
	const unit = ref('')
	const amount = ref('')
	const revealed = ref('')
	const removed = ref<Pick<Row,'key'|'name'|'unit'>>()
	let timer: ReturnType<typeof setTimeout>
	let startX = 0
	let startY = 0
	let originalAmount = 0
	let context = 0
	function resetInput() {
		adding.value = false
		focused.value = ''
		name.value = unit.value = amount.value = ''
	}
	function focus(field: Field) {
		revealed.value = ''
		focused.value = field
	}
	function blur(field: Field) {
		if (focused.value === field) focused.value = ''
	}
	watch(unit, value => {
		if (value.trim() === '适量') amount.value = ''
	})
	watch(() => store.groceries, rows => {
		const prior = removed.value
		if (prior && rows.some(row => row.key === prior.key || (row.name === prior.name && row.unit === prior.unit))) {
			removed.value = undefined
			clearTimeout(timer)
		}
		if (editing.value) {
			const row = rows.find(item => item.key === editing.value)
			if (!row) editing.value = ''
			else if (row.amount !== originalAmount && row.amount !== Number(quantity.value)) changedAmount(row)
		}
		if (revealed.value && !rows.some(row => row.key === revealed.value)) revealed.value = ''
	})
	watch([() => store.scope, () => store.mealDate], () => {
		context++
		editing.value = revealed.value = quantity.value = editHint.value = ''
		removed.value = undefined
		clearTimeout(timer)
		resetInput()
	}, { flush: 'sync' })

	function difference(item: Row) {
		return Number((item.amount - (item.prepared ?? 0)).toPrecision(13))
	}

	type Point = { clientX: number; clientY: number }
	function startSwipe(event: { touches: ArrayLike<Point> }) {
		startX = event.touches[0].clientX
		startY = event.touches[0].clientY
	}

	function swipe(key: string, event: { changedTouches: ArrayLike<Point> }) {
		const end = event.changedTouches[0]
		const dx = end.clientX - startX
		if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(end.clientY - startY)) {
			reveal(dx < 0 ? key : '')
		}
	}
	function reveal(key: string) {
		if (!store.writing && (!key || editing.value !== key)) revealed.value = key
	}

	function check(item: Row) {
		if (revealed.value) revealed.value = ''
		else if (store.scope) void store.shop({ action:'check', id:item.key, bought:!item.bought, expectedAmount:item.amount })
		else store.changeItem(item.key, { bought: !item.bought })
	}

	function edit(item: Row) {
		if (revealed.value) { revealed.value = ''; return }
		quantity.value = String(item.amount)
		selectionEnd.value = quantity.value.length
		originalAmount = item.amount
		editing.value = item.key
		editHint.value = ''
	}

	function changedAmount(row: Row) {
		originalAmount = row.amount
		editHint.value = '现为 ' + row.amount + row.unit + '，请重填'
	}
	async function commit(key: string) {
		if (editing.value !== key || store.writing || editHint.value) return
		const value = Number(quantity.value)
		const row = store.groceries.find(item => item.key === key)
		if (!row || value === row.amount || value === originalAmount) {
			editing.value = ''
			return
		}
		if (!Number.isFinite(value) || value <= 0 || value > 1000000) {
			editHint.value = '用量应大于 0 且不超过 100 万'
			return
		}
		if (row.amount !== originalAmount) return changedAmount(row)
		const stamp = context
		if (store.scope) {
			if (!await store.shop({ action:'edit', id:key, ingredient:{ name:row.name, amount:value, unit:row.unit } })) return
		} else store.changeItem(key, { amount:value, bought:row.bought && value <= row.amount })
		if (stamp === context && editing.value === key) editing.value = ''
	}

	async function remove({ key,name,unit }: Row) {
		const stamp = context
		if (store.scope) {
			if (!await store.shop({ action:'remove', id:key }) || stamp !== context) return
		} else store.changeItem(key, { removed:true })
		revealed.value = ''
		removed.value = { key, name, unit }
		clearTimeout(timer)
		timer = setTimeout(() => { removed.value = undefined }, 6500)
	}

	async function undo() {
		const item = removed.value
		if (!item) return
		if (store.scope) {
			if (!await store.shop({ action:'restore', id:item.key })) return
		} else store.changeItem(item.key, { removed:false })
		if (removed.value === item) removed.value = undefined
	}

	async function add() {
		if (store.writing || adding.value) return
		const item = {
			name:name.value.trim(), unit:unit.value.trim(), amount:unit.value.trim() === '适量' ? 1 : Number(amount.value)
		}
		if (!item.name || !item.unit || !Number.isFinite(item.amount) || item.amount <= 0 || item.amount > 1000000) {
			const field = !item.name ? 'name' : !item.unit ? 'unit' : 'amount'
			const hint = { name:'请输入食材名称', unit:'请填写单位，如个、克或适量', amount:'用量应大于 0 且不超过 100 万' }
			focus(field)
			uni.showToast({ title:hint[field], icon:'none' })
			return
		}
		const stamp = context
		adding.value = true
		if (store.scope) {
			const saved = await store.shop({ action:'add', ingredient:item, merge:true })
			if (stamp !== context) return
			adding.value = false
			if (!saved) return
		} else {
			const key = ingredientKey(item)
			const current = store.groceries.find(row => row.key === key)
			if (store.changes[key]?.removed) store.changeItem(key, { amount:item.amount, bought:false, removed:false })
			else if (current) store.changeItem(key, { amount:current.amount + item.amount, bought:false })
			else store.updateMenu(() => store.extras.push(item))
		}
		resetInput()
	}

	onUnmounted(() => {
		context++
		clearTimeout(timer)
	})

	usePullRefresh(async () => {
		if (store.scope) await store.refresh()
	})
</script>

<style scoped>
	.shopping { color: #18181b; padding-bottom: calc(100px + env(safe-area-inset-bottom)); }
	.shopping .panel { margin: 0 16px; }
	.shopping .bill { position: relative; margin: 12px 16px 16px; min-height: clamp(112px,31vw,148px); background: #ffe5ca; }
	.bill .scene { position: absolute; inset: 0; height: 100%; width: 100%; }
	.bill .progress { position: relative; padding: 14px 0 14px 20px; width: 46%; }
	.bill .muted { font-size: 13px; color: #744b2e; }
	.summary { font-size: 24px; color: #382213; font-weight: 700; margin: 4px 0; gap: 6px; line-height: 36px; }
	.summary text { font-size: 30px; font-variant-numeric: tabular-nums; }
	.track { margin-top: 10px; width: 94%; height: 6px; background: rgba(122,65,20,.14); border-radius: 6px; overflow: hidden; }
	.track view { background: var(--accent); height: 100%; border-radius: inherit; transition: width 180ms ease-out; }
	.missing { margin: 0 20px 12px; font-size: 14px; color: #85511a; overflow-wrap: anywhere; }
	.clip { overflow: hidden; position: relative; }
	.clip + .clip, .clip + .entry-box { border-top: 1px solid var(--line); }
	.item { position: relative; gap: 8px; min-height: 62px; padding: 0 16px; background: #fff; transition: transform 180ms ease-out; }
	.item .toggle { min-height: 58px; gap: 10px; padding: 8px 0; }
	.food { flex: none; width: 30px; height: 30px; }
	.name, .hint { overflow-wrap: anywhere; }
	.name { font-weight: 500; }
	.hint { margin-top: 3px; font-size: 13px; color: #85511a; }
	.item .check { flex: none; width: 20px; height: 20px; border-radius: 50%; border: 1.5px solid #c6c6cc; }
	.bought { color: #71717a; }
	.bought .check { background: var(--accent); border-color: transparent; }
	.item .amount { justify-content: flex-end; gap: 4px; min-height: 44px; min-width: 48px; max-width: 42%; overflow-wrap: anywhere; font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
	.amount .unit, .editor text { color: #71717a; font-weight: 400; font-size: 14px; overflow-wrap: anywhere; }
	.item .editor { max-width: 47%; gap: 6px; }
	.editor input { min-width: 52px; width: 76px; height: 44px; border-radius: 12px; color: var(--accent); background: var(--tint); text-align: center; }
	.shifted { transform: translateX(-86px); }
	.clip .delete { position: absolute; right: 10px; top: 50%; margin-top: -22px; height: 44px; width: 68px; border-radius: 14px; font-size: 14px; }
	.ready { margin: 24px 20px 12px; }
	.entry-box { padding: 12px; }
	.inputs { gap: 6px; }
	.inputs input { font-size: 15px; background: #f5f5f5; border-radius: 12px; width: 19%; height: 44px; padding: 0 8px; box-sizing: border-box; }
	.inputs input:focus-within { box-shadow: inset 0 0 0 1px var(--accent); background: #fff; }
	.inputs .submit { width: 44px; height: 44px; flex: none; }
	.undo { position: fixed; z-index: 5; bottom: calc(20px + env(safe-area-inset-bottom)); left: 16px; right: 16px; margin: auto; max-width: 410px; padding: 0 16px; background: #27272a; height: 56px; border-radius: 18px; color: #fff; animation: hako-toast-up 180ms var(--out); }
	.undo button { color: #aad7ff; padding: 0 8px; font-weight: 600; }
	@media (max-width: 350px) {
		.item { padding: 0 12px; }
		.item .toggle { gap: 6px; }
		.inputs input { padding: 0 5px; font-size: 14px; }
		.bill .progress { padding-left: 14px; }
		.bill .muted { font-size: 12px; }
		.summary { font-size: 21px; }
	}
</style>
