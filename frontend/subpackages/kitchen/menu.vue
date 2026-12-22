<template>
	<view class="life tonight" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<hako-header :title="target ? '历史菜单' : store.menuTitle" />
		<hako-skeleton v-if="!store.scope && (auth.busy || (space.signedIn && space.pair === undefined && !space.failed))" layout="menu" label="正在读取空间" />
		<hako-empty v-else-if="!store.scope && space.failed" failed title="双人空间加载失败" action="重新加载" @action="space.refresh" />
		<hako-empty v-else-if="target && !store.scope" :art="artwork + 'kitchen/dine.png'"
			title="在双人空间查看菜单" hint="登录并加入对方的空间，就能查看这份菜单。"
			:action="space.signedIn ? '进入双人空间' : '登录查看'" @action="space.signedIn ? personal('space') : account('login','resume=1')" />
		<hako-empty v-else-if="unavailable" :art="artwork + 'kitchen/not-found.png'"
			title="找不到这份菜单" hint="这份菜单不在当前空间里。" action="去选菜" @action="kitchen('choose')" />
		<hako-empty v-else-if="target ? failure && !past : store.failure && !store.meal" failed title="菜单暂时无法同步"
			:hint="failure || store.failure" action="重新同步" @action="reload(true)" />
		<hako-skeleton v-else-if="target ? !past : store.scope && !store.meal" layout="menu" label="正在同步菜单" />
		<view v-else class="inset content">
			<view class="between toolbar">
				<text v-if="past" class="heading">{{ past.mealDate }} · {{ slots[past.slot] }}</text>
				<menu-date v-else-if="store.scope" />
				<text v-else class="muted">本机菜单</text>
				<button hover-class="none" v-if="!past" class="row touch history" @click="kitchen('manage', 'view=history')">
					<hako-icon name="history" :size="17" />历史菜单
				</button>
			</view>
			<view v-if="store.scope && (connection === 'retrying' || (!target && store.failure))" class="between reconnect">
				<text>同步暂停，正在重连…</text>
				<button hover-class="none" class="link" @click="reload(true)">重新加载</button>
			</view>
			<view v-if="rows.length" class="panel dishes">
				<view class="between summary">
					<view class="row fill">
						<image class="avatar" :src="store.avatar" mode="aspectFill" />
						<image class="avatar second" :src="space.partnerAvatar" mode="aspectFill" />
						<text class="heading">{{ rows.length }} 道菜</text>
					</view>
					<view v-if="!past && store.scope && connection !== 'retrying' && !store.failure" class="row muted">
						<hako-icon v-if="synced && (!editing || draft === initialMessage)" name="check" color="#21845e" :size="16" />
						{{ editing && draft !== initialMessage ? '留言待保存' : synced ? '已同步' : '同步中…' }}
					</view>
				</view>
				<view v-for="item in rows" :key="item.id" class="row dish">
					<view class="row fill dish-link" :role="past ? undefined : 'button'" hover-class="none" @click="!past && kitchen('dish', 'id=' + item.id)">
						<view class="media"><dish-cover :photo="item.photo" :category="item.category" :source="item.sourceRecipeId" /></view>
						<view class="fill">
							<view class="name">{{ item.name }}</view>
							<view class="muted intent">{{ store.people[item.person] }} · {{ item.portions }} 份</view>
							<view v-for="line in item.taste" :key="line" class="taste">{{ line }}</view>
						</view>
					</view>
					<template v-if="!past">
						<button hover-class="none" v-if="item.person === 'partner'" class="pill soft join" :disabled="store.editingMenu || store.joining.includes(item.id)" @click="join(item.id)">我也想吃</button>
						<button hover-class="none" v-else class="center touch adjust" :aria-label="'调整' + item.name" @click="adjust(item.id)">
							<hako-icon name="more" :size="22" />
						</button>
					</template>
				</view>
				<button v-if="!past" class="center accent continue" hover-class="none" @click="kitchen('choose')">
					<hako-icon name="add" :color="theme.accent" :size="19" />继续加菜
				</button>
			</view>
			<hako-empty v-else-if="!past" compact :art="artwork + 'kitchen/dine.png'" title="还没选菜" hint="选一道想吃的菜，开始安排这顿饭。" action="去选菜" @action="kitchen('choose')" />

			<template v-if="past">
				<view v-if="past.message || past.privateNote" class="panel note">{{ past.privateNote ? '我的私人笔记：' + past.privateNote : past.message }}</view>
				<view v-if="past.groceries.length" class="panel list">
					<view class="heading">买菜清单</view>
					<view v-for="row in past.groceries" :key="row.key" class="between">
						<text class="fill">{{ row.bought ? '✓ ' : '' }}{{ row.name }}</text><text class="muted">{{ row.unit === '适量' ? '' : row.amount }} {{ row.unit }}</text>
					</view>
				</view>
			</template>
			<template v-else>
				<view v-if="rows.length || store.message || editing" class="panel note">
					<view class="row">
						<hako-icon name="chat" :size="20" color="#71717a" />
						<textarea v-model="message" class="fill" auto-height :maxlength="100" placeholder="给对方留句话…" confirm-type="done" :confirm-hold="false"
							@focus="begin" @confirm="save(false)" />
						<button hover-class="none" v-if="editing" class="link" :disabled="store.writing" @click="save(changed)">{{ changed ? '保留我的' : '保存' }}</button>
					</view>
					<view v-if="editing" class="between">
						<text class="muted fill">{{ changed ? '最新留言：' + (store.message || '已清空') : draft.length + '/100' }}</text>
						<button hover-class="none" class="link" @click="editing = false">{{ changed ? '采用新版' : '取消' }}</button>
					</view>
				</view>
				<button class="row panel shop" hover-class="none" @click="kitchen('shopping')">
					<image :src="artwork + 'kitchen/basket.png'" mode="aspectFit" />
					<view class="fill">
						<view class="heading">买菜清单</view>
						<view v-if="store.meal?.missingRecipes.length" class="muted">{{ store.meal.missingRecipes.length }} 道菜未列食材</view>
					</view>
					<text :class="store.missing ? 'accent' : 'muted'">{{ progress }}</text>
					<hako-icon name="next" :size="16" color="#71717a" />
				</button>
			</template>
			<button v-if="canRecord" class="pill soft record" hover-class="none" @click="record">
				<hako-icon name="camera" :size="20" :color="theme.accent" />记录这顿饭
			</button>
		</view>
		<choice-sheet v-if="adjusting" :dish="adjusting" @close="adjusting = undefined" />
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import { computed, ref, watch } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import DishCover from './dish-cover.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import { useDinner, tasteText, type Dish, type Choice } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { useAuthStore } from '@/stores/auth'
	import { readMenu, type Menu } from '@/api/kitchen'
	import { ApiError } from '@/api/request'
	import { message as failureText } from '@/api/validation'
	import { account, kitchen, personal } from '@/utils/navigation'
	import ChoiceSheet from './choice-sheet.vue'
	import MenuDate from './menu-date.vue'

	const { theme } = useTheme()
	const store = useDinner()
	const space = useSpace()
	const auth = useAuthStore()
	const adjusting = ref<Dish>()
	const target = ref('')
	const past = ref<Menu>()
	const failure = ref('')
	const unavailable = ref(false)
	const editing = ref(false)
	const draft = ref('')
	const initialMessage = ref('')
	const message = computed({
		get: () => editing.value ? draft.value : store.message,
		set: (value: string) => {
			begin()
			draft.value = value
		}
	})
	const changed = computed(() => initialMessage.value !== store.message)
	const progress = computed(() => {
		if (store.missing) return '还差 ' + store.missing + ' 样'
		if (!store.groceries.length) return '添加食材'
		return store.meal?.missingRecipes.length ? '待补充' : '已备齐'
	})
	function taste(item: Choice) {
		const mine = tasteText(item)
		const other = item.partnerTaste ? tasteText(item.partnerTaste) : ''
		if (item.person === 'both' && mine !== other && item.partnerTaste) {
			return [mine && '我：' + mine, other && store.partner + '：' + other].filter(Boolean)
		}
		return [mine || other].filter(Boolean)
	}
	const rows = computed(() => {
		const items = past.value ? past.value.choices.map(item => ({ ...item, category: '', sourceRecipeId: undefined }))
			: store.selected.map(item => ({ ...item, name: item.dish.name, photo: item.dish.photo, category: item.dish.category, sourceRecipeId: item.dish.sourceRecipeId }))
		return items.map(item => ({ ...item, taste: taste(item) }))
	})
	const canRecord = computed(() => {
		if (!rows.value.length) return false
		if (past.value) return past.value.mealDate <= store.today && (past.value.status === 'completed' || past.value.shared)
		return store.mealDate === store.today
	})

	onLoad(q => {
		if (q?.mealId && /^[a-f0-9-]{36}$/.test(q.mealId)) target.value = q.mealId
	})
	const messageDrafts = new Map<string, { text: string; original: string }>()
	watch([() => store.scope, () => store.mealDate], ([scope, date], [lastScope, lastDate]) => {
		if (scope !== lastScope) messageDrafts.clear()
		else if (editing.value && draft.value !== initialMessage.value) {
			messageDrafts.set(lastDate, { text: draft.value, original: initialMessage.value })
		}
		const saved = messageDrafts.get(date)
		messageDrafts.delete(date)
		editing.value = !!saved
		draft.value = saved?.text ?? ''
		initialMessage.value = saved?.original ?? ''
		past.value = undefined
		adjusting.value = undefined
		unavailable.value = false
		failure.value = ''
	}, { flush: 'sync' })
	const slots: Record<string,string> = { breakfast:'早餐', lunch:'午餐', dinner:'晚餐', supper:'夜宵' }
	const connection = useSpaceSync({ menu: reload })
	const synced = computed(() => connection.value === 'online' && !store.loading && !store.writing)
	async function reload(initial: boolean): Promise<boolean> {
		const id = store.scope
		failure.value = ''
		if (!target.value) {
			await Promise.all([store.refresh(true, initial ? undefined : store.menuId), space.refresh()])
			return !store.failure && !space.failed
		}
		try {
			const menu = await readMenu(id, target.value)
			if (id !== store.scope) return true
			if (menu.shared && menu.mealDate >= store.today) {
				target.value = ''
				store.setDate(menu.mealDate)
				store.applyMenu(menu)
				return reload(false)
			}
			if (!past.value || menu.version >= past.value.version) past.value = menu
			return true
		} catch (error) {
			if (id !== store.scope) return true
			if (error instanceof ApiError && error.code === 'couple_not_found') space.update(null)
			else if (error instanceof ApiError && error.code === 'meal_not_found') unavailable.value = true
			else failure.value = failureText(error)
			return unavailable.value
		}
	}
	function adjust(id: string) {
		adjusting.value = store.dishes.find(d => d.id === id)
	}
	function join(id: string) {
		const dish = store.dishes.find(d => d.id === id)
		if (dish) void store.join(dish)
	}
	function begin() {
		if (editing.value) return
		initialMessage.value = store.message
		draft.value = store.message
		editing.value = true
	}
	watch(() => store.message, value => {
		if (editing.value && draft.value === initialMessage.value) {
			draft.value = value
			initialMessage.value = value
		}
	})
	async function save(overwrite: boolean) {
		if (store.writing || !editing.value) return
		const value = draft.value.trim()
		if (changed.value && !overwrite && value !== store.message) {
			uni.showToast({ title: '请先核对最新留言', icon: 'none' })
			return
		}
		if (value === store.message || await store.saveMessage(value)) editing.value = false
	}
	function record() {
		const id = past.value?.id || store.menuId
		const date = past.value?.mealDate
		const day = date && date < store.today ? '&day=' + date : ''
		kitchen('record', id ? 'orderId=' + id + day : '')
	}

	usePullRefresh(async () => {
		if (store.scope) await reload(false)
	})
