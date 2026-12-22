<template>
	<view class="life travel" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view class="travel-header"><hako-header :title="scrolled ? '我的收藏' : ''" glass :raised="scrolled" /></view>
		<travel-mast scene="saved" title="我的收藏" :subtitle="items.length && !next ? items.length + ' 篇旅行笔记' : ''" />
		<view class="content">
			<travel-prompt v-if="!auth.signedIn" image="hearts" title="登录后查看收藏的旅行笔记" action="去登录" @press="account('login','resume=1')" />
			<template v-else>
				<view v-if="items.length" class="between heading">
					<text class="headline">旅行笔记</text><text class="hint">最近收藏优先</text>
				</view>
				<view v-if="items.length" class="list">
					<view v-for="item in items" :key="item.id" class="row saved">
						<button class="row grow read" hover-class="none" @click="openNote(item.id,true)">
							<image v-if="item.preview?.cover && !broken[item.id]" class="cover" mode="aspectFill"
								:src="item.preview.cover" lazy-load @error="broken[item.id] = true" />
							<image v-else class="cover" mode="aspectFill" :src="fallbackCover" />
							<view class="grow">
								<view class="hint meta">{{ item.preview ? item.preview.byline : '暂无摘要，点此尝试打开' }}</view>
								<view class="strong title">{{ item.preview?.title || '旅行笔记 #' + item.id }}</view>
								<view class="date">{{ item.savedDate }} 收藏</view>
							</view>
						</button>
						<button hover-class="none" class="center touch remove" :aria-label="'取消收藏' + (item.preview?.title || item.id)" :disabled="actions.pending[item.id]" @click="remove(item)">
							<hako-icon name="bookmark" :color="theme.accent" :size="22" />
						</button>
					</view>
				</view>
				<hako-skeleton v-if="busy && !items.length" layout="dish" label="正在读取收藏" />
				<view v-else-if="busy" class="center touch hint">正在读取收藏…</view>
				<button hover-class="none" v-else-if="failed || next" class="center touch more accent" @click="load">{{ failed ? '收藏加载失败，点此重试' : '查看更多收藏' }}</button>
				<travel-prompt v-else-if="!items.length" image="folded-map" title="还没有收藏旅行笔记" action="去发现看看" @press="browse" />
			</template>
		</view>
	</view>
</template>

<script setup lang="ts">
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { ref, watch } from 'vue'
	import { onLoad, onReachBottom, onShow, onPageScroll } from '@dcloudio/uni-app'
	import TravelMast from './travel-mast.vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useAuthStore } from '@/stores/auth'
	import { account } from '@/utils/navigation'
	import { fallbackCover } from './breeze'
	import { collections, type Collection } from './discover'
	import { confirm } from './actions'
	import { openNote, useNoteActions } from './note-actions'
	import { travelNoticeAccepted } from './notice'
	import TravelPrompt from './travel-prompt.vue'

	const { theme } = useTheme()
	const scrolled = ref(false)
	onPageScroll(({ scrollTop }) => { scrolled.value = scrollTop > 0 })
	const auth = useAuthStore()
	const actions = useNoteActions()
	const items = ref<Collection[]>([])
	const broken = ref<Record<string, boolean>>({})
	const next = ref<string | null>(null)
	const busy = ref(false)
	const failed = ref(false)
	let version = 0
	let ready = false

	function browse() {
		if (getCurrentPages().length > 1) uni.navigateBack()
		else uni.redirectTo({ url: '/subpackages/travel/index' })
	}
	async function load() {
		if (!ready || !auth.signedIn || busy.value) return
		const ticket = version
		busy.value = true
		failed.value = false
		try {
			const page = await collections(next.value)
			if (ticket !== version) return
			items.value.push(...page.items)
			next.value = page.next
		} catch {
			if (ticket === version) failed.value = true
		} finally {
			if (ticket === version) busy.value = false
		}
	}
	function reset() {
		version++
		items.value = []
		broken.value = {}
		next.value = null
		busy.value = failed.value = false
		return load()
	}
	onLoad(() => {
		if (!travelNoticeAccepted.value) {
			uni.redirectTo({ url: '/subpackages/travel/index' })
			return
		}
		ready = true
		reset()
	})
	watch(() => auth.user?.userId, reset, { flush: 'sync' })
	onReachBottom(() => { if (next.value && !failed.value) void load() })

	function discard(id: string) {
		items.value = items.value.filter(item => item.id !== id)
		if (!items.value.length && next.value) void load()
	}
	async function remove(item: Collection) {
		const ticket = version
		if (!await confirm('取消收藏？', item.preview?.title || '旅行笔记 #' + item.id, '取消收藏')) return
		if (ticket === version && await actions.update(item.id, 'removeCollection')) discard(item.id)
	}
	onShow(() => {
		for (const item of items.value) {
			if (actions.states[item.id]?.collected === false) discard(item.id)
		}
	})

	usePullRefresh(async () => {
		await reset()
	})
</script>

<style scoped>
	@import './travel.css';
	.travel-header { height: 0; }
	.content { position: relative; background: #f5f8fc; border-radius: 25px 25px 0 0; margin-top: -22px; padding: 12px 16px calc(24px + env(safe-area-inset-bottom)); }
	.heading { min-height: 44px; margin-bottom: 8px; }
	.saved { position: relative; background: white; border-radius: 18px; padding: 11px 14px 11px 11px; margin-bottom: 13px; box-shadow: 0 5px 18px #215b9209; }
	.saved .read { text-align: left; gap: 15px; }
	.read .grow { display: flex; flex-direction: column; justify-content: space-between; min-height: 104px; }
	.cover { flex: none; width: 26%; height: 112px; border-radius: 13px; background: #edf3fc; }
	.title { line-height: 1.45; font-size: 16px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.meta { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
	.date { font-size: 12px; color: #627389; }
	.remove { width: 44px; position: absolute; right: 5px; bottom: 4px; }
	.more { width: 100%; margin-top: 10px; font-size: 14px; }
</style>
