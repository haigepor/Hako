<template>
	<view class="life categories" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<hako-header title="分类管理" :intercept="sorting || !!dialog" @back="back" />
		<view class="inset">
			<view class="panel row fixed-list">
				<view v-for="item in fixed" :key="item.name" class="row fixed-item">
					<view class="center soft symbol"><hako-icon :name="item.icon === 'all' ? 'toolsOn' : 'star'" :color="theme.accent" :size="18" /></view>
					{{ item.name }}
				</view>
				<view class="row muted"><hako-icon name="lock" color="#71717a" :size="14" />固定</view>
			</view>
			<view class="between section">
				<text class="heading">{{ sorting ? '调整顺序' : '菜品分类' }}</text>
				<button v-if="store.categories.length > 1" class="link row" hover-class="none" @click="toggleOrder">
					<hako-icon v-if="!sorting" name="bars" :color="theme.accent" :size="16" />{{ sorting ? '取消' : '调整顺序' }}
				</button>
			</view>
			<view v-if="rows.length && !spaceWaiting" class="panel">
				<view v-for="(item,i) in rows" :key="item.id || item.name" class="row entry"
					:class="[rowClass(i), { dragging: moving === i }]" :style="{ '--shift': (shifts[i] || 0) + 'px' }">
					<button class="row fill category" :disabled="sorting" hover-class="none" @click="edit(item)">
						<image :src="categoryImage(item.icon)" mode="aspectFit" />
						<text class="fill ellipsis">{{ item.name }}</text>
						<text class="muted">{{ counts[item.name] || 0 }} 道菜</text>
						<hako-icon v-if="!sorting" name="edit" :size="18" color="#71717a" />
					</button>
					<button hover-class="none" v-if="sorting" class="touch center handle" :aria-label="'调整' + item.name + '顺序'"
						@touchstart="start(i,$event)" @touchmove.stop.prevent="drag" @touchend="stop" @touchcancel="stop" @click="moveUp(i)">
						<hako-icon name="bars" :size="22" :color="moving === i ? theme.accent : '#71717a'" />
					</button>
				</view>
			</view>
			<hako-empty v-if="store.failure" compact failed title="分类加载失败" :hint="store.failure" action="重新加载" @action="store.refresh(false)" />
			<hako-skeleton v-else-if="spaceWaiting || (store.loading && !rows.length)" label="正在加载分类" />
			<hako-empty v-else-if="!rows.length" compact :art="artwork + 'kitchen/steps.png'"
				title="还没有自定义分类" hint="按口味或做法，把爱吃的菜分好类。" />
			<view v-else-if="sorting" class="notice">拖动右侧手柄排序，顺序仅保存在本机。</view>
			<view v-else-if="connection === 'retrying'" class="notice">同步暂停，正在重连…</view>
			<view v-else-if="!store.scope && !store.sample" class="notice">本机菜单 · 登录并配对后可同步</view>
		</view>
		<view class="footer">
			<button v-if="sorting" class="pill" hover-class="none" @click="saveOrder">完成排序</button>
			<button v-else class="pill" hover-class="none" @click="edit()"><hako-icon name="add" color="white" />新增分类</button>
		</view>
		<hako-sheet v-if="dialog" :title="dialog" @close="close">
			<template v-if="!removing">
				<view class="between field">
					<input v-model="name" class="fill" maxlength="12" placeholder="分类名称" :disabled="busy" @input="error = ''" />
					<text class="muted">{{ name.length }}/12</text>
				</view>
				<view v-if="suggestions.length && !current" class="chips">
					<button hover-class="none" v-for="label in suggestions" :key="label" class="chip" :class="{ chosen: label === name }"
						:disabled="busy" @click="name = label; error = ''">{{ label }}</button>
				</view>
				<view class="between art-title">分类插画<text v-if="store.scope" class="muted">仅本机可见</text></view>
				<food-picker :selected="icon" @pick="pickIcon" />
				<button hover-class="none" v-if="current" class="center touch red" :disabled="busy" @click="remove">
					<hako-icon name="trash" :size="17" color="#e63646" />删除分类
				</button>
			</template>
			<template v-else-if="current">
				<view class="row source">
					<image :src="categoryImage(current.icon)" mode="aspectFit" />
					<text class="fill">{{ current.name }}</text><text>{{ movingDishes.length }} 道菜</text>
				</view>
				<template v-if="movingDishes.length">
					<view class="message">删除前，请将全部菜品{{ hiddenCount ? '（含隐藏的 ' + hiddenCount + ' 道菜）' : '' }}移到：</view>
					<scroll-view scroll-y class="targets">
						<button hover-class="none" v-for="item in targets" :key="item.id || item.name" class="row target" :disabled="busy"
							:class="{ chosen: destination?.name === item.name }" @click="destination = item; error = ''">
							<image :src="categoryImage(item.icon)" mode="aspectFit" />
							<text class="fill ellipsis">{{ item.name }}</text>
							<hako-icon v-if="destination?.name === item.name" name="check" :color="theme.accent" />
						</button>
					</scroll-view>
				</template>
				<view v-else class="message">这个分类是空的，确定删除吗？</view>
			</template>
			<view v-if="error" class="error">{{ error }}</view>
			<view class="decisions">
				<button hover-class="none" class="pill cancel" :disabled="busy" @click="close">取消</button>
				<button hover-class="none" class="pill" :class="{ destructive: removing }" :disabled="busy || (removing && movingDishes.length > 0 && !destination)" @click="confirm">{{ busy ? '处理中…' : action }}</button>
			</view>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import { computed, ref, watch } from 'vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner, type Dish } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { useAuthStore } from '@/stores/auth'
	import { saveCategory, removeCategory, mergeCategory } from '@/api/kitchen'
	import { ApiError } from '@/api/request'
	import { message, showError } from '@/api/validation'
	import { useOrderMotion } from './order-motion'
	import FoodPicker from './food-picker.vue'
	import { fixed, categoryImage } from './category-art'

	const store = useDinner()
	const space = useSpace()
	const auth = useAuthStore()
	const spaceWaiting = computed(() => auth.busy || (space.signedIn && space.pair === undefined && !space.failed))
	type Category = typeof store.categories[number]
	const { theme } = useTheme()
	const suggestions = computed(() => ['家常菜', '快手菜', '小炒', '甜品']
		.filter(label => !store.categories.some(item => item.name === label)))
	const counts = computed(() => {
		const result: Record<string, number> = Object.create(null)
		for (const dish of store.dishes) result[dish.category] = (result[dish.category] || 0) + 1
		return result
	})
	const dialog = ref('')
	const current = ref<Category>()
	const name = ref('')
	const icon = ref('')
	const error = ref('')
	const busy = ref(false)
	const destination = ref<Category>()
	const targets = ref<Category[]>([])
	const movingDishes = ref<Dish[]>([])
	const hiddenCount = computed(() => movingDishes.value.filter(d => d.hidden).length)
	const removing = computed(() => dialog.value === '删除分类')
	const action = computed(() => removing.value ? (movingDishes.value.length ? '迁移并删除' : '确认删除') : current.value ? '保存修改' : '创建分类')
	const ordered = ref<Category[]>([])
	const sorting = computed(() => ordered.value.length > 0)
	const rows = computed(() => sorting.value ? ordered.value : store.categories)
	const { shifts, rowClass, moving, resetOrder, start, drag, stop, moveUp } = useOrderMotion(() => ordered.value, 72)
	const connection = useSpaceSync('catalog', () => !dialog.value && !sorting.value)

	watch(() => store.scope, () => {
		busy.value = false
		close()
		cancelOrder()
	}, { flush: 'sync' })

	function back() {
		if (dialog.value) close()
		else cancelOrder()
	}
	function cancelOrder() {
		stop()
		resetOrder()
		ordered.value = []
	}
	function toggleOrder() {
		if (sorting.value) cancelOrder()
		else ordered.value = store.categories.slice()
	}
	function saveOrder() {
		// 只提交本机顺序，保留刷新期间新建、重命名的分类。
		const rank = new Map(ordered.value.map((item, i) => [item.id || item.name, i]))
		const position = (item: Category) => rank.get(item.id || item.name) ?? rank.size
		store.categories.sort((a,b) => position(a) - position(b))
		store.rememberCategories()
		cancelOrder()
	}
	function edit(item?: Category) {
		if (sorting.value || busy.value) return
		if (!item && store.categories.length >= 50) {
			uni.showToast({ title: '最多创建 50 个分类', icon: 'none' })
			return
		}
		current.value = item ? { ...item } : undefined
		name.value = item?.name || ''
		icon.value = item?.icon || 'egg'
		dialog.value = item ? '编辑分类' : '新增分类'
	}
	function pickIcon(value: string) {
		if (!busy.value) icon.value = value
	}
	function close() {
		if (busy.value) return
		dialog.value = error.value = ''
		current.value = destination.value = undefined
		targets.value = []
		movingDishes.value = []
	}
	function remove() {
		const source = current.value
		if (!source || busy.value) return
		if (store.categories.length <= 1) { error.value = '请至少保留一个分类'; return }
		error.value = ''
		// 保留本次确认看到的分类名和菜品版本，包含已隐藏的菜品。
		targets.value = store.categories.filter(item => source.id ? item.id !== source.id : item.name !== source.name)
			.map(item => ({ ...item }))
		movingDishes.value = store.dishes.filter(dish => dish.category === source.name).map(dish => ({ ...dish }))
		dialog.value = '删除分类'
	}
	async function confirm() {
		if (busy.value) return
		const source = current.value
		const target = destination.value
		const label = name.value.trim()
		if (!removing.value) {
			if (!label) { error.value = '请填写分类名称'; return }
			if (label !== source?.name && [...fixed,...store.categories].some(item => item.name === label)) {
				error.value = '分类名称重复'
				return
			}
		} else if (movingDishes.value.length && !target) return
		const scope = store.scope
		const next = removing.value ? target?.name || '' : label
		let saved: Category = { name: label, icon: icon.value }
		busy.value = true
		error.value = ''
		try {
			if (scope) {
				if (!removing.value) {
					const result = await saveCategory(scope,label,source?.id,source?.name)
					saved = { ...result, icon: icon.value }
				} else if (source?.id && target?.id) {
					await mergeCategory(scope, { id:source.id, name:source.name }, { id:target.id, name:target.name }, movingDishes.value)
				} else if (source?.id && !target) await removeCategory(scope,source.id,source.name)
				else throw new Error('分类已更新，请重新选择')
			}
		} catch (e) {
			if (scope !== store.scope) return
			if (e instanceof ApiError && ['category_changed','category_not_found','category_in_use','last_category'].includes(e.code)) {
				await store.refresh(false)
				if (scope !== store.scope) return
				busy.value = false
				close()
				showError(e)
			} else error.value = message(e)
			return
		} finally { if (scope === store.scope) busy.value = false }
		if (scope !== store.scope) return
		if (source) {
			for (const dish of store.dishes) if (dish.category === source.name) dish.category = next
			if (store.pendingDish?.category === source.name) store.pendingDish.category = next
		}
		const index = store.categories.findIndex(item => scope ? item.id === (source || saved).id : item.name === source?.name)
		if (removing.value) {
			if (index >= 0) store.categories.splice(index,1)
		} else if (index >= 0) store.categories.splice(index,1,saved)
		else store.categories.push(saved)
		store.rememberCategories()
		close()
		if (scope && target) void store.refresh(false)
	}

	usePullRefresh(async () => {
		if (store.scope && !dialog.value && !sorting.value) await store.refresh(false)
	})
