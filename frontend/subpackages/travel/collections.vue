<template>
	<view class="life travel" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view class="travel-header"><hako-header :title="scrolled ? '我的收藏' : ''" glass :raised="scrolled" /></view>
		<travel-mast scene="saved" title="我的收藏" />
		<view class="content">
			<travel-prompt v-if="!auth.signedIn" centered image="hearts" title="登录后查看收藏" subtitle="你的旅行笔记会跟随账号同步。" action="登录查看" @press="account('login','resume=1')" />
			<button v-if="!auth.signedIn" class="center touch accent browse" hover-class="none" @click="browse">先去发现看看</button>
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
						<button hover-class="none" class="center touch remove" :aria-label="'取消收藏' + (item.preview?.title || item.id)" :disabled="actions.pending[item.id]" @click="pendingRemoval = item">
							<hako-icon name="bookmarkOn" :color="theme.accent" :size="22" />
						</button>
					</view>
				</view>
				<hako-skeleton v-if="busy && !items.length" layout="dish" label="正在读取收藏" />
				<view v-else-if="busy" class="center touch hint">正在读取收藏…</view>
				<button hover-class="none" v-else-if="failed || next" class="center touch more accent" @click="load">{{ failed ? '收藏加载失败，点此重试' : '查看更多收藏' }}</button>
				<travel-prompt v-else-if="!items.length" centered image="hearts" title="还没有收藏旅行笔记" subtitle="看到喜欢的攻略，点书签就能收藏。" action="去发现看看" @press="browse" />
			</template>
		</view>
		<removal-sheet
			v-if="pendingRemoval"
			title="取消收藏这篇笔记？"
			:content="pendingRemoval.preview?.title || '旅行笔记 #' + pendingRemoval.id"
			action="取消收藏" keep="保留收藏"
			@cancel="pendingRemoval = undefined" @confirm="remove"
		/>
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
	import RemovalSheet from './removal-sheet.vue'
	import { openNote, useNoteActions } from './note-actions'
	import { travelNoticeAccepted } from './notice'
	import TravelPrompt from './travel-prompt.vue'

	const { theme } = useTheme()
	const scrolled = ref(false)
	onPageScroll(({ scrollTop }) => { scrolled.value = scrollTop > 0 })
	const auth = useAuthStore()
	const actions = useNoteActions()
	const items = ref<Collection[]>([])
	const pendingRemoval = ref<Collection>()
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
		pendingRemoval.value = undefined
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
	async function remove() {
		const item = pendingRemoval.value
		if (!item) return
		pendingRemoval.value = undefined
		const ticket = version
		if (await actions.update(item.id, 'removeCollection') && ticket === version) discard(item.id)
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
	.content { padding: 0 16px calc(32px + env(safe-area-inset-bottom)); }
	.heading { margin-bottom: 12px; }
	.list { padding: 4px 12px; background: #fff; border-radius: 22px; }
	.saved { padding: 12px 0; gap: 4px; }
	.saved + .saved { border-top: 1px solid #f4f4f5; }
	.saved .read { gap: 12px; text-align: left; }
	.cover { width: 78px; height: 78px; flex: none; border-radius: 14px; }
	.title { line-height: 1.42; margin: 4px 0; font-size: 15px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.meta { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
	.date { font-size: 12px; color: #71717a; }
	.remove { width: 44px; flex: none; }
	.more { width: 100%; margin-top: 10px; font-size: 14px; }
	.browse { width: 100%; margin: 16px 0; font-weight: 600; }
</style>
