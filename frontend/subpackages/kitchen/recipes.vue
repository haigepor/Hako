<template>
	<view class="life cookbook" @click="focused = false" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view v-if="!id" class="recipe-backdrop" aria-hidden="true">
			<image :src="artwork + 'kitchen/menu-v1/recipes/header.webp'" mode="widthFix" />
		</view>
		<view v-if="!reading" class="recipe-nav" :class="{ raised: scrolled }">
			<hako-header :title="id ? '菜谱详情' : '菜谱灵感'" :intercept="!id && !home" @back="reset" />
		</view>
		<view :class="reading ? 'content' : 'inset'">
			<template v-if="!id">
				<view class="row search">
					<hako-icon name="search" color="#71717a" :size="19" />
					<input v-model="term" class="fill" placeholder="搜菜名、食材或粘贴菜谱链接" placeholder-style="color:#71717a"
						maxlength="512" confirm-type="search" @focus="focused = true" @click.stop="focused = true" @confirm="submit()" />
					<button hover-class="none" v-if="term" class="touch center clear" aria-label="清空搜索" @click="reset"><hako-icon name="x" color="#71717a" :size="17" /></button>
					<button class="center submit" hover-class="none" @click="submit()"><text>搜索</text></button>
				</view>
				<view v-if="focused && !term && recent.length" class="history">
					<view class="between heading">
						最近搜索
						<button class="row clear-recent" hover-class="none" @click.stop="clearHistory"><hako-icon name="trash" color="#71717a" :size="16" />清空历史</button>
					</view>
					<view class="chips">
						<button v-for="word in recent" :key="word" class="chip" hover-class="none" @click="repeat(word)"><text class="ellipsis">{{ word }}</text></button>
					</view>
				</view>
				<recipe-banner v-if="featured && picks" class="spotlight" :active="visible && !focused" :items="picks.items" :index="pickIndex"
					:added="recommendedAdded" @open="open" @select="pickIndex = $event" />
				<view v-if="filter && !searching && shortcuts.length" class="shortcuts">
					<button v-for="group in shortcuts" :key="group.id" class="shortcut" :class="{ active: group.id === activeGroup }"
						:aria-checked="group.id === activeGroup" hover-class="none" @click="browse(group)">
						<image :src="group.art" mode="aspectFit" />
						<view class="shortcut-name">{{ group.shortName }}</view>
						<view v-if="group.id === activeGroup" class="center selected"><hako-icon name="check" color="white" :size="12" /></view>
					</button>
					<button class="shortcut directory" hover-class="none" @click="directory">
						<image :src="artwork + 'kitchen/menu-v1/recipes/all.webp'" mode="aspectFit" />
						<view class="shortcut-name">全部分类</view>
					</button>
				</view>
				<view v-if="home && items.length" class="between shelf">
					<view class="section-title">今天吃什么<view class="kitchen-rays" aria-hidden="true" /></view>
					<button v-if="visibleItems.length > 1" class="row link refresh" hover-class="none" :disabled="busy" @click="changeBatch"><hako-icon name="retry" :size="16" color="#71717a" />换一批</button>
				</view>
				<view v-else-if="!home" class="between results-title">
					<view class="row fill results-summary">
						<text class="section-title ellipsis">{{ resultTitle }}</text>
						<button v-for="item in relatedTopics" :key="item.id" class="row topic" hover-class="none" @click="browse(item)">
							<view class="row topic-content" :class="{ illustrated: item.art }">
								<image v-if="item.art" class="topic-art" :src="item.art" mode="aspectFit" />
								<text>{{ item.name }}</text>
								<hako-icon name="next" color="#71717a" :size="13" />
							</view>
						</button>
					</view>
					<button class="center link return-home" hover-class="none" @click="reset">回到精选</button>
				</view>
				<view v-if="!filter" class="chips local">
					<button class="chip" hover-class="none" @click="browse({id:'house',name:'双人家常菜'})">双人家常菜</button>
					<button v-for="group in localGroups" :key="group.id" class="chip" hover-class="none" @click="browse(group)">{{ group.name }}</button>
				</view>
			</template>
			<view v-if="!id && filter && statusText" class="between status">
				<text class="fill">{{ statusText }}</text>
				<button hover-class="none" class="center link" :disabled="busy" @click="load()"><hako-icon name="retry" :size="14" :color="theme.accent" />{{ source === 'cached' ? '刷新' : '重试' }}</button>
			</view>
			<view v-if="!id && filter && (auth.busy || (busy && !items.length))" aria-busy="true" aria-label="正在读取菜谱">
				<template v-if="home">
					<view class="ghost ghost-banner" />
					<view v-if="!shortcuts.length" class="shortcuts">
						<view v-for="i in 4" :key="i" class="ghost ghost-icon" />
					</view>
					<view class="ghost ghost-label" />
				</template>
				<view class="grid">
					<view v-for="i in 4" :key="i"><view class="ghost thumbnail" /><view class="ghost ghost-label" /></view>
				</view>
			</view>
			<hako-skeleton v-else-if="auth.busy || (busy && !items.length)" layout="note" label="正在读取菜谱" />
			<hako-empty v-else-if="!auth.signedIn" title="登录后浏览菜谱" compact :art="artwork + 'kitchen/dine.png'" action="去登录" @action="account('login')" />
			<view v-else-if="!id && !filter && problem" class="between unavailable">
				<view class="fill"><view class="heading">更多分类暂时不可用</view><view class="muted">{{ hint }}</view></view>
				<button class="center link" hover-class="none" @click="load()"><hako-icon name="retry" :size="16" :color="theme.accent" />重试</button>
			</view>
			<view v-else-if="problem && !items.length" class="panel error-panel">
				<hako-empty :title="problem" :hint="hint" :art="artwork + 'kitchen/not-found.png'" compact action="重新加载" @action="load()" />
				<button hover-class="none" v-if="alternative" class="pill" @click="similar">查看备用做法</button>
				<button hover-class="none" v-if="id" class="link" @click="kitchen('recipes')">浏览精选菜谱</button>
				<button hover-class="none" v-else-if="!home && filter" class="link" @click="reset">回到精选</button>
				<button hover-class="none" v-else class="link" @click="kitchen('manage','new=1')">自己写一道菜</button>
			</view>
			<template v-else-if="detail">
				<view class="cover">
					<image v-if="detail.cover && !broken[detail.cover]" class="hero" :src="detail.cover" mode="aspectFill"
						aria-label="放大菜品照片" @click="preview = true" @error="broken[detail.cover] = true" />
					<image v-else class="hero fallback" :src="artwork + 'kitchen/dine.png'" mode="aspectFit" />
					<button hover-class="none" v-if="detail.cover && broken[detail.cover]" class="retry-photo" @click="broken[detail.cover] = false">重试加载封面</button>
					<hako-header :title="scrolled ? detail.name : ''" :glass="!scrolled" pinned :raised="scrolled" />
				</view>
				<recipe-body class="overview" :name="detail.name" :minutes="detail.minutes" :difficulty="difficulty" :items="materials"
					:attributed="!detail.own" :count="detail.own ? people : 0" :base="2" :steps="steps" :visible="visible"
					@change="people = $event" @finish="finish">
					<template #author>
						<view v-if="!detail.own" class="row fill attribution">
							<image v-if="detail.portrait" class="portrait" :src="detail.portrait" mode="aspectFit" />
							<text class="fill ellipsis">{{ detail.live ? '豆果美食 · ' : '' }}{{ detail.author || '原菜谱' }}{{ detail.cached ? ' · 已缓存' : '' }}</text>
						</view>
					</template>
					<template #meta>
						<view v-if="(!detail.own && difficulty) || detail.servings || detail.grade || detail.overview" class="between extra-facts">
							<view class="row attribution">
								<text v-if="!detail.own && difficulty">{{ difficulty }}</text>
								<text v-if="detail.servings">{{ detail.servings }} 份</text>
								<text v-if="detail.grade" class="score">{{ detail.grade }} 分</text>
							</view>
							<button v-if="detail.overview" class="row link source" hover-class="none" @click="overview = true">查看图解<hako-icon name="next" :size="14" :color="theme.accent" /></button>
						</view>
						<button v-if="detail.summary.length > 36" class="row intro" hover-class="none" :aria-expanded="expandedIntro" @click="expandedIntro = !expandedIntro">
							<text class="fill" :class="{ brief: !expandedIntro }">{{ detail.summary }}</text>
							<hako-icon name="down" :class="{ up: expandedIntro }" :size="16" color="#71717a" />
						</button>
						<view v-else-if="detail.summary" class="intro">{{ detail.summary }}</view>
					</template>
					<view v-if="tips.length" class="tip">
						<view class="row tip-heading"><image src="/subpackages/kitchen/static/chef-tip.png" mode="aspectFit" />烹饪小贴士</view>
						<view v-for="(tip,i) in tips" :key="i" class="tip-line">
							<text v-if="tips.length > 1" class="center tip-index">{{ i + 1 }}</text>
							<text class="fill">{{ tip }}</text>
						</view>
					</view>
				</recipe-body>
				<view v-if="overview" class="chart">
					<hako-header title="菜谱图解" intercept @back="overview = false" />
					<scroll-view scroll-y class="chart-scroll"><image :src="detail.overview" mode="widthFix" @error="chartFailed" /></scroll-view>
				</view>
				<hako-gallery v-if="preview" :photos="[detail.cover]" :start="0" @close="preview = false" />
				<view class="footer row" :class="{ added: existing }">
					<button v-if="fromDish" class="pill fill" hover-class="none" @click="backToDish">返回我们的菜谱</button>
					<template v-else-if="existing">
						<button class="row category-link" aria-label="查看已加入菜品" hover-class="none" @click="kitchen('dish','id=' + existing.id)">
							<hako-icon name="check" :color="theme.accent" :size="18" />已加入
						</button>
						<button class="pill fill" hover-class="none" @click="kitchen('choose')">回厨房选菜<hako-icon name="arrow" color="#fff" :size="18" /></button>
					</template>
					<template v-else>
						<button v-if="store.scope" class="row category-link" aria-label="调整菜名、分类和用量" hover-class="none" :disabled="saving" @click="review = true">
							<hako-icon name="folder" :size="18" color="#52525b" /><text class="ellipsis">{{ category?.name || '选择分类' }}</text><hako-icon name="down" :size="15" />
						</button>
						<button class="pill fill" hover-class="none" :disabled="saving || (store.loading && !store.categories.length)" @click="create">
							<hako-icon v-if="!saving" name="add" color="#fff" :size="19" />{{ saving ? '正在加入…' : '加入我们的菜谱' }}
						</button>
					</template>
				</view>
			</template>
			<template v-else-if="filter">
				<view v-if="visibleItems.length" class="flow-grid">
					<view v-for="(column,columnIndex) in columns" :key="columnIndex" class="flow-column">
						<button v-for="(item, row) in column" :key="item.id" class="flow-card" hover-class="none" @click="open(item.id)">
							<view class="flow-cover" :style="{ paddingTop: item.ratio + '%' }">
								<template v-if="row < imageRows">
									<image v-if="item.cover && !broken[item.cover]" class="dish-photo" :lazy-load="row > 0" :src="item.cover"
										mode="aspectFill" @error="broken[item.cover] = true" />
									<image v-else class="dish-photo fallback" :src="artwork + 'kitchen/dine.png'" mode="aspectFit" />
								</template>
								<view v-if="item.cover && broken[item.cover]" class="retry-photo" @click.stop="broken[item.cover] = false">重试图片</view>
								<view v-if="item.added" class="row saved-mark">
									<hako-icon name="check" :size="14" :color="theme.accent" />已加入
								</view>
							</view>
							<view class="flow-title">{{ item.headline }}</view>
							<view class="flow-meta">
								<view v-if="item.minutes" class="row cook-time"><hako-icon name="time" color="#71717a" :size="14" />{{ item.minutes }} 分钟</view>
								<text v-if="item.own">2 人份</text>
								<template v-else>
									<image v-if="!item.minutes && item.portrait && row < imageRows" lazy-load class="flow-face" :src="item.portrait" mode="aspectFit" />
									<text v-if="item.byline" class="ellipsis fill">{{ item.byline }}</text>
									<text v-if="item.stepCount && !item.minutes">{{ item.stepCount }} 步</text>
								</template>
							</view>
						</button>
					</view>
				</view>
				<hako-empty v-else-if="!matches.length && !featured" compact title="没找到相关菜谱" :art="artwork + 'kitchen/not-found.png'"
					hint="换个菜名、食材或粘贴完整菜谱链接。" action="回到精选" @action="reset" />
				<button hover-class="none" v-if="next" class="link more" :disabled="busy" @click="load(next)">{{ busy ? '加载中…' : problem ? '加载失败，点此重试' : '查看更多' }}</button>
			</template>
			<template v-else>
				<view v-for="(group,i) in groups" :key="i" class="related">
					<view class="heading">{{ group.name }}</view>
					<view class="category-grid">
						<button v-for="item in group.items" :key="item.id" class="category-cell center" hover-class="none" @click="browse(item)">
							<view v-if="group.name === '按食材'" class="center food-badge" :style="{background:item.background}">
								<image lazy-load :src="item.image" mode="aspectFit" />
							</view>
							<text>{{ item.name }}</text>
						</button>
					</view>
				</view>
			</template>
		</view>
		<hako-sheet v-if="review && detail && seed && !existing" title="加入我们的菜谱" @close="review=false">
			<view class="row import-summary">
				<image v-if="detail.cover && !broken[detail.cover]" :src="detail.cover" mode="aspectFill" />
				<view class="fill">
					<input v-model="name" class="field" placeholder="菜品名称（最多 25 字）" maxlength="25" />
					<view class="muted">{{ seed.ingredients.length }} 项食材 · {{ detail.steps.length }} 个步骤</view>
				</view>
			</view>
			<view v-if="duplicate" class="between error">已有同名菜品，请换个名字<button hover-class="none" class="link" @click="kitchen('dish','id=' + duplicate.id)">查看已有</button></view>
			<view class="heading">放入分类</view>
			<view class="chips import-categories">
				<button v-for="c in store.categories" :key="c.id" class="chip" :class="{ chosen: category?.id === c.id }" hover-class="none" @click="picked = c.id">
					<hako-icon v-if="category?.id === c.id" name="check" :color="theme.accent" :size="15" />{{ c.name }}
				</button>
				<button v-if="!store.categories.length" class="link" hover-class="none" @click="kitchen('categories')">管理分类</button>
			</view>
			<view v-if="seed.pending.length" class="review-amounts">
				<view class="between"><text class="heading">补充用量</text><text class="muted">留空仅保留原文</text></view>
				<scroll-view scroll-y class="corrections">
					<view v-for="row in seed.pending" :key="row.index" class="row correction">
						<view class="fill">{{ row.name }}<view class="muted">原文：{{ row.original }}</view></view>
						<input class="field" :class="{ invalid: row.invalid }" v-model="corrections[row.index]" maxlength="20"
							placeholder="数量和单位" :cursor-spacing="92" />
					</view>
				</scroll-view>
				<view v-if="seed.invalid" class="error">请填写明确用量，如 8个、半勺或适量。</view>
			</view>
			<view v-if="seed.skipped.length" class="message">超出菜品限制，请在编辑时补充：{{ seed.skipped.join('、') }}</view>
			<button hover-class="none" class="pill confirm-import" :disabled="!name.trim() || !!duplicate || seed.invalid || !category || saving" @click="create">{{ saving ? '正在加入…' : '加入菜谱' }}</button>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import { computed, ref, shallowRef, watch } from 'vue'
	import { onLoad, onUnload, onShow, onHide, onReachBottom, onPageScroll } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoGallery from '@/components/hako-gallery/hako-gallery.vue'
	import RecipeBanner from './recipe-banner.vue'
	import RecipeBody from './recipe-body.vue'
	import { foodSymbol } from './food-symbols'
	import { illustratedSteps, recipeMaterials } from './recipe-presentation'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useAuthStore } from '@/stores/auth'
	import { useDinner } from '@/stores/dinner'
	import { account, kitchen } from '@/utils/navigation'
	import { ApiError } from '@/api/request'
	import { imageBatch } from '@/api/images'
	import { saveDish } from '@/api/kitchen'
	import { showError } from '@/api/validation'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import { ingredientsForDish, suggestedCategory } from './recipe-import'
	import { categories, recipes, recipe, recipeId, type Recipe, type Filter } from './recipes-api'

	const { theme } = useTheme()
	const scrolled = ref(false)
	const { windowHeight, windowWidth } = uni.getWindowInfo()
	// 按最矮卡片估计可见行，提前一行挂载。保留占位和标题，回滚无需重新解码。
	const minRow = (Math.min(windowWidth, 480) - 40) * 0.35 + 56
	const reached = ref(0)
	const imageRows = computed(() => {
		// 精选轮播、分类和标题占据首屏上部；搜索结果从靠近顶部开始。
		const top = featured.value ? 316 : 0
		return Math.max(2, Math.ceil((windowHeight + reached.value - top) / minRow))
	})
	onPageScroll(({ scrollTop }) => {
		scrolled.value = scrollTop > (id.value ? 72 : 4)
		if (scrollTop > reached.value) reached.value = Math.ceil(scrollTop / minRow) * minRow
	})
	const auth = useAuthStore()
	const store = useDinner()
	const term = ref('')
	const label = ref('')
	const id = ref('')
	const filter = ref<Filter | undefined>({ category:'featured' })
	const activeGroup = computed(() => filter.value && 'category' in filter.value ? filter.value.category : '')
	const home = computed(() => activeGroup.value === 'featured')
	const searching = computed(() => filter.value && 'q' in filter.value)
	const catalog = ref<Awaited<ReturnType<typeof categories>>>([])
	const groups = computed(() => catalog.value.flatMap(section => section.groups).map(group => ({
		...group, items: group.items.map(item => ({ ...item, ...foodSymbol(item.name) }))
	})))
	const source = ref('')
	const backupOnly = ref(false)
	const alternative = ref('')
	const resultTitle = computed(() => {
		if (!filter.value) return '全部分类'
		if (searching.value) return backupOnly.value ? '备用菜谱' : '搜索结果'
		return label.value
	})
	const overview = ref(false)
	const expandedIntro = ref(false)
	const statusText = computed(() => {
		if (source.value === 'cached') return '已显示缓存菜谱'
		if (source.value !== 'backup') return ''
		if (backupOnly.value) return ''
		if (!items.value.length) return '在线结果暂不可用，备用菜谱中也没找到'
		return items.value.some(item => item.live) ? '在线结果暂不可用，已保留现有菜谱' : '在线结果暂不可用，已显示备用菜谱'
	})
	type Results = Awaited<ReturnType<typeof recipes>>
	const items = shallowRef<Results['items']>([])
	const picks = ref<Results['recommended']>()
	const pickIndex = ref(0)
	const featured = computed(() => home.value ? picks.value?.items[pickIndex.value] : undefined)
	// 整组推荐不进入瀑布流，轮播切换不触发下方列表重排。
	const visibleItems = computed(() => {
		const recommended = picks.value?.items ?? []
		const ids = new Set(recommended.map(item => item.id))
		const keys = new Set(recommended.map(item => item.key))
		return items.value.filter(row => !ids.has(row.id) && !keys.has(row.key))
	})
	function changeBatch() {
		const rows = visibleItems.value
		const count = Math.min(6, Math.floor(rows.length / 2))
		const move = new Set(rows.slice(0, count).map(row => row.id))
		items.value = [...items.value.filter(row => !move.has(row.id)), ...rows.slice(0, count)]
	}
	type FlowCard = Results['items'][number] & { ratio: number; added: boolean }
	const columns = computed(() => {
		const result: FlowCard[][] = [[], []]
		const heights = [0, 0]
		const frames = [98, 70, 82, 94, 78, 101]
		visibleItems.value.forEach((item, i) => {
			const lane = heights[0] <= heights[1] ? 0 : 1
			const ratio = frames[i % frames.length]
			result[lane].push({ ...item, ratio, added: addedIds.value.has(item.id) })
			heights[lane] += ratio + (item.headline.length > 9 ? 62 : 49)
		})
		return result
	})
	const matches = ref<Results['categories']>([])
	const localGroups = ref<Results['categories']>([])
	const next = ref<number | null>(null)
	const nextMode = ref<Results['nextMode']>()
	function topicArt(id: string) {
		return ['quick','slow','egg'].includes(id) ? artwork + 'kitchen/menu-v1/recipes/' + id + '.webp' : ''
	}
	const relatedTopics = computed(() => searching.value ? matches.value.map(item => ({
		...item, name: item.id === 'quick' ? '快手菜' : item.name, art: topicArt(item.id)
	})) : [])
	const shortcuts = computed(() => localGroups.value
		.filter(group => topicArt(group.id))
		.map(group => ({
			...group, shortName: group.id === 'quick' ? '快手菜' : group.name, art: topicArt(group.id)
		})))
	const focused = ref(false)
	const recent = ref<string[]>([])
	const historyKey = computed(() => auth.user && !id.value ? 'hako:recipe-search:' + auth.user.userId : '')
	function readHistory() {
		const saved = historyKey.value && uni.getStorageSync(historyKey.value)
		recent.value = Array.isArray(saved) ? saved.filter(word => typeof word === 'string').slice(0,8) : []
	}
	function remember(word: string) {
		if (!historyKey.value) return
		recent.value = [word, ...recent.value.filter(value => value !== word)].slice(0,8)
		try { uni.setStorageSync(historyKey.value, recent.value) }
		catch { uni.showToast({ title: '搜索历史未能保存', icon: 'none' }) }
	}
	function repeat(word: string) {
		term.value = word
		submit()
	}
	async function clearHistory() {
		const key = historyKey.value
		const answer = await uni.showModal({ title:'清空搜索历史？', content:'只清空当前账号在这台设备上的菜谱搜索记录。', confirmText:'清空', confirmColor:'#df3349' })
		if (!answer.confirm || !key || key !== historyKey.value) return
		uni.removeStorageSync(key)
		recent.value = []
	}

	const detail = ref<Recipe>()
	const fromDish = ref(false)
	useSpaceSync('catalog', () => !fromDish.value)
	const addedIds = computed(() => new Set(store.dishes.map(dish => dish.sourceRecipeId)))
	const recommendedAdded = computed(() => picks.value?.items.filter(item => addedIds.value.has(item.id)).map(item => item.id) ?? [])
	const difficulty = computed(() => {
		const item = detail.value
		if (!item || (!item.own && !item.difficulty)) return ''
		return item.difficulty > 3 ? '进阶' : item.difficulty > 2 ? '适中' : '简单'
	})
	const existing = computed(() => store.scope && store.dishes.find(dish => dish.sourceRecipeId === id.value))
	const broken = ref<Record<string,boolean>>({})
	const busy = ref(false)
	const problem = ref('')
	const hint = ref('')
	const review = ref(false)
	const saving = ref(false)
	const picked = ref<string>()
	const category = computed(() => {
		const key = picked.value || (detail.value && suggestedCategory(detail.value, store.categories))
		return key ? store.categories.find(c => c.id === key) : undefined
	})
	const name = ref('')
	const corrections = ref<Record<number,string>>({})
	watch(() => store.scope, () => {
		review.value = false
		picked.value = undefined
		corrections.value = {}
	})
	const seed = computed(() => detail.value && ingredientsForDish(detail.value.materials, corrections.value))
	const duplicate = computed(() => store.scope && store.dishes.find(dish => dish.name === name.value.trim()))
	function backToDish() {
		uni.navigateBack()
	}
	const visible = ref(false)
	const reading = computed(() => !!detail.value && auth.signedIn && !auth.busy && !busy.value && !problem.value)
	const people = ref(2)
	const preview = ref(false)
	const materials = computed(() => detail.value ? recipeMaterials(detail.value, people.value) : [])
	const tips = computed(() => (detail.value?.tip || '')
		.replace(/([。；])\s*(?=\d{1,2}(?:[、．)）]|\.(?!\d))|[一二三四五六七八九十]+、)/g, '$1\n')
		.split(/\r?\n+/)
		.map(line => line.trim().replace(/^(?:[一二三四五六七八九十]+[、．]|[（(]\d{1,2}[）)]|\d{1,2}[、．)）]|\d{1,2}\.(?!\d))\s*/, ''))
		.filter(Boolean))
	const steps = computed(() => detail.value ? illustratedSteps(detail.value) : [])
	function finish() {
		uni.showToast({ title: '跟做完成，开饭啦！', icon: 'none' })
	}
	onShow(() => {
		visible.value = true
		if (!id.value) readHistory()
	})
	onHide(() => { visible.value = focused.value = false })
	let revision = 0

	onLoad(q => {
		if (q?.id && recipeId.test(q.id)) {
			id.value = q.id
			fromDish.value = q.fromDish === '1'
			if (q.name) {
				try { alternative.value = decodeURIComponent(q.name) } catch { alternative.value = q.name }
			}
		}
		else if (q?.q) {
			backupOnly.value = q.backup === '1'
			term.value = q.q
			try { term.value = decodeURIComponent(q.q) } catch { /* 关键词本身可包含百分号 */ }
			return submit(true)
		}
		void load()
	})
	onReachBottom(() => {
		if (next.value && !busy.value && !problem.value && filter.value && !id.value) void load(next.value)
	})
	onUnload(() => { revision++ })
	watch(() => auth.user?.userId, (userId, previous) => {
		revision++
		review.value = preview.value = busy.value = false
		detail.value = undefined
		people.value = 2
		if (previous) {
			term.value = label.value = ''
			filter.value = { category: 'featured' }
			focused.value = false
			items.value = []
			localGroups.value = []
			picks.value = undefined
		}
		readHistory()
		if (userId) void load()
	})
	function open(value: string) {
		const row = [...items.value, ...(picks.value?.items ?? [])].find(entry => entry.id === value)
		const label = row?.live ? '&name=' + encodeURIComponent(row.headline.slice(0,60)) : ''
		kitchen('recipes','id=' + value + label)
	}
	function browse(item: { id: string; name: string }) {
		backupOnly.value = false
		if (activeGroup.value === item.id) return reset()
		filter.value = { category: item.id }
		label.value = item.name
		term.value = ''
		void load()
	}
	function reset() {
		backupOnly.value = false
		term.value = ''
		focused.value = false
		if (home.value && items.value.length) return
		filter.value = { category:'featured' }
		void load()
	}
	function directory() {
		term.value = ''
		filter.value = undefined
		void load()
	}
	function submit(initial = false) {
		focused.value = false
		if (!initial) backupOnly.value = false
		const q = term.value.trim()
		if (!q) return reset()
		const match = /^(?:https?:\/\/(?:(?:www|m)\.)?xiachufang\.com\/recipe\/)(\d{1,16})\/?(?:[?#].*)?$/i.exec(q)
		const douguo = /^https?:\/\/(?:www|m)\.douguo\.com\/cookbook\/(\d{1,16})\.html(?:[?#].*)?$/i.exec(q)
		if (match || douguo) {
			const target = douguo ? 'dg-' + douguo[1] : match![1]
			if (!initial) return open(target)
			id.value = target
		} else {
			if (q.length > 60 || /[\\/]|^\.{1,2}$/.test(q)) {
				uni.showToast({ title:'请输入菜名或支持的菜谱链接',icon:'none' })
				if (initial) void load()
				return
			}
			filter.value = { q }
		}
		void load()
	}
	async function load(page = 1, refreshing = false) {
		const request = ++revision
		if (!auth.signedIn) return
		problem.value = hint.value = ''
		if (page === 1 && !refreshing) {
			source.value = ''
			broken.value = {}
			reached.value = 0
			items.value = []
			picks.value = undefined
			pickIndex.value = 0
			matches.value = []
			next.value = null
			nextMode.value = undefined
			uni.pageScrollTo({ scrollTop:0, duration:0 })
		}
		busy.value = true
		try {
			if (id.value) {
				const result = await recipe(id.value)
				if (revision !== request) return
				detail.value = result
				corrections.value = {}
				name.value = result.name.length <= 25 ? result.name : Array.from(result.headline).slice(0,25).join('')
			} else if (filter.value) {
				const result = await recipes(filter.value,page,backupOnly.value ? 'backup' : nextMode.value)
				if (revision !== request) return
				if (page > 1 && result.source === 'backup' && items.value.some(item => item.live)) {
					problem.value = '在线菜谱暂时无法加载'
					return
				}
				source.value = result.source
				if (home.value) {
					localGroups.value = result.categories
					if (page === 1) picks.value = result.recommended
				}
				else if (page === 1) {
					matches.value = result.categories
					if ('q' in filter.value && !backupOnly.value) remember(filter.value.q)
				}
				if (refreshing) items.value = []
				const seen = new Set(items.value.map(item => item.key))
				const ids = new Set(items.value.map(item => item.id))
				const incoming: Results['items'] = []
				for (const item of result.items) {
					if (seen.has(item.key) || ids.has(item.id)) continue
					seen.add(item.key)
					ids.add(item.id)
					incoming.push(item)
				}
				items.value = items.value.concat(incoming)
				next.value = result.next
				nextMode.value = result.nextMode
			} else if (!catalog.value.length) {
				const data = await categories()
				if (revision === request) catalog.value = data
			}
		} catch (e) {
			if (revision !== request) return
			const code = e instanceof ApiError ? e.code : ''
			problem.value = code === 'recipe_not_found' ? '这份菜谱已找不到' : code === 'recipes_rate_limited' ? '稍等一下再试' : '暂时读不到菜谱'
			hint.value = code === 'recipes_restricted' ? '来源网站要求访问验证，请稍后再试。' :
				code === 'NETWORK_ERROR' ? '请检查网络后重试。' : '你仍可以使用双人厨房里的菜谱。'
		} finally {
			if (revision === request) busy.value = false
		}
	}
	function similar() {
		kitchen('recipes','backup=1&q=' + encodeURIComponent(alternative.value))
	}
	function chartFailed() {
		overview.value = false
		uni.showToast({ title: '图解暂时无法加载', icon: 'none' })
	}
	const importSteps = computed(() => {
		const item = detail.value
		if (!item || (!item.own && !item.backup)) return []
		const rows = item.steps.flatMap(({title,desc,minutes,seconds}) => {
			const timer = minutes || (seconds % 60 === 0 && seconds <= 86400 ? seconds / 60 : 0)
			const label = Array.from(title.replace(/：/g, ':')).slice(0, 60).join('')
			const chars = Array.from(desc.replace(/[\r\n\t]+/g, ' ').trim())
			const size = Math.max(1, 99 - label.length - (timer ? String(timer).length + 5 : 0))
			if (!chars.length) {
				return label ? [{ title: label, text: '', minutes: timer, photo: '' }] : []
			}
			const chunks = []
			for (let offset = 0; offset < chars.length; offset += size) {
				chunks.push({ title: label, text: chars.slice(offset, offset + size).join(''), minutes: offset ? 0 : timer, photo: '' })
			}
			return chunks
		})
		return rows.length <= 30 ? rows : []
	})
	async function create() {
		const item = detail.value
		const scope = store.scope
		if (!item || !seed.value || saving.value || existing.value) return
		if (!scope) return account('space')
		const target = category.value
		if (!target?.id || duplicate.value || !name.value.trim() || seed.value.invalid) {
			review.value = true
			return
		}
		saving.value = true
		try {
			const saved = await saveDish(scope, {
				id: '', name: name.value.trim(), category: target.name, sourceRecipeId: item.id,
				photo: '', flavor: '', favorite: false, hidden: false,
				ingredients: seed.value.ingredients, steps: importSteps.value,
				minutes: item.minutes > 0 && item.minutes <= 1440 ? item.minutes : 30,
				difficulty: item.difficulty > 3 ? '困难' : item.difficulty > 2 ? '适中' : '简单'
			}, target.id, imageBatch())
			if (scope !== store.scope) return
			store.dishes = [saved, ...store.dishes.filter(row => row.id !== saved.id)]
			review.value = false
			if (visible.value) uni.showToast({ title: '已加入' + target.name, icon: 'success' })
		} catch (error) {
			if (scope !== store.scope) return
			if (error instanceof ApiError && ['dish_name_taken', 'category_not_found'].includes(error.code)) {
				await store.refresh(false)
				if (scope !== store.scope || existing.value) return
				review.value = true
			}
			showError(error)
		} finally {
			saving.value = false
		}
	}

	usePullRefresh(async () => {
		if (!busy.value && !review.value && !saving.value) await load(1, true)
	})
</script>

<style scoped>
	@import '../../styles/waterfall.css';
	@import './recipe-rays.css';
	.cookbook { --ink: #18181b; --quiet: #71717a; position: relative; overflow-wrap: anywhere; background: white; }
	.recipe-backdrop { position: absolute; inset: 0 0 auto; pointer-events: none; }
	.recipe-backdrop image { width: 100%; height: min(33.333vw,160px); }
	.recipe-backdrop::after { content: ''; position: absolute; inset: 0; background: linear-gradient(#fff9 0%,transparent 27%,transparent 72%,white); }
	.recipe-nav { position: sticky; top: 0; z-index: 5; }
	.recipe-nav.raised { background: #fff; box-shadow: 0 3px 10px #49250008; }
	.cookbook .inset { position: relative; padding: 8px 12px calc(24px + var(--safe)); }
	.search { gap: 7px; padding-left: 14px; height: 44px; border-radius: 25px; background: white; box-shadow: inset 0 0 0 1px #24110014,0 2px 7px #7c350406; }
	.cookbook .search input { height: 44px; font-size: 14px; background: transparent; }
	.search .clear { margin: 0 -10px 0 -6px; }
	.search .submit { height: 44px; }
	.submit text { padding: 0 15px; border-left: 1px solid #e4e4e7; color: var(--accent); font-size: 14px; font-weight: 600; line-height: 18px; }
	.history { margin: 10px 2px 18px; }
	.history .clear-recent { min-height: 44px; color: var(--quiet); font-size: 13px; gap: 4px; }
	.cookbook .chip { min-height: 44px; height: auto; max-width: 100%; box-sizing: border-box; background: #f4f4f5; }
	.shortcuts { margin: 12px -4px 0; display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 2px; }
	.shortcuts .shortcut { position: relative; padding: 3px 0 6px; text-align: center; border-radius: 18px; font-size: 14px; font-weight: 500; }
	.shortcut image { width: 100%; height: clamp(48px,13.5vw,64px); margin: auto; }
	.shortcut-name { margin-top: 1px; line-height: 21px; }
	.shortcut .selected { position: absolute; right: 4px; top: 4px; width: 17px; height: 17px; border: 2px solid #fff; background: var(--accent); border-radius: 50%; }
	.shortcuts .active { color: var(--accent); background: var(--tint); font-weight: 600; }
	.section-title { margin: 15px 2px 0; font-weight: 700; font-size: 21px; line-height: 30px; }
	.results-title { align-items: flex-start; margin: 9px 2px 0; gap: 8px; }
	.results-summary { flex-wrap: wrap; column-gap: 10px; }
	.results-title .section-title { margin: 0; font-size: 19px; line-height: 44px; }
	.results-title .return-home { flex-shrink: 0; font-size: 13px; font-weight: 500; }
	.results-title .topic { min-height: 44px; font-size: 13px; font-weight: 500; }
	.topic-content { height: 31px; padding: 0 7px 0 12px; gap: 3px; border-radius: 18px; background: #f4f4f5; color: #3f3f46; }
	.topic-content.illustrated { padding-left: 5px; background: #fff5e4; color: #734516; }
	.topic-art { width: 26px; height: 24px; }
	.shelf { margin: 7px 2px 0; }
	.shortcuts .shortcut:active,.flow-grid .flow-card:active { opacity: .82; transform: scale(.985); }
	.shelf .section-title { margin: 0; font-size: 20px; }
	.shelf .link { color: var(--quiet); font-size: 14px; gap: 4px; }
	.category-grid { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 9px; margin-top: 12px; }
	.category-grid .category-cell { flex-direction: column; border-radius: 16px; min-height: 46px; padding: 8px 0; gap: 5px; background: #f6f7f8; font-size: 14px; font-weight: 500; }
	.food-badge { width: 38px; height: 38px; border-radius: 14px; }
	.food-badge image { width: 25px; height: 25px; }
	.status { gap: 8px; margin: 0 2px; font-size: 13px; color: var(--quiet); }
	.status .link { font-size: 13px; min-width: 48px; gap: 4px; }
	.cookbook .intro { width: 100%; margin-top: 8px; line-height: 22px; font-size: 14px; color: #52525b; text-align: left; gap: 8px; }
	.intro .brief { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.intro .up { transform: rotate(180deg); }
	.chart { position: fixed; inset: 0; background: white; z-index: 32; display: flex; flex-direction: column; }
	.chart-scroll { height: 0; flex: 1; }
	.chart-scroll image { width: 100%; }
	.related { margin: 12px 0 20px; }
	.local { margin-top: 8px; }
	.unavailable { margin-top: 22px; gap: 12px; background: #f7f7f8; padding: 14px 16px; border-radius: 18px; }
	.unavailable .heading { font-size: 15px; margin-bottom: 5px; }
	.unavailable .link { min-width: 54px; gap: 4px; }
	.pad { padding: 16px; }
	.cookbook .error-panel { margin-top: 16px; padding-bottom: 12px; box-shadow: none; }
	.error-panel .link,.more { display: flex; align-items: center; justify-content: center; text-align: center; width: 100%; }
	.grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 16px 11px; margin: 10px 1px 0; }
	.flow-grid { margin-top: 8px; }
	.flow-card .flow-title { font-size: 16px; line-height: 22px; font-weight: 600; margin: 8px 9px 4px; }
	.flow-card .flow-meta { column-gap: 8px; color: #626269; font-size: 13px; }
	.cook-time { flex: none; gap: 4px; }
	.saved-mark { position: absolute; top: 8px; right: 8px; padding: 3px 8px; gap: 2px; background: #fffffff5; border-radius: 20px; color: var(--accent); font-size: 12px; font-weight: 600; }
	.portrait { flex-shrink: 0; width: 24px; height: 24px; border-radius: 50%; background: #f5f5f6; }
	.thumbnail { position: relative; width: 100%; height: min(28vw,135px); overflow: hidden; border-radius: 17px; background: #f4f4f5; }
	.dish-photo { position: absolute; inset: 0; width: 100%; height: 100%; }
	.flow-cover .fallback { background: #fff5e8; padding: 14px; box-sizing: border-box; }
	.ghost { border-radius: 16px; background: #eceef1; animation: pulse 1.1s ease-in-out infinite alternate; }
	.ghost-banner { height: clamp(124px,32vw,150px); margin-top: 14px; border-radius: 18px; }
	.ghost-icon { height: 54px; margin: 8px; }
	.ghost-label { width: 58%; height: 16px; margin: 12px 0; }
	@keyframes pulse { to { opacity: .4; } }
	@media (max-width: 360px) {
		.cookbook .inset { padding-left: 12px; padding-right: 12px; }
		.search { padding-left: 10px; gap: 5px; }
		.submit text { padding: 0 12px; }
		.cookbook .search input,.shortcuts .shortcut { font-size: 13px; }
		.flow-card .flow-title { font-size: 15px; }
		.flow-card .flow-meta { font-size: 12px; gap: 4px; }
		.cookbook .footer .pill.fill { font-size: 14px; }
		.cookbook .footer .category-link { margin-right: 8px; padding: 0 9px; gap: 3px; }
	}
	.attribution { font-size: 13px; color: var(--quiet); }
	.content { padding-bottom: calc(88px + var(--safe)); }
	.cover { position: relative; height: clamp(212px,min(69vw,34vh),340px); background: #fff3e4; }
	.hero { position: absolute; inset: 0; width: 100%; height: 100%; }
	.cover .fallback { padding: 58px 16px 28px; box-sizing: border-box; }
	.attribution { min-width: 0; gap: 7px; }
	.extra-facts { margin-top: 8px; min-height: 24px; }
	.score { color: #99520b; font-weight: 600; }
	.cookbook .source { gap: 3px; font-size: 13px; margin: -8px 0; }
	.cookbook .tip { background: #fff6e9; border-radius: 20px; margin: 20px 0; padding: 12px 17px 18px; color: #513521; }
	.tip-heading { gap: 8px; font-size: 17px; font-weight: 700; }
	.tip-heading image { width: 38px; height: 38px; }
	.tip-line { display: flex; gap: 10px; margin-top: 10px; font-size: 15px; line-height: 24px; }
	.tip-index { flex: none; width: 20px; height: 20px; border-radius: 50%; margin-top: 2px; background: #ffe5c1; color: #91470c; font-size: 12px; font-weight: 700; }
	.cookbook .footer { padding: 9px 16px var(--safe); border-top: 1px solid var(--line); }
	.cookbook .footer .pill { font-size: 16px; height: 46px; }
	.footer .category-link { justify-content: center; gap: 6px; height: 44px; max-width: 38%; font-size: 14px; font-weight: 500; margin-right: 14px; border-radius: 24px; padding: 0 16px; background: #f5f5f6; color: #3f3f46; }
	.footer.added .category-link { background: var(--tint); color: var(--accent); }
	.footer.added button { animation: joined .22s ease-out; }
	@keyframes joined { from { opacity: .6; transform: translateY(3px); } to { opacity: 1; transform: translateY(0); } }
	.category-link .ellipsis { min-width: 0; }
	.import-summary { gap: 12px; margin: 6px 0 18px; }
	.import-summary image { width: 72px; height: 72px; border-radius: 15px; }
	.import-summary .field { padding: 0 12px; height: 44px; font-weight: 600; font-size: 16px; }
	.import-summary .muted { margin-top: 6px; font-size: 13px; }
	.import-categories { margin-top: 12px; }
	.import-categories .chip { gap: 4px; min-height: 44px; }
	.cookbook .confirm-import { margin-top: 20px; }
	.message { max-height: 18vh; overflow-y: auto; }
	.retry-photo { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); border-radius: 22px; padding: 0 14px; line-height: 44px; background: #18181bd9; color: white; font-size: 13px; white-space: nowrap; }
	.review-amounts { margin-top: 20px; }
	.corrections { max-height: 30vh; }
	.correction { gap: 12px; padding: 9px 0; font-size: 15px; }
	.correction + .correction { border-top: 1px solid var(--line); }
	.correction .field { width: 104px; text-align: center; }
	.correction .invalid { box-shadow: inset 0 0 0 1px #cc294e; }
	.cookbook .error { color: #be123c; font-size: 13px; margin-top: 8px; }
</style>
