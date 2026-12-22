<template>
	<view>
		<hako-header title="食材用量" intercept @back="back" />
		<view class="inset amounts" :class="{ 'with-undo': removed }">
			<view class="panel row intro">
				<view class="media"><dish-cover :photo="dish.photo" :category="dish.category" :source="dish.sourceRecipeId" /></view>
				<view class="fill heading"><view class="ellipsis">{{ dish.name || '新增菜品' }}</view><view class="muted">按 1 份填写</view></view>
				<button hover-class="none" class="chip" :aria-checked="double" :class="{ chosen: double }" @click="double = !double">{{ double ? '收起预览' : '预览 2 份' }}</button>
			</view>
			<view class="panel row search">
				<hako-icon name="search" color="#71717a" /><input class="fill" placeholder="搜索或输入食材名称" maxlength="24" v-model="term" />
				<button hover-class="none" v-if="term" class="touch center" aria-label="清空搜索" @click="term = ''"><hako-icon name="x" color="#71717a" :size="17" /></button>
			</view>
			<view class="panel">
				<button v-for="item in matches" :key="item.name" class="row result" hover-class="none" @click="pick(item)">
					<image v-if="item.icon" :src="categoryImage(item.icon)" mode="aspectFit" />
					<text class="fill">{{ item.name }}</text><hako-icon :name="item.added ? 'edit' : 'add'" :color="theme.accent" :size="18" />
				</button>
				<view v-if="!matches.length" class="center no-match">
					<image :src="artwork + 'kitchen/not-found.png'" mode="aspectFit" />
					<view>没找到这种食材</view>
				</view>
				<button hover-class="none" v-if="items.length < 60" class="link center custom" @click="create"><hako-icon name="add" :color="theme.accent" :size="17" />{{ term.trim() && !matches.length ? '添加为新食材' : '自定义食材' }}</button>
				<view v-else class="notice">最多可添加 60 项食材</view>
			</view>
			<view v-if="!items.length && matches.length" class="notice guidance">点选上方食材，设置一份菜的用量。</view>
			<view v-if="items.length" class="between heading count">已添加<text class="muted">{{ items.length }} / 60 项</text></view>
			<view v-if="items.length" class="panel">
				<view v-for="(item,i) in items" :key="i" class="row ingredient">
					<button class="between fill" hover-class="none" @click="edit(item, i)">
						<image v-if="item.icon" class="food-icon" :src="categoryImage(item.icon)" mode="aspectFit" />
						<text class="fill ingredient-name">{{ item.name }}</text>
						<view class="quantity">{{ format(item) }}<view v-if="double" class="accent">2 份：{{ format(item,2) }}</view></view>
					</button>
					<button hover-class="none" class="touch center" :aria-label="'移除' + item.name" @click="remove(i)"><hako-icon name="minus" color="#d73546" :size="18" /></button>
				</view>
			</view>
			<view class="footer">
				<view v-if="removed" class="between undo">
					<text class="fill ellipsis">已移除 {{ removed.item.name }}</text>
					<button hover-class="none" class="link" @click="undo">撤销</button>
				</view>
				<button hover-class="none" class="pill" @click="finish">完成</button>
			</view>
		</view>
		<hako-sheet v-if="current" :title="index < 0 ? '添加食材' : '编辑食材'" @close="current = undefined">
			<view class="row label">
				<input class="field fill" v-model="current.name" maxlength="24" placeholder="食材名称，如生姜" />
				<button hover-class="none" class="row picker" :aria-expanded="picking" @click="picking = !picking">
					<image v-if="current.icon" class="food-icon" :src="categoryImage(current.icon)" mode="aspectFit" />
					<text class="accent">{{ picking ? '收起' : '选图标' }}</text>
				</button>
			</view>
			<food-picker v-if="picking" class="options" :selected="current.icon" @pick="current.icon = $event; picking = false" />
			<view class="muted amount-label">每份用量</view>
			<view v-if="current.unit !== '适量'" class="center amount">
				<button hover-class="none" class="touch center soft" aria-label="减少用量" :disabled="+amount <= 1" @click="adjust(-1)">−</button>
				<input v-model="amount" type="digit" maxlength="16" />
				<button hover-class="none" class="touch center soft" aria-label="增加用量" :disabled="+amount >= 1000000" @click="adjust(1)">＋</button>
			</view>
			<view class="units">
				<button hover-class="none" v-for="unit in units" :key="unit" class="chip" :aria-checked="unit === current.unit" :class="{chosen: unit === current.unit}" @click="current.unit = unit">{{ unit === current.unit ? '✓ ' : '' }}{{ unit }}</button>
			</view>
			<view class="row custom-unit">单位<input class="field fill" maxlength="8" v-model="current.unit" placeholder="例如：片、根、把" /></view>
			<view v-if="problem" class="center total error">{{ problem }}</view>
			<view v-else class="between total">2 份需要<text class="accent heading">{{ format(current,2) }}</text></view>
			<button hover-class="none" class="pill" :disabled="!!problem || !current.name.trim()" @click="confirm">确定</button>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import DishCover from './dish-cover.vue'
	import { computed, ref, type PropType } from 'vue'
	import { useTheme } from '@/composables/useTheme'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import FoodPicker from './food-picker.vue'
	import { categoryImage, foodIcons } from './category-art'
	import type { Dish, Ingredient } from '@/stores/dinner'

	const { theme } = useTheme()
	const props = defineProps({ dish: { type: Object as PropType<Dish>, required: true } })
	const emit = defineEmits<{ close: []; done: [items: Ingredient[]] }>()
	const presets = [
		{ name: '鸡翅中', amount: 8, unit: '个', icon: 'meat' },
		{ name: '鸡蛋', amount: 2, unit: '个', icon: 'egg' },
		{ name: '番茄', amount: 2, unit: '个', icon: 'tomato' },
		{ name: '鸡胸肉', amount: 100, unit: '克', icon: 'meat' },
		{ name: '香菇', amount: 50, unit: '克', icon: 'mushroom' },
		{ name: '虾仁', amount: 100, unit: '克', icon: 'shrimp' },
		{ name: '生姜', amount: 10, unit: '克', icon: '' },
		{ name: '可乐', amount: 330, unit: 'ml', icon: '' }
	]
	const picking = ref(false)
	const term = ref('')
	const matches = computed(() => presets.filter(item => item.name.includes(term.value.trim())).slice(0,3)
		.map(item => ({ ...item, added: items.value.some(row => row.name === item.name) })))
	const items = ref(props.dish.ingredients.slice())
	const double = ref(false)
	const index = ref(-1)
	const removed = ref<{ item: Ingredient; index: number }>()
	const current = ref<Ingredient>()
	const amount = ref('')
	const units = ['克','千克','ml','升','个','勺','袋','适量']
	const problem = computed(() => {
		const row = current.value
		if (!row) return ''
		if (!row.unit.trim()) return '请选择或输入单位'
		if (row.unit !== '适量' && !(Number(amount.value) > 0 && Number(amount.value) <= 1000000)) return '用量需大于 0，且不超过 100 万'
		if (items.value.some((item, i) => i !== index.value && item.name === row.name.trim() && item.unit === row.unit.trim())) {
			return '已添加相同食材和单位，请直接修改原用量'
		}
		return ''
	})

	function format(item: Ingredient, scale = 1) {
		const n = item === current.value ? Number(amount.value) || 0 : item.amount
		return item.unit === '适量' ? item.unit : (n * scale) + ' ' + item.unit
	}
	function adjust(direction: number) {
		const next = (Number(amount.value) || 0) + direction
		if (next > 0 && next <= 1000000) amount.value = String(Number(next.toPrecision(15)))
	}
	function pick(item: Ingredient) {
		const i = items.value.findIndex(row => row.name === item.name)
		edit(items.value[i] || item, i)
	}
	function edit(item: Ingredient, i: number) {
		if (i < 0 && items.value.length >= 60) return uni.showToast({ title: '最多添加 60 项食材', icon: 'none' })
		index.value = i
		const { name, amount: n, unit } = item
		const icon = item.icon || foodIcons.find(entry => name.includes(entry.name))?.id
		current.value = { name, amount: n, unit, ...(icon ? {icon} : {}) }
		picking.value = false
		amount.value = String(n)
	}
	function create() {
		const name = term.value.trim()
		edit(presets.find(i => i.name === name) ?? { name, amount: 1, unit: '克' }, -1)
	}
	function confirm() {
		const item = current.value
		if (!item?.name.trim() || problem.value) return
		item.name = item.name.trim()
		item.unit = item.unit.trim()
		item.amount = item.unit === '适量' ? 1 : Number(amount.value)
		if (index.value < 0) {
			items.value.push(item)
			removed.value = undefined
		} else items.value[index.value] = item
		term.value = ''
		current.value = undefined
	}
	function remove(i: number) {
		removed.value = { item: items.value.splice(i,1)[0], index: i }
	}
	function undo() {
		if (!removed.value) return
		items.value.splice(removed.value.index, 0, removed.value.item)
		removed.value = undefined
	}
	function back() {
		if (current.value) {
			if (picking.value) picking.value = false
			else current.value = undefined
			return
		}
		finish()
	}
	function finish() {
		emit('done', items.value)
	}
