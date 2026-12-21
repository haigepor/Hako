<template>
	<view class="life kitchen" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<hako-header title="双人厨房" />
		<view class="banner">
			<image :src="artwork + 'kitchen/dinner-banner.jpg'" mode="scaleToFill" aria-hidden="true" />
			<view class="copy">
				<view>{{ store.today === store.mealDate ? '今晚吃什么？' : '想吃什么？' }}</view>
				<button hover-class="none" v-if="space.signedIn && space.pair === null" class="invite center" @click="account('space')">
					<text>{{ space.waiting ? '查看邀请码' : '邀请另一半' }}</text><hako-icon name="next" :size="14" color="#88421e" />
				</button>
				<menu-date v-else-if="store.scope" />
				<view v-else class="ellipsis">和{{ store.partner }}一起选菜</view>
			</view>
		</view>
		<view class="row tools">
			<text class="fill ellipsis">我们的菜谱</text>
			<button hover-class="none" class="pill soft" @click="kitchen('manage')">管理</button>
			<button hover-class="none" class="touch center" aria-label="搜索菜品" @click="kitchen('search')"><hako-icon name="search" :size="22" /></button>
			<button hover-class="none" class="pill history" @click="kitchen('manage', 'view=history')"><hako-icon name="history" :size="17" />历史菜单</button>
		</view>
		<view class="catalog">
			<scroll-view class="categories" scroll-y :show-scrollbar="false">
				<button class="category inspiration" hover-class="none" @click="kitchen('recipes')">
					<image class="book" :src="artwork + 'kitchen/steps.png'" mode="aspectFit" />
					<text>菜谱灵感</text>
				</button>
				<button v-for="item in categories" :key="item.key" class="category" hover-class="none"
					:aria-label="item.name" :aria-selected="categoryKey === item.key" :class="{ selected: categoryKey === item.key }"
					@click="categoryKey = item.key">
					<view class="miniature center">
						<image v-if="item.src" :src="item.src" mode="aspectFit" />
						<hako-icon v-else :name="item.icon === 'all' ? 'toolsOn' : 'star'" :color="item.icon === 'all' ? theme.accent : '#f5a524'" :size="26" />
					</view>
					<text>{{ item.name }}</text>
				</button>
			</scroll-view>
			<scroll-view :key="categoryKey" class="items" :refresher-enabled="!!store.scope" :refresher-triggered="refreshing" @refresherrefresh="pull" scroll-y :show-scrollbar="false">
				<dish-list class="dish-list" :dishes="shown" />
				<hako-skeleton v-if="(store.loading || spaceWaiting) && !shown.length" layout="dish" label="正在加载菜单" />
				<hako-empty class="empty-state" v-else-if="store.failure" compact failed title="菜单加载失败" :hint="store.failure" action="重新加载" @action="store.refresh()" />
				<hako-empty class="empty-state" v-else-if="!shown.length" compact :art="artwork + 'kitchen/empty.png'"
					:title="empty.title" :hint="empty.hint" :action="empty.action" @action="empty.run()" />
			</scroll-view>
		</view>
		<view class="bottom">
			<view v-if="!store.scope && !space.demo && !spaceWaiting" class="notice">本机菜单 · 登录并配对后可同步</view>
			<view v-else-if="connection === 'retrying'" class="notice">同步暂停，正在重连…</view>
			<button class="pill" hover-class="none" @click="kitchen('menu')">{{ store.menuTitle }}{{ store.choices.length ? ' · ' + store.choices.length + ' 道菜' : '' }}</button>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import { computed, ref, watch } from 'vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { useAuthStore } from '@/stores/auth'
	import { kitchen, account } from '@/utils/navigation'
	import { fixed, categoryImage } from './category-art'
	import MenuDate from './menu-date.vue'
	import DishList from './dish-list.vue'

	const { theme } = useTheme()
	const store = useDinner()
	const space = useSpace()
	const auth = useAuthStore()
	const spaceWaiting = computed(() => auth.busy || (space.signedIn && space.pair === undefined && !space.failed))
	const connection = useSpaceSync('menu')
	const categories = computed(() => [...fixed, ...store.categories].map((item: { id?: string; name: string; icon: string }) => ({
		key: item.id || item.name, icon: item.icon, name: item.name, src: categoryImage(item.icon)
	})))
	const categoryKey = ref('全部')
	const category = computed(() => categories.value.find(item => item.key === categoryKey.value)?.name || '全部')
	const empty = computed(() => {
		if (!store.dishes.length) return {
			title: '厨房还没有菜', hint: '先添一道你们爱吃的菜吧。', action: '新增菜品',
			run: () => kitchen('manage', 'new=1')
		}
		if (!store.available.length) return {
			title: '菜品都已隐藏', hint: '在菜品管理中恢复显示就能点菜。', action: '管理菜品',
			run: () => kitchen('manage')
		}
		return {
			title: category.value === '常点' ? '还没有常点菜' : '这个分类还没有菜',
			hint: category.value === '常点' ? '收藏喜欢的菜，下次在这里找。' : '试试其他分类吧。',
			action: '查看全部', run: () => { categoryKey.value = '全部' }
		}
	})
	watch(categories, list => {
		if (!list.some(item => item.key === categoryKey.value)) categoryKey.value = '全部'
	})
	const shown = computed(() => store.available.filter(dish => {
		if (category.value === '常点') return store.sample ? ['wings', 'tomato'].includes(dish.id) : dish.favorite || store.choices.some(i => i.id === dish.id)
		return category.value === '全部' || dish.category === category.value
	}))

	const { refreshing, pull } = usePullRefresh(async () => {
		if (store.scope) await store.refresh()
	})