</script>

<style scoped>
	.tonight { background: var(--page-glow); --ink: #18181b; --quiet: #71717a; }
	.tonight .content { padding-top: 4px; padding-bottom: calc(28px + var(--safe)); }
	.toolbar { margin: 0 4px 10px; }
	.toolbar .history { gap: 5px; color: var(--quiet); font-size: 14px; }
	.reconnect { padding: 0 8px; margin-bottom: 8px; font-size: 14px; color: #97530b; }
	.dishes { padding: 0 16px; }
	.summary { padding: 16px 0 4px; }
	.summary .avatar { width: 36px; height: 36px; }
	.second { margin: 0 10px 0 -9px; }
	.summary .muted { font-size: 13px; gap: 4px; }
	.dish { min-height: 90px; border-bottom: 1px solid var(--line); }
	.dish .dish-link { gap: 12px; padding: 12px 0; }
	.dish .media { width: 62px; height: 62px; border-radius: 14px; }
	.name { font-size: 16px; font-weight: 600; overflow-wrap: anywhere; }
	.dish .intent { margin-top: 4px; font-size: 13px; overflow-wrap: anywhere; }
	.dish .taste { margin-top: 3px; color: #52525b; font-size: 14px; line-height: 21px; overflow-wrap: anywhere; }
	.dish .join { padding: 0 12px; margin-left: 4px; height: 44px; font-size: 14px; }
	.dishes .continue { height: 56px; gap: 6px; font-weight: 600; }
	.tonight .note, .tonight .shop, .tonight .list { margin-top: 16px; padding: 10px 16px; overflow-wrap: anywhere; }
	.note .row, .shop { gap: 10px; min-height: 44px; }
	.note .link { display: flex; align-items: center; justify-content: center; min-width: 44px; }
	.note textarea { min-height: 24px; padding: 10px 0; font-size: 15px; line-height: 24px; }
	.note .between { border-top: 1px solid var(--line); gap: 8px; }
	.shop image { width: 50px; height: 50px; }
	.shop .muted { font-size: 13px; }
	.tonight .list { padding: 16px; }
	.list .between { margin-top: 12px; gap: 12px; }
	.tonight .record { margin-top: 24px; }
</style>
