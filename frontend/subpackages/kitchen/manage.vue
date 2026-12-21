<template>
	<view class="life" :class="{ catalog: !history && !scenes }" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view v-if="conflict" class="review">
			<hako-header title="核对菜品" intercept @back="returnToDraft" />
			<view class="inset">
				<template v-if="conflict.latest">
					<view class="heading">「{{ conflict.latest.name }}」已有新版本</view>
					<view class="muted">{{ conflict.fields.length ? '请选择要保留的内容。其余修改会一起带回编辑页。' : '你们的修改没有冲突。请返回编辑页核对后再保存。' }}</view>
					<view v-if="combined.length" class="panel change">
						<view class="heading">可直接合并</view>
						<view v-for="row in combined" :key="row.key" class="combined">
							<view class="muted">{{ row.source }} · {{ row.label }}</view>
							<view>{{ row.value }}</view>
						</view>
					</view>
					<view v-for="field in conflict.fields" :key="field.key" class="panel change">
						<view class="heading">{{ field.label }}</view>
						<button hover-class="none" v-for="option in field.options" :key="option.label" class="row version" :class="{ chosen: field.mine === option.mine }"
							:aria-checked="field.mine === option.mine" @click="field.mine = option.mine">
							<view class="fill">
								<view class="muted">{{ option.label }}</view>{{ option.value }}
								<view v-if="option.photos.length" class="row">
									<view v-for="path in option.photos" :key="path" class="media"><hako-photo :src="path" /></view>
								</view>
							</view>
							<hako-icon v-if="field.mine === option.mine" name="check" :color="theme.accent" />
						</button>
					</view>
				</template>
				<template v-else>
					<view class="heading">「{{ conflict.mine.name }}」已被删除</view>
					<view class="muted">可以把文字和本机新选的照片存为新菜品草稿，原菜品的云端照片需重新添加。</view>
				</template>
			</view>
			<view class="footer">
				<button class="pill" hover-class="none" @click="resolveConflict">{{ conflict.latest ? '合并后继续编辑' : '转为新菜品草稿' }}</button>
			</view>
		</view>
		<dish-editor class="dish-editor" v-else-if="draft" :initial="draft" :saving="busy" :save-error="saveError"
			:scenario="scenario" :part="part" @close="closeEditor" @save="save" />
		<template v-else>
		<hako-header :title="title" :intercept="historyDetail || !!modal" @back="back" />
		<view v-if="history" class="inset">
			<view v-if="historyDetail" class="heading">昨天 · 晚餐</view>
			<view v-if="historyDetail">
				<view class="panel">
					<view v-for="dish in yesterday" :key="dish.id" class="row dish">
						<view class="media" ><hako-photo :src="dish.photo" /></view>
						<view>{{ dish.name }}<view class="muted">{{ dish.id === 'wings' ? '少糖' : '不放葱' }}</view></view>
					</view>
				</view>
				<view class="panel padded">今晚我来洗碗！</view>
				<view class="footer save"><button hover-class="none" class="pill" @click="repeat">再吃一次</button></view>
			</view>
			<template v-else-if="!store.sample">
				<view v-for="meal in historyCards" :key="meal.id" class="panel history-card">
					<button class="between history-title" hover-class="none" @click="viewMenu(meal.id)">
						<view class="row"><text>{{ meal.day }}</text><text class="muted">{{ meal.status === 'completed' ? '已完成' : meal.weekday }}</text></view>
						<view class="row muted">{{ meal.slotName }} · {{ meal.count }} 道菜<hako-icon name="next" :size="16" /></view>
					</button>
					<view v-for="item in meal.preview" :key="item.id" class="row past-dish">
						<view class="media" @click="viewMenu(meal.id)"><hako-photo :src="item.photo" /></view>
						<button class="between fill" hover-class="none" @click="viewMenu(meal.id)">
							<text class="fill ellipsis">{{ item.name }}</text>
							<text class="muted">{{ item.portions }} 份</text>
						</button>
					</view>
					<button hover-class="none" v-if="meal.count > meal.preview.length" class="link history-more" @click="viewMenu(meal.id)">查看全部 {{ meal.count }} 道菜</button>
					<view v-if="meal.readonly" class="muted readonly">未完成 · 仅供回看</view>
					<view v-else-if="meal.count" class="actions history-actions">
						<button v-if="meal.date <= store.today" class="pill soft" hover-class="none" @click="recordMeal(meal)">记录这顿饭</button>
						<button class="pill" :disabled="!!repeating" hover-class="none" @click="reorder(meal.id)">{{ repeating === meal.id ? '添加中…' : '再吃一次' }}</button>
					</view>
				</view>
				<hako-skeleton v-if="(!dinners.length && store.scope && !historyError && !historyLoaded) || (space.signedIn && space.pair === undefined && !space.failed)" layout="dish" label="正在读取历史菜单" />
				<hako-empty v-else-if="!store.scope && space.failed" :art="artwork + 'kitchen/dine.png'"
					title="双人空间加载失败" action="重新加载" @action="space.refresh" />
				<hako-empty v-else-if="!store.scope" :art="artwork + 'kitchen/dine.png'" title="一起选菜，随时回看"
					hint="开启双人空间后，可以按日期查看过去的菜单。" :action="space.signedIn ? '邀请另一半' : '登录查看'" @action="personal('space')" />
				<hako-empty class="empty-state" v-else-if="historyError" compact failed title="历史菜单加载失败" action="重新加载" @action="loadHistory(true)" />
				<view v-else-if="fetching && requestedCount > offset" class="center muted">正在读取更早的菜单…</view>
				<button hover-class="none" v-else-if="moreDinners" class="center link" @click="loadHistory()">更早的菜单</button>
				<hako-empty class="empty-state" v-else-if="!dinners.length" :art="artwork + 'kitchen/dine.png'"
					title="还没有历史菜单" hint="今天选好菜，明天就能在这里回看。" action="去选菜" @action="kitchen('choose')" />
				<button hover-class="none" v-if="dinners.length && !moreDinners" class="center link" @click="goRecords">查看我们的日常</button>
				<hako-sheet v-if="modal === '今天已有菜单' && existingMenu" :title="modal" @close="modal = ''">
					<view class="existing-note">今天已选 {{ existingMenu.choices.length }} 道菜，这次没有添加或替换菜品。</view>
					<view class="decisions">
						<button hover-class="none" class="pill cancel" @click="modal = ''">留在这里</button>
						<button hover-class="none" class="pill" @click="openToday(existingMenu)">查看今天的菜单</button>
					</view>
				</hako-sheet>
			</template>
			<template v-else>
				<button hover-class="none" class="panel padded" @click="historyDetail = true">
					<view class="between">昨天 · 晚餐<text class="muted">{{ yesterday.length }} 道菜</text></view>
					<view class="row yesterday">
						<view v-for="dish in yesterday" :key="dish.id" class="fill"><view class="media" ><hako-photo :src="dish.photo" /></view>{{ dish.name }}</view>
					</view>
				</button>
				<button hover-class="none" class="row panel padded" @click="goRecords"><hako-icon name="history" :color="theme.accent" />我们的美食记录</button>
			</template>
		</view>
		<view v-else-if="scenes" class="inset">
			<template v-for="group in groups" :key="group.title">
				<view class="heading">{{ group.title }}</view>
				<view class="panel">
					<button hover-class="none" v-for="label in group.links" :key="label" class="between entry" @click="scene(label)">{{ label }}<hako-icon name="next" :size="15" /></button>
				</view>
			</template>
		</view>
		<view v-else class="inset">
			<view class="row toolbar">
				<view class="panel row fill">
					<hako-icon name="search" color="#71717a" :size="18" />
					<input class="fill" v-model="term" placeholder="搜索菜名或口味" confirm-type="search" />
					<button hover-class="none" v-if="term" class="touch center" aria-label="清空搜索" @click="term = ''"><hako-icon name="x" :size="17" color="#71717a" /></button>
				</view>
				<button class="pill soft" hover-class="none" @click="kitchen('categories')"><hako-icon name="tag" :size="17" :color="theme.accent" />分类管理</button>
			</view>
			<view class="row filters">
				<button hover-class="none" v-for="(item, i) in filters" :key="item" class="center tab" :aria-selected="i === tab" :class="{ active: i === tab }" @click="tab = i">
					{{ item }}<text>{{ counts[i] }}</text>
				</button>
				<button class="row filter-btn" :class="{ accent: category }" hover-class="none" @click="modal = '按分类筛选'">
					<text class="ellipsis">{{ category || '筛选' }}</text><hako-icon name="down" :size="14" :color="category ? theme.accent : '#71717a'" />
				</button>
			</view>
			<view v-if="connection === 'retrying' && !store.failure" class="notice">同步暂停，正在重连…</view>
			<view v-else-if="!store.scope && !store.sample" class="notice">本机菜单 · 登录并配对后可同步</view>
			<button v-if="store.pendingDish" class="row panel resume" hover-class="none" @click="edit(store.pendingDish)">
				<hako-icon name="edit" :size="18" :color="theme.accent" />
				<text class="fill ellipsis">草稿 · {{ store.pendingDish.name || '未命名菜品' }}</text>
				<text class="accent">继续编辑</text><hako-icon name="next" :size="14" :color="theme.accent" />
			</button>
			<view v-if="shown.length" class="panel dishes">
				<view v-for="dish in shown" :key="dish.id" class="row item">
					<button class="row fill summary" hover-class="none" @click="edit(dish)">
						<view class="media"><dish-cover :photo="dish.photo" :category="dish.category" /></view>
						<view class="fill">
							<view class="ellipsis heading">{{ dish.name }}</view>
							<view class="muted ellipsis">{{ dish.category }}{{ dish.minutes ? ' · ' + dish.minutes + ' 分钟' : '' }}</view>
							<view class="row tags">
								<text v-if="dish.hidden">已隐藏</text>
								<text v-else-if="dish.difficulty" class="soft">{{ dish.difficulty }}</text>
								<text v-if="dish.flavor" class="ellipsis">{{ dish.flavor }}</text>
							</view>
						</view>
					</button>
					<button v-if="dish.hidden" class="link touch" :disabled="busy" hover-class="none" @click="setHidden(dish,false)">恢复</button>
					<button v-else class="touch center" :aria-label="'编辑' + dish.name" hover-class="none" @click="edit(dish)"><hako-icon name="edit" :color="theme.accent" /></button>
					<button class="touch center" :aria-label="dish.name + '更多操作'" hover-class="none" @click="more(dish)"><hako-icon name="more" color="#71717a" /></button>
				</view>
			</view>
			<hako-skeleton v-if="(store.loading || busy) && !shown.length" layout="dish" label="正在加载菜品" />
			<hako-empty class="empty-state" v-else-if="store.failure" compact failed title="菜品加载失败" :hint="store.failure" action="重新加载" @action="store.refresh(false)" />
			<hako-empty class="empty-state" v-else-if="!store.dishes.length" :art="artwork + 'kitchen/empty.png'"
				title="还没有菜品" hint="先把你们爱吃的那道菜加进来吧。" />
			<hako-empty class="empty-state" v-else-if="!shown.length" compact :art="artwork + 'kitchen/not-found.png'"
				:title="tab === 2 && !category && !term ? '没有隐藏的菜品' : '没找到符合条件的菜品'"
				action="查看全部菜品" @action="resetFilters" />
			<view v-if="hidden" class="between undo"><text class="fill ellipsis">已隐藏「{{ hidden.name }}」</text><button hover-class="none" class="touch center" @click="setHidden(hidden,false)">撤销</button></view>
			<view class="footer"><button class="pill" :disabled="busy" hover-class="none" @click="edit()"><hako-icon name="add" color="#fff" />新增菜品</button></view>
		</view>
		<hako-sheet v-if="modal === '按分类筛选'" title="按分类筛选" @close="modal = ''">
			<hako-skeleton v-if="store.loading && !store.categories.length" layout="dish" label="正在加载分类" />
			<hako-empty v-else-if="store.failure && !store.categories.length" compact failed title="分类加载失败" action="重新加载" @action="store.refresh(false)" />
			<hako-empty v-else-if="!store.categories.length" compact :art="artwork + 'kitchen/steps.png'"
				title="还没有自定义分类" hint="添加分类后，就能按分类筛选菜品。" action="管理分类" @action="modal = ''; kitchen('categories')" />
			<button hover-class="none" v-if="store.categories.length" class="between filter-line" @click="filter('')">
				全部分类<hako-icon v-if="!category" name="check" :color="theme.accent" />
			</button>
			<button v-for="item in store.categories" :key="item.id || item.name" class="row filter-line" hover-class="none" @click="filter(item.name)">
				<image :src="categoryImage(item.icon)" mode="aspectFit" />
				<text class="fill ellipsis">{{ item.name }}</text><hako-icon v-if="category === item.name" name="check" :color="theme.accent" />
			</button>
		</hako-sheet>
		<hako-sheet v-if="modal === '更多操作' && active" :title="active.name" @close="modal = ''">
			<view class="row selection">
				<view class="media"><dish-cover :photo="active.photo" :category="active.category" /></view>
				<text class="fill ellipsis">{{ active.category }}</text><text v-if="active.minutes">{{ active.minutes }} 分钟</text>
			</view>
			<button hover-class="none" class="row entry" @click="edit(active)"><hako-icon name="edit" />编辑菜品</button>
			<button hover-class="none" class="row entry" :disabled="busy" @click="setHidden(active,!active.hidden)">
				<hako-icon :name="active.hidden ? 'eye' : 'eyeOff'" />
				<view>{{ active.hidden ? '恢复显示' : '隐藏菜品' }}<view v-if="!active.hidden" class="muted">从点菜页和未过期菜单中移除</view></view>
			</button>
			<button hover-class="none" class="row entry red" :disabled="busy" @click="modal = '删除菜品'"><hako-icon name="trash" color="#ef444e" />删除菜品</button>
		</hako-sheet>
		<view v-if="modal === '删除菜品' && active" class="confirm center" @touchmove.stop.prevent>
			<view class="panel">
				<view class="heading">删除「{{ active.name }}」？</view>
				<view class="muted">删除后无法恢复。<view>历史菜单和美食记录会保留。</view></view>
				<view class="decisions">
					<button hover-class="none" class="pill cancel" :disabled="busy" @click="modal = ''">取消</button>
					<button hover-class="none" class="pill destructive" :disabled="busy" @click="remove">{{ busy ? '删除中…' : '确认删除' }}</button>
				</view>
			</view>
		</view>
		</template>
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { computed, ref, watch, onUnmounted } from 'vue'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import { onHide, onLoad, onReachBottom } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner, type Dish } from '@/stores/dinner'
	import { kitchen, home, personal } from '@/utils/navigation'
	import DishCover from './dish-cover.vue'
	import { categoryImage } from './category-art'
	import DishEditor from './dish-editor.vue'
	import { useSpace } from '@/stores/space'
	import { imageBatch } from '@/api/images'
	import { completedDinners, patchDish, saveDish, deleteDish, repeatDinner, today, tonight, type Menu } from '@/api/kitchen'
	import { ApiError } from '@/api/request'
	import { message, showError } from '@/api/validation'
	import { recipePhotos, recipeSteps } from './demo-recipes'

	const store = useDinner()
	const space = useSpace()
	const busy = ref(false)
	const saveError = ref('')
	let upload = imageBatch()
	const { theme } = useTheme()
	const term = ref('')
	const category = ref('')
	const filters = ['全部', '可点', '已隐藏']
	const active = ref<Dish>()
	const hidden = ref<Dish>()
	let timer: ReturnType<typeof setTimeout>
	onUnmounted(() => clearTimeout(timer))
	const scenes = ref(false)
	const scenario = ref('')
	const part = ref('')
	const openedDirectly = ref(false)
	const groups = [
		{ title: '双人厨房', links: ['菜品管理','从空白新增','编辑可乐鸡翅','分类管理','厨房点菜','搜索菜品'] },
		{ title: '边界状态', links: ['空菜单','菜名重复','上传失败','保存中断'] }
	]
	const tab = ref(0)
	const modal = ref('')
	const draft = ref<Dish>()
	let baseline: Dish | undefined
	let resumed = false
	const fieldLabels = {
		name: '菜名', category: '分类', minutes: '用时', difficulty: '难度', flavor: '口味',
		hidden: '菜单显示', ingredients: '食材用量', steps: '烹饪步骤', photos: '菜品照片'
	}
	type Field = keyof typeof fieldLabels
	type Difference = { key: Field; label: string; mine: boolean; options: ReturnType<typeof versionOption>[] }
	const conflict = ref<{ mine: Dish; latest?: Dish; fields: Difference[] }>()
	watch(() => store.categories.map(({ id, name }) => ({ id, name })), (list, before) => {
		function remap(name: string) {
			const id = before.find(c => c.name === name)?.id
			return list.find(c => id ? c.id === id : c.name === name)?.name || ''
		}
		category.value = remap(category.value)
		if (store.pendingDish) store.pendingDish.category = remap(store.pendingDish.category)
		if (baseline) baseline.category = remap(baseline.category)
	})
	const history = ref(false)
	const historyDetail = ref(false)
	type Dinner = Awaited<ReturnType<typeof completedDinners>>['dinners'][number]
	const dinners = ref<Dinner[]>([])
	const slots: Record<string, string> = { breakfast:'早餐', lunch:'午餐', dinner:'晚餐', supper:'夜宵' }
	const historyCards = computed(() => dinners.value.map(meal => {
		const [year, month, date] = meal.date.split('-')
		const prefix = year === store.today.slice(0, 4) ? '' : year + '年'
		return {
			id: meal.id, date: meal.date, status: meal.status, count: meal.dishes.length,
			day: prefix + Number(month) + '月' + Number(date) + '日',
			weekday: '周' + '日一二三四五六'[new Date(meal.date).getUTCDay()],
			slotName: slots[meal.slot] || '菜单', preview: meal.dishes.slice(0, 3),
			readonly: meal.status !== 'draft' && meal.status !== 'completed'
		}
	}))
	const fetching = ref(false)
	const historyError = ref(false)
	const historyLoaded = ref(false)
	const moreDinners = ref(false)
	const offset = ref(0)
	const requestedCount = ref(0)
	let historyTotal = 0
	let historyRequest = 0
	const existingMenu = ref<Menu>()
	const repeating = ref('')
	let repeatRequest = 0
	onHide(() => {
		repeatRequest++
		repeating.value = ''
	})
	onReachBottom(() => {
		if (history.value && moreDinners.value && !historyError.value) void loadHistory()
	})
	async function loadHistory(reload = false) {
		const space = store.scope
		if (!space) return false
		// A live refresh must also finish a pending “load more” request.
		if (!reload) requestedCount.value = offset.value + 1
		if (fetching.value && !reload) return false
		const request = ++historyRequest
		fetching.value = true
		historyError.value = false
		try {
			let cursor = reload ? 0 : offset.value
			const list = reload ? [] : [...dinners.value]
			let total = historyTotal
			let more = false
			do {
				const page = await completedDinners(space, cursor)
				if (request !== historyRequest) return false
				list.push(...page.dinners)
				total = page.total
				more = page.more && page.offset > cursor
				// Past shared menus and completed meals are frozen. Recheck every mutable legacy row.
				if (cursor === 0 && total === historyTotal && page.offset < offset.value &&
					page.dinners.every((meal, index) => meal.id === dinners.value[index]?.id)) {
					const tail = dinners.value.slice(page.offset)
					if (tail.every(meal => meal.status === 'draft' || meal.status === 'completed')) {
						list.push(...tail)
						cursor = offset.value
						more = cursor < total
						continue
					}
				}
				cursor = page.offset
			} while (more && cursor < requestedCount.value)
			historyTotal = total
			offset.value = requestedCount.value = cursor
			dinners.value = [...new Map(list.map(meal => [meal.id, meal])).values()]
			moreDinners.value = more
			historyLoaded.value = true
			return true
		} catch {
			if (request === historyRequest) historyError.value = true
			return false
		} finally { if (request === historyRequest) fetching.value = false }
	}
	watch(() => store.scope, () => {
		historyRequest++
		repeatRequest++
		repeating.value = ''
		existingMenu.value = undefined
		dinners.value = []
		historyTotal = offset.value = requestedCount.value = 0
		historyLoaded.value = false
		moreDinners.value = historyError.value = fetching.value = false
		busy.value = false
		clearUndo()
		baseline = draft.value = active.value = undefined
		conflict.value = undefined
		tab.value = 0
		openedDirectly.value = false
		part.value = scenario.value = ''
		modal.value = saveError.value = term.value = category.value = ''
		historyDetail.value = false
	}, { flush: 'sync' })
	function refreshCatalog() {
		return store.refresh(!!store.menuId,store.menuId || undefined)
	}
	const connection = useSpaceSync({ menu: async () => {
		if (history.value) return loadHistory(true)
		await refreshCatalog()
		return !store.failure
	} })
	const yesterday = computed(() => store.dishes.filter(dish => ['wings', 'tomato'].includes(dish.id)))
	const matched = computed(() => {
		const query = term.value.trim().toLowerCase()
		return store.dishes.filter(dish => (!category.value || category.value === dish.category) &&
			(dish.name.toLowerCase().includes(query) || dish.flavor.toLowerCase().includes(query)))
	})
	const counts = computed(() => {
		const total = matched.value.length
		const hidden = matched.value.filter(dish => dish.hidden).length
		return [total,total - hidden,hidden]
	})
	const shown = computed(() => matched.value.filter(dish => !tab.value || dish.hidden === (tab.value === 2)))
	const title = computed(() => {
		if (history.value) return '历史菜单'
		if (scenes.value) return '管理场景'
		return '菜品管理'
	})
	const direct = ref<{ id?: string; part?: string; fromRecipe?: boolean }>()
	onLoad(query => {
		history.value = query?.view === 'history'
		if (history.value) return
		scenes.value = query?.view === 'scenes' && space.demo
		if (query?.new === '1') direct.value = { fromRecipe: query.recipe === '1' }
		else if (query?.edit) direct.value = { id: query.edit, part: query.part }
	})
	watch(() => {
		if (!direct.value || (space.signedIn && space.pair === undefined && !space.failed && !store.sample)) return
		if (store.scope && (store.loading || (!store.categories.length && store.failure))) return
		return direct.value
	}, request => {
		if (!request) return
		direct.value = undefined
		const item = store.dishes.find(d => d.id === request.id)
		if (request.id && !item) {
			uni.showToast({ title: '菜品已移除或不可用', icon: 'none' })
			return
		}
		openedDirectly.value = true
		part.value = request.part || ''
		if (request.fromRecipe && store.recipeSeed) {
			const seed = store.recipeSeed
			store.recipeSeed = undefined
			void edit(undefined, seed)
		} else void edit(item)
	})
	function back() {
		if (modal.value) modal.value = ''
		else historyDetail.value = false
	}
	function viewMenu(id: string) {
		kitchen('menu', 'mealId=' + id)
	}
	function recordMeal(meal: Pick<Dinner, 'id' | 'date'>) {
		const day = meal.date < today() ? '&day=' + meal.date : ''
		kitchen('record', 'orderId=' + meal.id + day)
	}
	function openToday(menu: Menu) {
		modal.value = ''
		store.showToday()
		store.applyMenu(menu)
		kitchen('menu')
	}
	async function reorder(orderId: string) {
		const scope = store.scope
		if (!scope || repeating.value) return
		const request = ++repeatRequest
		repeating.value = orderId
		try {
			const menu = await tonight(scope)
			if (request !== repeatRequest) return
			if (menu.choices.length) {
				existingMenu.value = menu
				modal.value = '今天已有菜单'
				return
			}
			const result = await repeatDinner(scope, menu, orderId)
			if (request === repeatRequest) openToday(result)
		} catch (error) {
			if (request !== repeatRequest) return
			if (error instanceof ApiError && error.code === 'dish_not_found') {
				uni.showToast({ title: '有菜品已隐藏或删除，未添加', icon: 'none' })
			} else if (error instanceof ApiError && ['meal_version_conflict','menu_not_empty'].includes(error.code)) {
				uni.showToast({ title: '今天的菜单已变化，未添加', icon: 'none' })
			} else showError(error)
		} finally { if (request === repeatRequest) repeating.value = '' }
	}
	function repeat() {
		for (const dish of yesterday.value) {
			if (!store.choices.some(item => item.id === dish.id)) {
				store.select({ id: dish.id, portions: 1, person: 'me', note: dish.id === 'wings' ? '少糖' : '不放葱' })
			}
		}
		kitchen('menu')
	}
	function goRecords() { home(2) }
	function scene(label: string) {
		switch (label) {
			case '分类管理': return kitchen('categories')
			case '厨房点菜': return kitchen('choose')
			case '搜索菜品': return kitchen('search')
			case '菜品管理': return kitchen('manage')
			case '空菜单':
				store.choices = []
				store.dishes = []
				scenes.value = false
				return
			case '从空白新增': return edit()
		}
		const item = store.dishes.find(d => d.id === 'wings')
		if (!item) return
		scenario.value = label
		const steps = recipeSteps(item).map((step,i) => ({
			...step, minutes: [3,5,15,2][i] ?? step.minutes,
			text: ['两面划刀，擦干水分。','小火慢煎，两面上色。'][i] ?? step.text
		}))
		if (label === '编辑可乐鸡翅') edit({ ...item, steps })
		else {
			const fresh = { ...item, id: '', name: label === '菜名重复' ? item.name : '蜜汁鸡翅', favorite: false, photos: recipePhotos(item), steps }
			if (label === '保存中断') store.pendingDish = fresh
			edit(fresh)
		}
	}
	function resetFilters() {
		tab.value = 0
		term.value = category.value = ''
	}
	function filter(label: string) {
		category.value = label
		modal.value = ''
	}
	function clearUndo() {
		clearTimeout(timer)
		hidden.value = undefined
	}
	function snapshot(dish: Dish): Dish {
		return {
			...dish, photos: dish.photos?.slice(), ingredients: dish.ingredients.map(row => ({ ...row })),
			steps: dish.steps?.map(row => ({ ...row }))
		}
	}
	async function edit(dish?: Dish, seed?: typeof store.recipeSeed) {
		if (busy.value) return
		const scope = store.scope
		resumed = !!dish && dish === store.pendingDish
		if (dish?.id && scope && !resumed) {
			busy.value = true
			try { dish = await store.full(dish) }
			catch (e) {
				if (scope !== store.scope) return
				openedDirectly.value = false
				part.value = ''
				handleStale(e)
				return
			} finally { if (scope === store.scope) busy.value = false }
			if (scope !== store.scope) return
		}
		clearUndo()
		upload = imageBatch()
		modal.value = saveError.value = ''
		baseline = dish?.id && !resumed ? snapshot(dish) : undefined
		draft.value = dish ? snapshot(dish) : {
			id: '', category: '', name: '', photo: '', minutes: scope ? 30 : 0, difficulty: '简单', flavor: '',
			favorite: false, hidden: false, ingredients: [], steps: [], ...seed
		}
		uni.pageScrollTo({ scrollTop: 0, duration: 0 })
	}
	function closeEditor() {
		saveError.value = ''
		baseline = draft.value = undefined
		if (openedDirectly.value && getCurrentPages().length > 1) uni.navigateBack()
		openedDirectly.value = false
		part.value = ''
		scenes.value = false
		scenario.value = ''
	}
	function describe(dish: Dish, key: Field) {
		if (key === 'hidden') return dish.hidden ? '已隐藏' : '可点'
		if (key === 'minutes') return dish.minutes + ' 分钟'
		if (key === 'ingredients') return dish.ingredients.map(i => i.name + (i.unit === '适量' ? '' : i.amount) + i.unit).join('、') || '暂无食材'
		if (key === 'steps') return dish.steps?.map(s => s.title + (s.minutes ? '（' + s.minutes + ' 分钟）' : '') + (s.text ? '：' + s.text : '')).join('；') || '暂无步骤'
		if (key === 'photos') return (dish.photos?.length || 0) + ' 张'
		return dish[key] || '未设置'
	}
	function versionOption(dish: Dish, key: Field, mine: boolean) {
		let photos: string[] = []
		if (key === 'photos') photos = dish.photos || []
		if (key === 'steps') photos = (dish.steps || []).map(s => s.thumbnail || s.photo).filter(Boolean)
		return { label: mine ? '我的修改' : '最新版本', mine, value: describe(dish,key), photos }
	}
	function same(a: Dish, b: Dish, key: Field) {
		return JSON.stringify(a[key]) === JSON.stringify(b[key])
	}
	const combined = computed(() => {
		if (!conflict.value?.latest || !baseline) return []
		const { mine, latest } = conflict.value
		const original = baseline
		return (Object.keys(fieldLabels) as Field[]).flatMap(key => {
			const local = !same(mine, original, key)
			const remote = !same(latest, original, key)
			if (local === remote) return []
			return [{ key, label: fieldLabels[key], source: local ? '我的修改' : '最新版本', value: describe(local ? mine : latest, key) }]
		})
	})
	function disagreements(mine: Dish, latest: Dish, original?: Dish) {
		const fields: Difference[] = []
		for (const key of Object.keys(fieldLabels) as Field[]) {
			if (same(mine,latest,key) || (original && (same(mine,original,key) || same(latest,original,key)))) continue
			fields.push({ key, label: fieldLabels[key], mine: false,
				options: [versionOption(latest,key,false),versionOption(mine,key,true)] })
		}
		return fields
	}
	async function review(dish: Dish, deleted: boolean) {
		const scope = store.scope
		let latest: Dish | undefined
		if (!deleted) {
			try { latest = await store.full(dish) }
			catch (e) {
				if (scope !== store.scope) return
				if (!(e instanceof ApiError && e.code === 'dish_not_found')) {
					saveError.value = '无法读取最新版本，请重试'
					return
				}
			}
		}
		if (scope !== store.scope) return
		const mine = snapshot(dish)
		conflict.value = { mine, latest, fields: latest ? disagreements(mine, latest, baseline) : [] }
		void store.refresh(false)
		uni.pageScrollTo({ scrollTop: 0, duration: 0 })
	}
	function returnToDraft() {
		if (!conflict.value) return
		draft.value = conflict.value.mine
		conflict.value = undefined
		part.value = ''
	}
	function mergeDraft(mine: Dish, latest: Dish | undefined, fields: Difference[], original?: Dish) {
		const merged = snapshot(latest || mine)
		if (latest) {
			// 只自动合并互不重叠的修改；没有基线的旧草稿逐项核对。
			for (const key of Object.keys(fieldLabels) as Field[]) {
				const choice = fields.find(field => field.key === key)
				if (choice ? !choice.mine : !original || same(mine,original,key)) continue
				Object.assign(merged, { [key]: mine[key] })
				if (key === 'photos') merged.photo = mine.photo
				if (key === 'flavor') merged.tags = mine.tags
			}
		} else {
			merged.id = ''
			merged.version = undefined
			merged.favorite = false
			merged.photos = merged.photos?.filter(path => !path.startsWith('/api/images/'))
			merged.photo = merged.photos?.[0] || ''
			for (const step of merged.steps || []) {
				if (step.photo.startsWith('/api/images/')) step.photo = step.thumbnail = ''
			}
		}
		return merged
	}
	function resolveConflict() {
		if (!conflict.value) return
		const { mine, latest, fields } = conflict.value
		const merged = mergeDraft(mine, latest, fields, baseline)
		baseline = latest
		draft.value = merged
		store.pendingDish = snapshot(merged)
		resumed = true
		conflict.value = undefined
		part.value = saveError.value = ''
		uni.pageScrollTo({ scrollTop: 0, duration: 0 })
	}
	async function save(dish: Dish) {
		if (busy.value) return
		const scope = store.scope
		if (scope) {
			const categoryId = store.categories.find(c => c.name === dish.category)?.id
			if (!categoryId) return uni.showToast({ title: '请重新选择分类', icon: 'none' })
			busy.value = true
			uni.showLoading({ title: '正在保存', mask: true })
			try {
				const saved = await saveDish(scope,dish,categoryId,upload)
				if (scope !== store.scope) return
				store.dishes = [saved,...store.dishes.filter(row => row.id !== saved.id)]
				void refreshCatalog()
			} catch (e) {
				if (scope !== store.scope) return
				store.pendingDish = snapshot(dish)
				resumed = true
				saveError.value = message(e)
				if (e instanceof ApiError && ['dish_version_conflict','dish_not_found'].includes(e.code)) {
					await review(dish,e.code === 'dish_not_found')
				} else if (e instanceof ApiError && ['category_not_found','dish_name_taken'].includes(e.code)) {
					void store.refresh(false)
				}
				return
			} finally {
				if (scope === store.scope) busy.value = false
				uni.hideLoading()
			}
		} else store.updateMenu(() => {
			const original = store.dishes.find(d => d.id === dish.id)
			if (original) Object.assign(original, dish)
			else store.dishes.unshift({ ...dish, id: 'dish' + Date.now() })
			if (dish.hidden) store.choices = store.choices.filter(c => c.id !== dish.id)
		})
		if (resumed || (dish.id && store.pendingDish?.id === dish.id)) store.pendingDish = undefined
		closeEditor()
		resetFilters()
		uni.showToast({ title: '已保存', icon: 'none' })
	}
	function more(dish: Dish) {
		if (busy.value) return
		active.value = { ...dish }
		modal.value = '更多操作'
	}
	function handleStale(e: unknown) {
		if (e instanceof ApiError && ['dish_version_conflict','dish_not_found'].includes(e.code)) {
			modal.value = ''
			clearUndo()
			void refreshCatalog()
			uni.showToast({ title: e.code === 'dish_not_found' ? '菜品已移除' : '菜品已更新，请重新操作', icon: 'none' })
		} else showError(e)
	}
	async function setHidden(dish: Dish, value: boolean) {
		if (busy.value) return
		const scope = store.scope
		let saved: Dish
		if (scope) {
			busy.value = true
			try { saved = await patchDish(scope,dish,{ hidden:value }) }
			catch (e) { if (scope === store.scope) handleStale(e); return }
			finally { if (scope === store.scope) busy.value = false }
			if (scope !== store.scope) return
			const row = store.dishes.find(d => d.id === saved.id)
			if (row && (row.version || 0) <= (saved.version || 0)) Object.assign(row,saved)
			void refreshCatalog()
		} else {
			const row = store.dishes.find(d => d.id === dish.id)
			if (!row) return
			store.updateMenu(() => {
				row.hidden = value
				if (value) store.choices = store.choices.filter(c => c.id !== row.id)
			})
			saved = row
		}
		modal.value = ''
		clearUndo()
		if (value) {
			hidden.value = { ...saved }
			timer = setTimeout(clearUndo,5000)
		} else uni.showToast({ title: '已恢复显示', icon: 'none' })
	}
	async function remove() {
		const dish = active.value
		if (!dish || busy.value) return
		const scope = store.scope
		if (scope) {
			busy.value = true
			try { await deleteDish(scope,dish) }
			catch (e) { if (scope === store.scope) handleStale(e); return }
			finally { if (scope === store.scope) busy.value = false }
			if (scope !== store.scope) return
			void refreshCatalog()
		} else store.updateMenu(() => { store.choices = store.choices.filter(c => c.id !== dish.id) })
		store.dishes = store.dishes.filter(d => d.id !== dish.id)
		if (store.pendingDish?.id === dish.id) store.pendingDish = undefined
		if (hidden.value?.id === dish.id) clearUndo()
		modal.value = ''
		uni.showToast({ title: '已删除', icon: 'none' })
	}

	usePullRefresh(async () => {
		if (store.scope) await (history.value ? loadHistory(true) : refreshCatalog())
	})