</script>

<style scoped>
	.categories { --ink: #18181b; --quiet: #71717a; }
	.fixed-list { padding: 16px; gap: 20px; }
	.fixed-item { gap: 8px; font-weight: 500; }
	.fixed-list .muted { margin-left: auto; gap: 4px; font-size: 13px; }
	.symbol { width: 34px; height: 34px; border-radius: 12px; }
	.section { margin: 12px 4px 4px; min-height: 44px; }
	.section .link, .life .red { gap: 6px; }
	.inset .entry { --sort-time: 260ms; height: 72px; box-sizing: border-box; margin: 0 16px; gap: 8px; }
	.category { height: 100%; gap: 12px; font-size: 16px; font-weight: 500; }
	.category[disabled] { background: transparent; color: inherit; }
	.category image, .source image { width: 44px; height: 44px; flex: none; }
	.dragging { background: var(--tint); border-radius: 14px; }
	.handle { touch-action: none; }
	.life .notice { margin-top: 16px; color: var(--quiet); }
	.field { margin-bottom: 12px; gap: 12px; }
	.field input { height: 24px; }
	.chips { gap: 8px; }
	.chips .chip { height: 44px; padding: 0 12px; }
	.art-title { margin-top: 20px; font-weight: 500; }
	.life .red { color: #e63646; }
	.source { padding: 12px; gap: 12px; border-radius: 16px; background: #f5f5f5; overflow-wrap: anywhere; }
	.targets { max-height: 36vh; }
	.life .target { width: 100%; gap: 12px; min-height: 56px; border-radius: 14px; padding: 8px 12px; }
	.target image { width: 36px; height: 36px; }
	.life .decisions { margin-top: 16px; }
	@media (max-width: 350px) {
		.fixed-list { gap: 12px; padding: 12px; }
		.fixed-item { gap: 4px; }
	}
</style>