</script>

<style scoped>
	.kitchen { --ink: #18181b; --quiet: #71717a; display: flex; height: 100vh; flex-direction: column; }
	.banner { display: flex; align-items: center; margin: 12px 16px 0; height: clamp(108px,31vw,148px); position: relative; border-radius: 22px; overflow: hidden; background: linear-gradient(110deg, #fff0df, #ffdfbf); flex: none; }
	.banner image { width: 100%; inset: 0; height: 100%; position: absolute; }
	.copy { padding: 4px 0 0 18px; width: 59%; box-sizing: border-box; position: relative; font-size: 22px; font-weight: 700; color: #492a19; line-height: 1.35; }
	.copy .invite { width: 120px; height: 44px; margin-top: 8px; gap: 6px; color: #783616; background: #fffcf6; box-shadow: 0 3px 9px #90410b12; border-radius: 22px; font-size: 14px; font-weight: 600; line-height: 20px; }
	.copy .ellipsis { margin-top: 11px; font-size: 14px; color: #704327; font-weight: 400; max-width: 85%; }
	.tools { padding: 0 15px 0 16px; height: 66px; font-weight: 600; font-size: 19px; flex: none; }
	.tools .pill { width: 61px; height: 44px; font-size: 14px; font-weight: 500; }
	.tools .touch { margin: 0 6px; }
	.tools .history { width: 105px; height: 44px; background: white; color: #18181b; }
	.catalog { flex: 1; display: flex; min-height: 0; }
	.categories { width: 70px; height: 100%; flex: none; }
	.items { flex: 1; width: 0; background: white; height: 100%; border-radius: 20px 0 0 0; overflow: hidden; }
	.categories .category { display: flex; flex-direction: column; justify-content: center; align-items: center; width: 64px; margin: 0 auto 3px; min-height: 64px; gap: 3px; border-radius: 16px; color: var(--quiet); text-align: center; font-size: 13px; font-weight: 500; transition: background-color 160ms ease, color 160ms ease; }
	.category text { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; width: 58px; line-height: 18px; overflow: hidden; overflow-wrap: anywhere; }
	.category .miniature { width: 30px; height: 30px; }
	.categories .inspiration { background: #fff1e0; color: #8a4c1b; font-weight: 600; }
	.inspiration .book { width: 36px; height: 30px; }
	.miniature image { width: 27px; height: 27px; }
	.categories .selected { background: var(--tint); color: var(--accent); font-weight: 700; }
	.bottom { background: #fff; padding: 12px 16px max(18px,env(safe-area-inset-bottom)); border-top: 1px solid var(--line); }
	@media (max-height: 745px) {
		.kitchen .banner { height: 98px; }
		.copy { font-size: 21px; }
		.copy .ellipsis { margin-top: 6px; }
		.tools { height: 56px; }
		.bottom { padding: 6px 16px max(18px,env(safe-area-inset-bottom)); }
	}
	@media (max-width: 369px) {
		.copy { padding-left: 14px; font-size: 20px; }
		.tools { font-size: 16px; padding: 0 10px; }
		.tools .touch { margin: 0 4px; }
		.tools .history { width: 92px; }
	}
</style>
