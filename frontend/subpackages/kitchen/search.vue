<template>
	<view class="life" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<hako-header title="搜索菜品" :intercept="clearing" @back="clearing = false" />
		<view class="inset">
			<view class="row query">
				<view class="row fill panel">
					<hako-icon name="search" color="#898f9a" />
					<input v-model="term" class="fill" placeholder="搜菜名、食材或口味" confirm-type="search" @input="submitted = false" @confirm="submit(term)" />
					<button hover-class="none" v-if="term" class="touch center" aria-label="清空搜索" @click="term = ''"><hako-icon name="x" /></button>
				</view>
				<button hover-class="none" class="accent" @click="submit(term)">搜索</button>
			</view>
			<button class="row discover" hover-class="none" @click="discover">
				<image :src="artwork + 'kitchen/steps.png'" mode="aspectFit" />
				<view class="fill">
					<view class="title ellipsis">{{ term.trim() ? '去菜谱库查找' : '菜谱灵感' }}</view>
					<view class="caption">浏览分类，或粘贴菜谱链接</view>
				</view>
				<hako-icon name="next" :size="17" color="#86532e" />
			</button>
			<hako-skeleton v-if="store.loading && !store.dishes.length" layout="dish" label="正在加载菜品" />
			<hako-empty class="empty-state" v-else-if="store.failure" failed title="菜品加载失败" action="重新加载" @action="store.refresh()" />
			<hako-empty class="empty-state" v-else-if="!store.available.length" :art="artwork + 'kitchen/empty.png'"
				:title="store.dishes.length ? '菜品都已隐藏' : '还没有可搜索的菜品'"
				:action="store.dishes.length ? '管理菜品' : '新增菜品'" @action="kitchen('manage', store.dishes.length ? '' : 'new=1')" />
			<template v-else-if="!term.trim()">
				<template v-if="store.recent.length">
					<view class="between heading">最近搜索<button hover-class="none" class="touch center" aria-label="清空历史" @click="clearing = true"><hako-icon name="trash" color="#71717a" :size="17" /></button></view>
					<view class="chips"><button hover-class="none" v-for="word in store.recent" :key="word" class="chip" @click="submit(word)">{{ word }}</button></view>
				</template>
				<view class="heading">按食材找菜</view>
				<view class="row panel food">
					<button hover-class="none" v-for="(word, i) in ingredients" :key="word" class="fill" @click="submit(word)">
						<image :src="categoryImage(icons[i])" mode="aspectFit" />{{ word }}
					</button>
				</view>
				<view class="between heading">菜单推荐<button hover-class="none" v-if="store.available.length > 3" class="muted touch center" @click="offset++">换一换</button></view>
				<view class="panel"><dish-list :dishes="recommended" compact /></view>
			</template>
			<template v-else>
				<view class="heading">{{ submitted ? '搜索结果' : '相关菜品' }}</view>
				<view v-if="results.length" class="panel"><dish-list :dishes="results" compact /></view>
				<hako-skeleton v-if="waiting && !results.length" layout="dish" label="正在搜索菜品" />
				<view v-else-if="waiting" class="notice">正在补充更多结果…</view>
				<button hover-class="none" v-else-if="failed && results.length" class="center link" @click="search">部分结果未拉取，点此重试</button>
				<hako-empty class="empty-state" v-else-if="failed" compact failed title="搜索未完成" hint="未能获取完整结果。" action="重新搜索" @action="search" />
				<hako-empty class="empty-state" v-else-if="!results.length" :art="artwork + 'kitchen/not-found.png'"
					title="未找到菜品" hint="换个菜名，或试试其他食材。" action="清空搜索" @action="term = ''; submitted = false" />
			</template>
		</view>
		<view class="footer"><button hover-class="none" class="pill" @click="kitchen('menu')">{{ store.menuTitle }}{{ store.choices.length ? ' · ' + store.choices.length + ' 道菜' : '' }}</button></view>
		<view v-if="clearing" class="confirm center" @click.self="clearing = false" @touchmove.stop.prevent>
			<view class="panel">
				<view class="heading">清空搜索历史？</view>
				<view class="muted">只清除最近搜索，不影响已选菜单。</view>
				<view class="decisions">
					<button hover-class="none" class="pill cancel" @click="clearing = false">取消</button>
					<button hover-class="none" class="pill destructive" @click="store.recent = []; clearing = false">确认清空</button>
				</view>
			</view>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import { computed, ref, watch, onUnmounted } from 'vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner } from '@/stores/dinner'
	import { kitchen } from '@/utils/navigation'
	import { categoryImage } from './category-art'
	import { dishes } from '@/api/kitchen'
	import DishList from './dish-list.vue'

	const { theme } = useTheme()
	const store = useDinner()
	useSpaceSync('menu')
	const icons = ['tomato','egg','vegetable','corn','shrimp']
	const ingredients = ['番茄', '鸡蛋', '青菜', '玉米', '虾仁']
	const term = ref('')
	function discover() {
		kitchen('recipes',term.value.trim() ? 'q=' + encodeURIComponent(term.value.trim()) : '')
	}
	const submitted = ref(false)
	const offset = ref(0)
	const found = ref<string[]>([])
	const waiting = ref(false)
	const failed = ref(false)
	let revision = 0
	let timer: ReturnType<typeof setTimeout>
	function search() {
		const current = ++revision
		const scope = store.scope
		const query = term.value.trim()
		clearTimeout(timer)
		found.value = []
		failed.value = false
		waiting.value = Boolean(scope && query)
		if (!waiting.value) return
		timer = setTimeout(async () => {
			try {
				const rows = await dishes(scope, query)
				if (current === revision) found.value = rows.map(d => d.id)
			} catch {
				if (current === revision) failed.value = true
			} finally {
				if (current === revision) waiting.value = false
			}
		}, 250)
	}
	watch([term, () => store.scope, () => store.dishes], search)
	onUnmounted(() => { revision++; clearTimeout(timer) })
	const results = computed(() => {
		const q = term.value.trim().toLowerCase()
		return store.available.filter(dish =>
			found.value.includes(dish.id) || [dish.name, dish.category, dish.flavor, ...(dish.tags ?? []), ...dish.ingredients.map(item => item.name), dish.minutes <= 15 ? '快手菜' : '']
				.some(word => word.toLowerCase().includes(q)))
	})
	const recommended = computed(() => {
		const list = [...store.available].sort((a, b) => Number(a.id === 'greens') - Number(b.id === 'greens'))
		const start = offset.value % Math.max(1, list.length)
		return [...list.slice(start), ...list.slice(0, start)].slice(0, 3)
	})

	function submit(word: string) {
		term.value = word.trim()
		if (!term.value) return
		if (failed.value) search()
		submitted.value = true
		store.recent = [term.value, ...store.recent.filter(w => w !== term.value)].slice(0, 4)
	}

	const clearing = ref(false)

	usePullRefresh(async () => {
		if (store.scope) await store.refresh()
	})
</script>

<style scoped>
	.life .inset { padding-top: 9px; }
	.inset .discover { width: 100%; gap: 12px; margin: 16px 0; padding: 12px 16px; border-radius: 20px; background: linear-gradient(110deg,#fff5e9,#ffe2c5); color: #492e1b; }
	.discover image { width: 54px; height: 48px; }
	.discover .title { font-size: 16px; font-weight: 650; }
	.discover .caption { font-size: 13px; color: #86532e; margin-top: 2px; }
	.query { gap: 11px; }
	.query .panel { height: 44px; border-radius: 22px; padding-left: 14px; gap: 8px; }
	.query .accent { font-size: 16px; min-height: 44px; width: 44px; }
	.heading { margin: 17px 0 12px; line-height: 25px; }
	.heading .touch { margin: -10px -10px -9px 0; }
	.chips .chip { min-height: 44px; background: #fff; font-size: 13px; padding: 0 13px; }
	.inset .food { height: 90px; text-align: center; font-size: 13px; background: #fff3ed; padding: 0 9px; }
	.food image { width: 48px; height: 46px; margin: 0 auto 2px; }
</style>