</script>

<style scoped>
	.life .inset { padding-top: 13px; }

	.dish { margin: 0 4px 0 12px; height: 99px; box-sizing: border-box; border-bottom: 1px solid var(--line); }
	.dish .media { width: 76px; height: 75px; margin-right: 12px; border-radius: 12px; }
	.dish .muted { margin-top: 5px; font-size: 13px; }
	.inset .padded { padding: 16px; margin-bottom: 14px; gap: 12px; }
	.yesterday { text-align: center; gap: 10px; margin-top: 12px; }
	.yesterday .media { width: 100%; height: 115px; border-radius: 12px; margin-bottom: 8px; }
	.inset > .heading { margin: 12px 0; }
	.history-card { padding: 8px 16px 16px; margin-bottom: 16px; }
	.history-title { width: 100%; min-height: 48px; font-size: 17px; font-weight: 600; flex-wrap: wrap; }
	.history-title .row { gap: 8px; }
	.history-title .muted { gap: 4px; font-size: 13px; }
	.past-dish { gap: 12px; min-height: 60px; }
	.past-dish .between { min-height: 48px; gap: 12px; font-size: 16px; font-weight: 500; }
	.past-dish .media { width: 48px; height: 48px; border-radius: 12px; }
	.history-card .history-more { min-height: 44px; width: 100%; text-align: center; }
	.history-card .readonly { margin-top: 12px; font-size: 13px; }
	.history-actions { margin-top: 12px; }
	.history-actions .pill { height: 46px; font-size: 15px; }
	.existing-note { line-height: 1.6; margin-top: 12px; }
	@media (max-width: 345px) {
		.history-title { font-size: 16px; }
		.history-title .row { gap: 4px; }
	}
	.catalog { --ink: #18181b; --quiet: #71717a; }
	.toolbar { gap: 12px; }
	.toolbar .panel { height: 46px; padding: 0 12px 0 16px; gap: 8px; }
	.toolbar .panel .touch { margin-right: -12px; }
	.toolbar .soft { padding: 0 14px; height: 46px; font-size: 14px; }
	.filters { margin: 12px 0; gap: 16px; font-size: 14px; }
	.filters .tab { position: relative; min-height: 44px; color: var(--quiet); gap: 4px; flex: none; transition: color 160ms ease; }
	.tab text { font-size: 13px; font-variant-numeric: tabular-nums; }
	.filters .active { color: var(--accent); font-weight: 600; }
	.filters .active::before { content: ''; position: absolute; bottom: 1px; width: 22px; height: 3px; border-radius: 3px; background: var(--accent); }
	.filters .filter-btn { margin-left: auto; min-height: 44px; min-width: 44px; gap: 4px; }
	.catalog .notice { margin: 0 0 16px; color: var(--quiet); }
	.dishes { padding: 0 4px 0 12px; }
	.dishes .item + .item { border-top: 1px solid var(--line); }
	.item .summary { min-height: 100px; padding: 12px 0; gap: 12px; }
	.summary .media { width: 72px; height: 72px; border-radius: 16px; }
	.summary .heading { font-size: 16px; }
	.summary .muted { margin-top: 4px; font-size: 13px; }
	.item .link { text-align: center; font-weight: 500; }
	.tags { gap: 6px; margin-top: 6px; }
	.tags text { padding: 2px 8px; font-size: 12px; border-radius: 12px; white-space: nowrap; }
	.tags text:not(.soft) { background: #f5f5f5; color: var(--quiet); }
	.catalog .filter-line { min-height: 52px; gap: 12px; width: 100%; }
	.filter-line image { width: 36px; height: 36px; }
	.selection { padding-bottom: 14px; gap: 16px; }
	.selection .media { width: 55px; height: 52px; border-radius: 10px; }
	.life .red { color: #ef444e; }
	.inset .resume { padding: 16px; gap: 8px; margin-bottom: 12px; }
	.resume .accent { font-size: 14px; }
	.undo { position: fixed; bottom: max(116px,calc(76px + env(safe-area-inset-bottom))); left: 16px; right: 16px; max-width: 414px; margin: auto; z-index: 4; padding: 0 17px; height: 52px; border-radius: 16px; background: #232733; color: white; animation: hako-toast-up 180ms var(--out); }
	.undo button { color: #99ceff; padding: 10px; }
	.inset .footer .pill { height: 46px; }
	.review { overflow-wrap: anywhere; }
	.review .muted { line-height: 1.6; }
	.review .change { padding: 16px; margin-top: 16px; }
	.review .combined { margin-top: 12px; line-height: 1.6; }
	.review .combined + .combined { border-top: 1px solid var(--line); padding-top: 12px; }
	.review .version { width: 100%; border-radius: 16px; padding: 12px; gap: 8px; margin-top: 8px; }
	.version .row { margin-top: 8px; gap: 8px; flex-wrap: wrap; }
	.version .media { width: 60px; height: 60px; border-radius: 12px; }
	@media (max-width: 350px) {
		.filters { gap: 8px; }
		.item .summary { gap: 8px; }
		.summary .media { width: 56px; height: 56px; }
		.toolbar .soft { padding: 0 10px; }
	}
</style>
