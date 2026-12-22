<template>
	<view class="life kitchen" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view class="mast">
			<image class="scene" :class="{ folded }" :src="artwork + 'kitchen/menu-v1/supper/hero.webp'" mode="scaleToFill" aria-hidden="true" />
			<hako-header title="双人厨房" :raised="raised" />
		</view>
		<scroll-view class="kitchen-scroll" scroll-y enhanced :show-scrollbar="false" :scroll-top="target"
			:refresher-enabled="!!store.scope" :refresher-triggered="refreshing" @refresherrefresh="pull" @scroll="scroll($event.detail.scrollTop)">
			<view class="banner">
				<view class="headline">{{ store.today === store.mealDate ? '今晚吃什么？' : '想吃什么？' }}<view class="rays" aria-hidden="true" /></view>
				<button v-if="space.signedIn && space.pair === null" class="row invite" hover-class="none" @click="account('space')">
					<text>{{ space.waiting ? '查看邀请码' : '邀请另一半' }}</text><hako-icon name="next" :size="14" color="#72381b" />
				</button>
				<menu-date v-else-if="store.scope" />
				<view v-else class="ellipsis">和{{ store.partner }}一起选菜</view>
				<button class="row inspiration" hover-class="none" @click="kitchen('recipes')">
					<view class="row book"><hako-icon name="book" :size="19" color="#e46b19" />菜谱灵感<hako-icon name="next" :size="14" color="#572c17" /></view>
				</button>
			</view>
			<view class="row tools">
				<text class="fill ellipsis">我们的菜谱</text>
				<button class="touch center search" hover-class="none" aria-label="搜索菜品" @click="kitchen('search')"><hako-icon name="search" :size="21" /></button>
				<view class="divider" />
				<button class="touch center" hover-class="none" @click="kitchen('manage')"><hako-icon name="filter" :size="18" />管理</button>
				<button class="touch center" hover-class="none" @click="kitchen('manage', 'view=history')"><hako-icon name="history" :size="18" />历史菜单</button>
			</view>
			<view class="catalog" :style="{ '--viewport': viewport + 'px' }">
				<view class="rail">
					<scroll-view class="categories" scroll-y enhanced :show-scrollbar="false" :style="{ height: 'calc(100% - ' + visibleBanner + 'px)' }">
						<button v-for="item in categories" :key="item.key" class="category" hover-class="none"
							:aria-label="item.name" :aria-selected="categoryKey === item.key" :class="{ selected: categoryKey === item.key }"
							@click="selectCategory(item.key)">
							<view class="miniature center">
								<image v-if="item.src" :src="item.src" mode="aspectFit" />
								<hako-icon v-else name="toolsOn" :color="categoryKey === item.key ? theme.accent : '#778296'" :size="26" />
							</view>
							<text>{{ item.name }}</text>
						</button>
					</scroll-view>
				</view>
				<view class="items fill">
					<dish-list :dishes="shown" @adjust="adjusting = $event" />
					<hako-skeleton v-if="(store.loading || spaceWaiting) && !shown.length" layout="dish" label="正在加载菜单" />
					<hako-empty v-else-if="store.failure" compact failed title="菜单加载失败" :hint="store.failure" action="重新加载" @action="store.refresh()" />
					<hako-empty v-else-if="!shown.length" compact :art="artwork + 'kitchen/empty.png'"
						:title="empty.title" :hint="empty.hint" :action="empty.action" @action="empty.run()" />
				</view>
			</view>
		</scroll-view>
		<view class="bottom">
			<view v-if="notice" class="status">{{ notice }}</view>
			<button class="menu-link between" hover-class="none" @click="kitchen('menu')">
				<view v-if="store.choices.length" class="row summary">
					<view class="row stack">
						<view v-for="dish in covers" :key="dish.id" class="media thumbnail">
							<dish-cover :photo="dish.photo" :category="dish.category" :source="dish.sourceRecipeId" />
						</view>
					</view>
					已选<text class="count">{{ store.choices.length }}</text>道菜
				</view>
				<view v-else class="row summary muted"><hako-icon name="pot" :size="22" color="#71717a" />还没选菜</view>
				<view class="pill menu-action">{{ store.menuTitle }}<hako-icon name="arrow" color="#fff" :size="19" /></view>
			</button>
		</view>
		<choice-sheet v-if="adjusting" :dish="adjusting" @close="adjusting = undefined" />
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import { computed, getCurrentInstance, nextTick, ref, watch } from 'vue'
	import { onReady, onResize } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner, type Dish } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { useAuthStore } from '@/stores/auth'
	import { kitchen, account } from '@/utils/navigation'
	import { fixed, menuIllustration } from './category-art'
	import MenuDate from './menu-date.vue'
	import DishList from './dish-list.vue'
	import DishCover from './dish-cover.vue'
	import ChoiceSheet from './choice-sheet.vue'

	const { theme } = useTheme()
	const store = useDinner()
	const space = useSpace()
	const auth = useAuthStore()
	const spaceWaiting = computed(() => auth.busy || (space.signedIn && space.pair === undefined && !space.failed))
	const connection = useSpaceSync('menu')
	const adjusting = ref<Dish>()
	const covers = computed(() => store.selected.slice(0, 2).map(item => item.dish))
	const notice = computed(() => {
		if (!store.scope && !space.demo && !spaceWaiting.value) return '本机菜单 · 登录并配对后可同步'
		return connection.value === 'retrying' ? '同步暂停，正在重连…' : ''
	})

	// 分类栏与菜品共用同一滚动视口，短列表也能完整收起头图。
	const owner = getCurrentInstance()!.proxy
	const viewport = ref(0)
	const raised = ref(false)
	const target = ref(0)
	const visibleBanner = ref(0)
	const folded = computed(() => raised.value && visibleBanner.value < 1)
	let bannerHeight = 0
	let scrollTop = 0
	function measure() {
		const query = uni.createSelectorQuery().in(owner)
		query.select('.kitchen-scroll').boundingClientRect(rect => {
			if (rect && !Array.isArray(rect) && rect.height) viewport.value = rect.height
		})
		query.select('.banner').boundingClientRect(rect => {
			if (rect && !Array.isArray(rect) && rect.height) {
				bannerHeight = rect.height
				scroll(scrollTop)
			}
		})
		query.exec()
	}
	onReady(measure)
	onResize(measure)
	watch(notice, measure, { flush: 'post' })
	function scroll(top: number) {
		scrollTop = Math.max(0, top)
		raised.value = top > 4
		visibleBanner.value = Math.max(0, bannerHeight - scrollTop)
	}
	async function selectCategory(key: string) {
		// 只复位列表滚过的距离，切换长短分类时保持头图收起。
		if (scrollTop > bannerHeight + 1) {
			target.value = scrollTop
			await nextTick()
			target.value = Math.ceil(bannerHeight)
		}
		categoryKey.value = key
	}

	const categories = computed(() => [...fixed, ...store.categories].map((item: { id?: string; name: string; icon: string }) => ({
		key: item.id || item.name, icon: item.icon, name: item.name, src: menuIllustration(item.icon)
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
	.kitchen {
		--ink: #18181b; --quiet: #71717a; --banner: clamp(122px,32vw,148px);
		--toolbar: 54px; --rail: clamp(62px,18.5vw,80px);
		display: flex; flex-direction: column; height: 100vh; background: #fff;
	}
	.mast { flex: none; position: relative; }
	.mast .scene { position: absolute; top: 0; left: 0; width: 100%; height: calc(100% + var(--banner)); pointer-events: none; background: #ffead6; }
	.mast .scene.folded { visibility: hidden; }
	.kitchen-scroll { height: 0; min-height: 0; flex: 1; position: relative; }
	.banner {
		position: relative; height: var(--banner); color: #502913; padding-left: 20px;
		display: flex; flex-direction: column; justify-content: center; align-items: flex-start;
	}
	.headline { position: relative; font-size: clamp(21px,6vw,26px); line-height: 1.3; font-weight: 750; }
	.rays, .rays::before, .rays::after { position: absolute; width: 3px; height: 9px; border-radius: 3px; background: #fa7b26; }
	.rays { right: 1px; top: -6px; transform: rotate(44deg); }
	.rays::before, .rays::after { content: ''; top: 3px; height: 7px; }
	.rays::before { left: -7px; transform: rotate(-34deg); }
	.rays::after { right: -7px; transform: rotate(34deg); }
	.banner .ellipsis, .banner .invite { height: 44px; line-height: 44px; max-width: 46%; font-size: 14px; font-weight: 500; gap: 4px; }
	.banner .inspiration { height: 44px; margin: -4px 0 0 -2px; }
	.book {
		background: #ffffffed; border-radius: 20px; height: 34px; padding: 0 10px 0 13px; gap: 6px;
		font-size: 14px; font-weight: 600; box-shadow: 0 3px 10px #a85a2414;
	}
	.tools {
		position: sticky; top: 0; z-index: 3; box-sizing: border-box; height: var(--toolbar);
		padding: 0 16px; background: #fff;
		font-size: 19px; font-weight: 700;
	}
	.tools .touch { font-size: 14px; gap: 5px; color: #32343a; font-weight: 500; }
	.tools::before, .tools::after { content: ''; position: absolute; left: 0; right: 0; height: 2px; background: white; }
	.tools::before { top: -1px; }
	.tools::after { bottom: -1px; }
	.tools .touch + .touch { margin-left: 18px; }
	.divider { height: 14px; width: 1px; background: #dbdee4; margin: 0 14px 0 2px; }
	.tools .touch:active, .inspiration:active, .invite:active { opacity: .6; }
	.catalog {
		display: flex; align-items: flex-start; min-height: calc(var(--viewport) - var(--toolbar)); overflow-anchor: none;
		background: linear-gradient(90deg,#f4f7fb var(--rail),white var(--rail));
	}
	.rail { position: sticky; top: var(--toolbar); width: var(--rail); flex: none; height: calc(var(--viewport) - var(--toolbar)); }
	.kitchen-scroll::-webkit-scrollbar, .categories::-webkit-scrollbar { display: none; width: 0; height: 0; }
	.categories .category {
		display: flex; flex-direction: column; align-items: center; justify-content: center;
		width: calc(100% - 10px); margin: 5px auto; min-height: 70px; gap: 3px; border-radius: 15px;
		color: #555e6c; font-size: 13px; font-weight: 500; text-align: center;
		transition: background-color 180ms ease, color 180ms ease;
	}
	.category text { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; max-width: 100%; line-height: 18px; overflow: hidden; overflow-wrap: anywhere; }
	.category .miniature, .miniature image { width: 34px; height: 34px; }
	.miniature { transition: transform 180ms var(--out); }
	.miniature image { filter: drop-shadow(0 2px 2px #7141131a); }
	.category:active .miniature { transform: scale(.9); }
	.categories .selected { background: var(--tint); color: var(--accent); font-weight: 700; }
	.items { padding: 1px 0 12px; }
	.bottom { flex: none; position: relative; background: #fff; box-shadow: 0 -3px 16px #242d4110; padding: 10px 16px var(--safe); }
	.bottom .status { margin: 0 0 6px; text-align: center; font-size: 12px; color: #687080; }
	.bottom .menu-link { width: 100%; }
	.summary { font-size: 15px; font-weight: 600; }
	.summary.muted { gap: 7px; }
	.stack { margin-right: 9px; }
	.thumbnail { width: 40px; height: 40px; box-sizing: border-box; border: 2px solid white; border-radius: 50%; box-shadow: 0 1px 4px #38251b22; }
	.thumbnail + .thumbnail { margin-left: -12px; }
	.count { color: var(--accent); font-size: 19px; margin: 0 4px; }
	.bottom .menu-action { height: 46px; min-width: 40%; padding: 0 15px; box-sizing: border-box; transition: transform 160ms var(--out); }
	.menu-link:active .menu-action { transform: scale(.97); }
	@media (max-height: 745px) {
		.kitchen { --banner: 116px; --toolbar: 50px; }
		.categories .category { min-height: 60px; }
		.category .miniature, .miniature image { width: 30px; height: 30px; }
		.bottom { padding-top: 8px; }
	}
	@media (max-width: 369px) {
		.banner { padding-left: 14px; }
		.tools { padding: 0 10px; font-size: 17px; }
		.tools .touch { font-size: 13px; gap: 3px; }
		.tools .touch + .touch { margin-left: 12px; }
		.divider { margin: 0 9px 0 0; }
		.bottom { padding-inline: 10px; }
		.bottom .menu-action { padding: 0 10px; font-size: 14px; }
		.thumbnail { width: 32px; height: 32px; }
		.summary { font-size: 14px; }
	}
</style>
