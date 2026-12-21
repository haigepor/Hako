<template>
	<view class="panel metadata">
		<button class="row choice" hover-class="none" :disabled="disabled" @click="openTime">
			<view class="center mark"><hako-icon name="time" :color="theme.accent" :size="18" /></view>记录时间
			<text class="fill value">{{ occurredAt ? timeLabel(occurredAt) : '现在' }}</text><hako-icon name="next" :size="15" color="#596372" />
		</button>
		<button class="row choice" hover-class="none" :disabled="disabled" @click="openLabels('places')">
			<view class="center mark"><hako-icon name="pin" :color="theme.accent" :size="18" /></view>地点
			<text class="fill value ellipsis">{{ place || '添加地点' }}</text><hako-icon name="next" :size="15" color="#596372" />
		</button>
		<button class="row choice" hover-class="none" :disabled="disabled" @click="openLabels('tags')">
			<view class="center mark"><hako-icon name="tag" :color="theme.accent" :size="18" /></view>标签
			<view v-if="tags.length" class="row fill selected-tags">
				<text class="chosen ellipsis">{{ tags[0] }}</text><text v-if="tags.length > 1">+{{ tags.length - 1 }}</text>
			</view>
			<text v-else class="fill value">添加标签</text><hako-icon name="next" :size="15" color="#596372" />
		</button>
		<button class="row choice" hover-class="none" :disabled="disabled" @click="openOrders">
			<view class="center mark kitchen"><hako-icon name="pot" color="#ce6416" :size="18" /></view>关联菜单
			<text class="fill value ellipsis">{{ orderLabel }}</text><hako-icon name="next" :size="15" color="#71717a" />
		</button>
		<button v-if="selectedOrder" class="row linked" hover-class="none" :disabled="disabled" @click="openOrders">
			<view class="meal-photo"><hako-photo :src="cover(selectedOrder)" /></view>
			<view class="fill">
				<view class="ellipsis">{{ dishNames(selectedOrder) }}</view>
				<view class="muted">{{ selectedOrder.dishes.length }} 道菜 · {{ initialOrder?.id === selectedOrder.id ? '记录时的菜单' : '查看份量' }}</view>
			</view>
			<text class="accent">更换</text>
		</button>
		<button hover-class="none" v-if="orderIssue" class="order-issue" :disabled="disabled" @click="openOrders">{{ orderIssue }}</button>
		<hako-sheet v-if="panel === 'time'" title="记录时间" @close="close">
			<view class="between row clock">
				<picker class="fill" mode="date" :disabled="!!fixedDay" start="1900-01-01" :end="today" :value="day" @change="setDay($event.detail.value)">
					<view class="field center time-cell">{{ day }}<hako-icon v-if="!fixedDay" name="down" :size="14" color="#71717a" /></view>
				</picker>
				<picker class="fill" mode="time" :value="hour" :end="day === today ? now : '23:59'" @change="hour = $event.detail.value">
					<view class="field center time-cell">{{ hour }}<hako-icon name="down" :size="14" color="#71717a" /></view>
				</picker>
			</view>
			<view class="between time-meta">
				<text class="muted">{{ fixedDay ? '纪念日当天 · 北京时间' : '北京时间' }}</text>
				<button hover-class="none" v-if="!fixedDay || fixedDay === today" class="link reset-time" @click="resetTime">{{ day === today ? '恢复当前时间' : '回到今天此刻' }}</button>
			</view>
			<button hover-class="none" class="pill apply" @click="confirmTime">确定</button>
		</hako-sheet>
		<hako-sheet v-if="panel === 'places'" title="添加地点" @close="close">
			<view class="row field query">
				<hako-icon name="search" color="#596372" />
				<input class="fill" maxlength="80" placeholder="搜索或手动输入地点" v-model="text" confirm-type="done" @confirm="confirmPlace" />
				<button hover-class="none" v-if="text" class="center touch" aria-label="清空地点" @click="text = ''"><hako-icon name="x" :size="17" /></button>
			</view>
			<!-- #ifdef MP-WEIXIN -->
			<button hover-class="none" class="link row locate" @click="choosePlace"><hako-icon name="map" :color="theme.accent" :size="18" />地图选点</button>
			<!-- #endif -->
			<scroll-view scroll-y class="place-list">
				<button hover-class="none" v-for="name in places" :key="name" class="row choice" :aria-checked="name === text.trim()" @click="text = name">
					<hako-icon :name="name ? 'pin' : 'eyeOff'" />
					<text class="fill wrap">{{ name || '不显示地点' }}</text>
					<hako-icon v-if="name === text.trim()" name="checkCircle" :color="theme.accent" :size="22" />
					<view v-else class="radio-ring" />
				</button>
				<view v-if="labelLoading" class="notice">正在读取常用地点…</view>
				<view v-else-if="labelError" class="notice">常用地点加载失败，可以手动填写。</view>
			</scroll-view>
			<button hover-class="none" class="pill apply" @click="confirmPlace">确定</button>
		</hako-sheet>
		<hako-sheet v-if="panel === 'tags'" title="选择标签 · 可多选" @close="close">
			<view class="row field query">
				<hako-icon name="add" color="#596372" />
				<input class="fill" maxlength="16" placeholder="新建标签" v-model="text" confirm-type="done" @confirm="addTag" />
				<button hover-class="none" class="link touch" v-if="text.trim()" @click="addTag">添加</button>
				<text v-else class="muted">{{ pendingTags.length }}/10</text>
			</view>
			<scroll-view scroll-y class="tag-list">
				<view class="chips">
					<button hover-class="none" v-for="name in tagOptions" :key="name" class="chip" :class="{ chosen: pendingTags.includes(name) }"
						:aria-checked="pendingTags.includes(name)" @click="toggleTag(name)">
						<text class="wrap">{{ name }}</text>
						<hako-icon v-if="pendingTags.includes(name)" name="check" :color="theme.accent" :size="15" />
					</button>
				</view>
				<view v-if="labelLoading" class="notice">正在读取常用标签…</view>
				<view v-else-if="labelError" class="notice">常用标签加载失败，可以手动添加。</view>
			</scroll-view>
			<button hover-class="none" class="pill apply" @click="confirmTags">确定</button>
		</hako-sheet>
		<hako-sheet v-if="panel === 'orders'" title="关联菜单" @close="close">
			<view v-if="orderIssue" class="warning">{{ orderIssue }}</view>
			<scroll-view scroll-y class="order-list" @scrolltolower="loadOlder">
				<button v-for="order in orders" :key="order.id" class="row choice meal" hover-class="none" :aria-checked="pendingOrder === order.id" @click="pendingOrder = order.id">
					<view class="meal-photo"><hako-photo :src="cover(order)" /></view>
					<view class="fill">
						<view v-if="pendingOrder === order.id" class="wrap">{{ portions(order) }}</view>
						<view v-else class="ellipsis">{{ dishNames(order) }}</view>
						<view class="muted">{{ order.mealDate }} · {{ slot(order) }}{{ initialOrder?.id === order.id ? ' · 记录时的菜单' : '' }}</view>
					</view>
					<hako-icon v-if="pendingOrder === order.id" name="checkCircle" :color="theme.accent" :size="22" />
					<view v-else class="radio-ring" />
				</button>
				<hako-skeleton v-if="loading && !orders.length" :rows="2" label="正在读取菜单" />
				<view v-else-if="loading" class="notice">正在读取菜单…</view>
				<button hover-class="none" v-else-if="orderError || more" class="center link older" @click="loadOrders()">{{ orderError ? '菜单加载失败，重试' : '更早的菜单' }}</button>
				<hako-empty v-else-if="!orders.length" compact :art="artwork + 'kitchen/dine.png'"
					title="还没有可关联的菜单" hint="今天或之前选过菜的菜单会显示在这里，也可以直接写记录。" />
			</scroll-view>
			<view class="decisions">
				<button hover-class="none" class="pill cancel" @click="selectOrder(null)">不关联</button>
				<button hover-class="none" class="pill" :disabled="!pendingMenu" @click="pendingMenu && selectOrder(pendingMenu)">确认关联</button>
			</view>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { computed, onUnmounted, ref, watch, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { useTheme } from '@/composables/useTheme'
	import { storyLabels, storyOrders } from '@/api/story-editor'
	import { beijingDate, menuForRecord, type StoryOrder } from '@/api/records'

	const props = defineProps({
		space: { type: String, required: true },
		disabled: Boolean,
		occurredAt: { type: String, required: true },
		fixedDay: String,
		place: { type: String, required: true },
		tags: { type: Array as PropType<string[]>, required: true },
		orderId: { type: String, required: true },
		initialOrder: Object as PropType<StoryOrder | null>,
		selectedOrder: Object as PropType<StoryOrder>,
		orderIssue: String
	})
	const emit = defineEmits<{ time: [iso: string]; place: [name: string]; tags: [names: string[]]; order: [menu: StoryOrder | null] }>()
	const { theme } = useTheme()
	const panel = ref<'time' | 'places' | 'tags' | 'orders' | ''>('')
	const close = () => { panel.value = '' }
	const toast = (title: string) => uni.showToast({ title, icon: 'none' })
	const day = ref('')
	const hour = ref('')
	const today = ref('')
	const now = ref('')
	function timeLabel(iso: string) {
		const stamp = beijingDate(iso)
		return stamp.slice(0, 4) === beijingDate(Date.now()).slice(0, 4) ? stamp.slice(5) : stamp
	}
	function openTime() {
		const current = beijingDate(Date.now())
		today.value = current.slice(0,10)
		now.value = current.slice(11)
		const original = props.occurredAt ? beijingDate(props.occurredAt) : current
		day.value = original.slice(0,10)
		hour.value = original.slice(11)
		panel.value = 'time'
	}
	function setDay(value: string) {
		day.value = value
		if (day.value === today.value && hour.value > now.value) hour.value = now.value
	}
	function resetTime() {
		const current = beijingDate(Date.now())
		day.value = today.value = current.slice(0,10)
		hour.value = now.value = current.slice(11)
	}
	function confirmTime() {
		const stamp = day.value + 'T' + hour.value + ':00+08:00'
		if (Date.parse(stamp) > Date.now()) return toast('记录时间不能晚于现在')
		emit('time', stamp)
		close()
	}

	const text = ref('')
	const labels = ref<string[]>([])
	const pendingTags = ref<string[]>([])
	const labelError = ref(false)
	const labelLoading = ref(false)
	const places = computed(() => [...new Set(['', text.value.trim(), props.place, ...labels.value])])
	const tagOptions = computed(() => [...new Set([...props.tags, ...labels.value, ...pendingTags.value])])
	let revision = 0
	function openLabels(kind: 'places' | 'tags') {
		text.value = kind === 'places' ? props.place : ''
		pendingTags.value = [...props.tags]
		panel.value = kind
		labels.value = []
		labelError.value = false
	}
	watch([panel, () => panel.value === 'places' ? text.value.trim() : ''], ([kind, q], _, cleanup) => {
		const run = ++revision
		if (kind !== 'places' && kind !== 'tags') return
		labelLoading.value = true
		const timer = setTimeout(async () => {
			try {
				const result = await storyLabels(props.space, kind, q)
				if (run === revision) { labels.value = result; labelError.value = false }
			} catch { if (run === revision) labelError.value = true }
			finally { if (run === revision) labelLoading.value = false }
		}, q ? 180 : 0)
		cleanup(() => clearTimeout(timer))
	})
	function choosePlace() {
		uni.chooseLocation({
			success: result => { text.value = (result.name || result.address || '').slice(0, 80) },
			fail: ({ errMsg }) => { if (!errMsg.includes('cancel')) toast('无法打开地图，可以手动输入地点') }
		})
	}
	function confirmPlace() {
		emit('place', text.value.trim())
		close()
	}
	function toggleTag(name: string) {
		const selected = pendingTags.value
		if (selected.includes(name)) selected.splice(selected.indexOf(name), 1)
		else if (selected.length >= 10) return toast('最多选择 10 个标签')
		else selected.push(name)
	}
	function addTag() {
		const name = text.value.trim()
		if (name && !pendingTags.value.includes(name)) {
			if (pendingTags.value.length >= 10) return toast('最多选择 10 个标签')
			pendingTags.value.push(name)
		}
		text.value = ''
	}
	function confirmTags() {
		addTag()
		if (text.value.trim()) return
		emit('tags', [...pendingTags.value])
		close()
	}

	const pages = ref<StoryOrder[]>([])
	const direct = ref<StoryOrder>()
	const orders = computed(() => {
		const menus = new Map<string, StoryOrder>()
		const selected = pages.value.find(menu => menu.id === props.orderId)
		if (selected) menus.set(selected.id, selected)
		if (direct.value) menus.set(direct.value.id, direct.value)
		if (props.initialOrder) menus.set(props.initialOrder.id, props.initialOrder)
		for (const menu of pages.value) if (!menus.has(menu.id)) menus.set(menu.id, menu)
		return [...menus.values()]
	})
	const pendingOrder = ref('')
	const pendingMenu = computed(() => orders.value.find(item => item.id === pendingOrder.value))
	const loading = ref(false)
	const orderError = ref(false)
	const more = ref(true)
	const slots: Record<string,string> = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐', supper: '夜宵' }
	const slot = (order: StoryOrder) => slots[order.slot] || '用餐'
	const cover = (order: StoryOrder) => order.dishes.find(dish => dish.thumbnailUrl)?.thumbnailUrl ?? ''
	const dishNames = (order: StoryOrder) => order.dishes.map(dish => dish.name).join('、') || slot(order)
	const portions = (order: StoryOrder) => order.dishes.map(dish => dish.name + ' × ' + dish.portions).join('、')
	const orderLabel = computed(() => {
		if (!props.orderId) return '选择菜单'
		if (props.orderIssue) return '待确认'
		const menu = props.selectedOrder
		return menu ? menu.mealDate + ' · ' + slot(menu) : '读取中…'
	})
	let request = 0
	let lookupPending = false
	onUnmounted(() => { request++ })
	async function loadOrders(reload = false) {
		if (loading.value && !reload) return
		const run = ++request
		if (reload) {
			pages.value = []
			direct.value = undefined
			more.value = true
			lookupPending = !!props.orderId && props.orderId !== props.initialOrder?.id
		}
		loading.value = true
		orderError.value = false
		try {
			if (more.value) {
				const page = await storyOrders(props.space, pages.value.length)
				if (run !== request) return
				pages.value.push(...page)
				more.value = page.length === 50
			}
			if (lookupPending && !orders.value.some(item => item.id === props.orderId)) {
				const current = await menuForRecord(props.space, props.orderId)
				if (run !== request) return
				direct.value = current
			}
			lookupPending = false
		} catch { if (run === request) orderError.value = true }
		finally { if (run === request) loading.value = false }
	}
	function loadOlder() {
		if (more.value && !orderError.value) void loadOrders()
	}
	function openOrders() {
		pendingOrder.value = props.orderId
		panel.value = 'orders'
		void loadOrders(true)
	}
	function selectOrder(menu: StoryOrder | null) {
		emit('order', menu)
		close()
	}
</script>

<style scoped>
	.metadata.panel { margin-top: 16px; padding: 4px 16px; overflow: visible; }
	.metadata .choice { min-height: 56px; gap: 10px; width: 100%; font-weight: 500; }
	.mark { width: 32px; height: 32px; border-radius: 12px; background: var(--tint); }
	.kitchen { background: #fff2e5; }
	.choice + .choice { border-top: 1px solid var(--line); }
	.metadata .order-issue, .warning { padding: 10px 12px; margin-bottom: 10px; font-size: 14px; color: #ac321c; background: #ffede8; border-radius: 12px; }
	.metadata .order-issue { width: 100%; min-height: 44px; }
	.value, .selected-tags { text-align: right; font-size: 14px; color: #71717a; font-weight: 400; }
	.metadata .linked { width: 100%; margin-bottom: 12px; padding: 10px; background: #f7f7f8; border-radius: 16px; gap: 10px; font-size: 14px; font-weight: 550; }
	.linked .muted { margin-top: 4px; font-size: 13px; }
	.linked .meal-photo { width: 44px; height: 44px; }
	.older { width: 100%; }
	.selected-tags { justify-content: flex-end; gap: 5px; }
	.selected-tags .chosen { padding: 4px 12px; border-radius: 18px; font-size: 13px; min-width: 0; }
	.clock { gap: 10px; margin-top: 10px; }
	.clock .field { min-height: 52px; font-size: 16px; font-weight: 600; gap: 6px; padding: 0 12px; border: 1px solid #eceef2; }
	.time-meta { min-height: 44px; margin-top: 6px; padding: 0 2px; gap: 12px; }
	.time-meta .muted { line-height: 1.4; }
	.reset-time { padding: 0 4px; flex: none; }
	.metadata .apply { margin-top: 14px; }
	.metadata .query { padding: 0 12px; height: 46px; gap: 8px; }
	.query input { height: 44px; }
	.locate { gap: 6px; }
	.place-list, .tag-list, .order-list { max-height: 42vh; }
	.tag-list .chips { margin-top: 14px; gap: 10px; }
	.chips .chip { height: auto; min-height: 44px; max-width: 100%; gap: 6px; padding: 8px 16px; }
	.wrap { white-space: normal; word-break: break-all; }
	.radio-ring { width: 18px; height: 18px; border-radius: 50%; border: 1px solid #94a1b6; flex: none; }
	.metadata .meal { padding: 10px 0; min-height: 76px; }
	.meal-photo { width: 52px; height: 52px; flex: none; border-radius: 12px; overflow: hidden; }
	.meal .muted { margin-top: 4px; font-size: 13px; }
	@media (max-width: 345px) {
		.metadata.panel { padding-inline: 12px; }
		.metadata .choice { gap: 6px; font-size: 14px; }
		.mark { width: 28px; height: 28px; }
		.value { font-size: 13px; }
		.clock .field { font-size: 15px; gap: 4px; }
	}
</style>