</script>

<style scoped>
	.inset.amounts { padding-top: 10px; }
	.inset.amounts.with-undo { padding-bottom: 174px; }
	.intro { padding: 12px; gap: 12px; }
	.intro .muted { margin-top: 4px; font-size: 13px; }
	.intro .chip { height: 44px; padding: 0 12px; }
	.intro .media { width: 54px; height: 54px; border-radius: 12px; }
	.search { padding: 0 4px 0 14px; min-height: 46px; margin: 12px 0; gap: 8px; }
	.search input { height: 46px; }
	.result { min-height: 56px; padding: 0 16px; gap: 12px; }
	.result + .result, .ingredient + .ingredient { border-top: 1px solid var(--line); }
	.result image { width: 36px; height: 36px; }
	.guidance { padding: 18px 0; }
	.no-match { padding-top: 16px; flex-direction: column; gap: 6px; font-weight: 600; }
	.no-match image { width: 64px; height: 64px; }
	.custom { gap: 5px; min-height: 48px; }
	.count { margin: 20px 2px 10px; }
	.ingredient { margin-left: 16px; }
	.ingredient button.fill { min-height: 60px; padding: 8px 0; }
	.ingredient-name { overflow-wrap: anywhere; margin-right: 8px; }
	.ingredient .quantity { max-width: 55%; text-align: right; overflow-wrap: anywhere; }
	.undo { margin: -8px 0 6px; gap: 12px; font-size: 14px; }
	.undo .link { min-width: 44px; text-align: center; }
	.ingredient .food-icon { flex: none; }
	.label, .custom-unit { gap: 12px; }
	.picker { min-height: 44px; }
	.picker .accent { flex: none; }
	.ingredient .accent { font-size: 13px; margin-top: 4px; }
	.custom-unit { margin-top: 16px; font-size: 15px; }
	.amount-label { margin-top: 16px; text-align: center; }
	.amount { height: 72px; font-size: 23px; font-weight: 600; }
	.amount .touch { border-radius: 50%; }
	.amount .touch[disabled] { opacity: .45; }
	.amount input { width: 56%; text-align: center; height: 50px; }
	.units { display: grid; grid-template-columns: repeat(4,1fr); gap: 8px; margin-top: 8px; }
	.units .chip { padding: 0; height: 44px; }
	.total { margin: 12px 0; min-height: 44px; }
	.total .heading { max-width: 65%; overflow-wrap: anywhere; text-align: right; }
	.food-icon { width: 34px; height: 34px; margin-right: 9px; }
	.picker .accent { font-size: 14px; }
</style>
