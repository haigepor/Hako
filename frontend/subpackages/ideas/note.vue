<template>
	<view class="life reader" :style="{ '--accent': theme.accent }">
		<view v-if="item?.author.id" class="row nav" :style="{ paddingTop: top + 'px' }">
			<button class="center touch" aria-label="返回" hover-class="none" @click="back"><hako-icon name="back" :size="21" /></button>
			<button class="row owner" hover-class="none" @click="openXhs('author', item.author.id)">
				<image v-if="profile?.avatar && !avatarFailed" class="avatar" :src="mediaUrl(profile.avatar)" mode="aspectFill" @error="avatarFailed = true" />
				<view v-else class="avatar soft center">{{ initial }}</view>
				<view class="fill">
					<view class="ellipsis name">{{ displayText(profile?.name || item.author.name) || '博主' }}</view>
					<view class="origin">{{ origin }}</view>
				</view>
			</button>
		</view>
		<hako-header v-else title="笔记详情" />
		<template v-if="item">
			<scroll-view refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="pull" class="page" scroll-y :show-scrollbar="false" :scroll-into-view="anchor" scroll-with-animation>
				<note-gallery v-if="photos.length || stream" :photos="photos"
					:video="!!stream" :duration="duration" @change="slide = $event" @play="openXhs('video', item.id)" />
				<view class="paper">
					<view v-if="!item.author.id" class="source">{{ origin }}</view>
					<note-text :title="item.title" :body="body" :tags="item.tags" />
					<view class="between byline">
						<text>{{ stamp }}</text>
						<view v-if="item.stats?.likes != null" class="row likes">
							<hako-icon name="heart" color="#71717a" :size="16" />{{ amount(item.stats.likes) }} 赞
						</view>
					</view>
					<view v-if="stats" class="info">{{ stats }}</view>
					<view id="discussion" class="section">
						<xhs-comments :key="notesVersion" :note-id="item.id" :count="item.stats?.comments" />
					</view>
					<view v-if="item.author.id" class="section">
						<button class="author" hover-class="none" @click="openXhs('author', item.author.id)">
							<xhs-profile :user="profile" :name="item.author.name" />
						</button>
						<author-notes :key="notesVersion" :author-id="item.author.id" :exclude="item.id" />
					</view>
					<view class="section suggestions">
						<view class="heading">推荐笔记</view>
						<hako-skeleton v-if="suggesting && !picks.length" layout="grid" label="正在加载推荐笔记" />
						<button hover-class="none" v-else-if="suggestFailed" class="touch accent" @click="recommend">推荐暂不可用，点此重试</button>
						<hako-xhs-grid v-else-if="picks.length" :items="picks" />
						<view v-else class="touch center muted">暂无相关笔记</view>
					</view>
				</view>
			</scroll-view>
			<view class="row dock">
				<button class="tool" aria-label="查看评论" hover-class="none" @click="jump">
					<hako-icon name="chat" :size="21" />{{ item.stats?.comments != null ? amount(item.stats.comments) : '评论' }}
				</button>
				<button class="tool" aria-label="复制原文链接" hover-class="none" @click="copy">
					<hako-icon name="copy" :size="20" />复制链接
				</button>
				<!-- #ifdef MP-WEIXIN -->
				<button open-type="share" class="tool" hover-class="none" aria-label="分享笔记"><hako-icon name="share" :size="21" />分享</button>
				<!-- #endif -->
				<button hover-class="none" v-if="stream || photos.length" class="pill fill" :disabled="saving" @click="choose">
					<hako-icon v-if="!saving" name="download" :size="18" color="white" />
					{{ progress || (stream ? '保存视频' : '保存图片') }}
				</button>
			</view>
			<hako-sheet v-if="options" title="保存到设备" @close="options = false">
				<button v-if="stream" class="choice row" hover-class="none" @click="start('video')">
					<hako-icon name="video" :color="theme.accent" />保存视频{{ duration }}
				</button>
				<button v-if="photos.length" class="choice row" hover-class="none" @click="start('image', slide)">
					<hako-icon name="download" />{{ stream ? '保存封面' : '保存当前图片' }}
				</button>
				<button v-if="photos.length > 1" class="choice row" hover-class="none" @click="start('image')">
					<hako-icon name="download" />全部保存（{{ photos.length }} 张）
				</button>
			</hako-sheet>
		</template>
		<hako-empty v-else-if="error" failed :title="error" hint="请稍后重试，或返回上一页查看其他笔记。" action="重新加载" @action="load" />
		<hako-skeleton v-else layout="note" label="正在加载笔记" />
	</view>
</template>
<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import { computed, getCurrentInstance, ref } from 'vue'
	import { onLoad, onShareAppMessage, onUnload } from '@dcloudio/uni-app'
	import { useTheme } from '@/composables/useTheme'
	import { unique } from '@/composables/useXhsDiscovery'
	import { ApiError } from '@/api/request'
	import { mediaUrl, note, related, userInfo, type LiveCard, type Note, type Profile, type Source } from '@/api/xhs'
	import { displayText, dateLabel, meta, openXhs, noteBody, amount } from '@/utils/xhs'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import NoteGallery from './note-gallery.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoXhsGrid from '@/components/hako-xhs-grid/hako-xhs-grid.vue'
	import AuthorNotes from './author-notes.vue'
	import XhsProfile from './xhs-profile.vue'
	import XhsComments from './xhs-comments.vue'
	import NoteText from './note-text.vue'
	import { preferredStream, useXhsSave } from './use-xhs-save'

	const { theme } = useTheme()
	const { save, saving, progress } = useXhsSave()
	const item = ref<Note>()
	const profile = ref<Profile>()
	const source = ref<Source>()
	const origin = computed(() => source.value === 'archive' ? 'haok · 已收录笔记' : 'haok · 原笔记')
	const error = ref('')
	const options = ref(false)
	let top = 8
	// #ifdef MP-WEIXIN
	const capsule = uni.getMenuButtonBoundingClientRect()
	top = capsule.top + capsule.height / 2 - 22
	// #endif
	const owner = getCurrentInstance()?.proxy
	const anchor = ref('')
	const avatarFailed = ref(false)
	const initial = computed(() => Array.from(item.value?.author.name || '博')[0])
	const slide = ref(0)
	const body = computed(() => item.value ? noteBody(item.value) : '')
	const picks = ref<LiveCard[]>([])
	const suggesting = ref(true)
	const suggestFailed = ref(false)
	const photos = computed(() => item.value?.images.map(image => ({ ...image, src: mediaUrl(image.url) })) || [])
	const stream = computed(() => item.value && preferredStream(item.value))
	const duration = computed(() => {
		const seconds = Math.floor(item.value?.video?.duration || 0)
		return seconds ? ' · ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : ''
	})
	const stamp = computed(() => {
		const n = item.value
		if (!n) return ''
		const date = dateLabel(n.publishedAt)
		return [date && source.value === 'archive' ? '收录于 ' + date : date, n.ipLocation].filter(Boolean).join(' · ')
	})
	const stats = computed(() => {
		const s = item.value?.stats
		return s ? meta({ 收藏:s.collects, 分享:s.shares }) : ''
	})
	let id = ''
	let unloaded = false
	onUnload(() => { unloaded = true })
	onLoad(query => {
		id = query?.id || ''
		void load()
	})
	onShareAppMessage(() => ({
		title: displayText(item.value?.title || '') || 'haok 笔记', path: '/subpackages/ideas/note?id=' + encodeURIComponent(id),
		imageUrl: photos.value[0]?.src || artwork + 'life/flowers.jpg'
	}))
	async function load() {
		error.value = ''
		try {
			const result = await note(id)
			if (unloaded) return
			source.value = result.source
			item.value = result.note
		} catch (err) {
			const code = err instanceof ApiError ? err.code : ''
			error.value = code === 'xhs_unavailable' ? '实时笔记暂时连不上'
				: code === 'xhs_note_not_found' ? '这篇笔记暂不可见' : '笔记加载失败'
			return
		}
		void recommend()
		const author = item.value.author
		if (author.id) {
			try {
				profile.value = (await userInfo(author.id)).user
			} catch {
				profile.value = undefined
			}
		}
	}
	async function recommend() {
		suggesting.value = true
		suggestFailed.value = false
		try {
			picks.value = unique((await related(id)).items).filter(post => post.id !== id)
		} catch {
			suggestFailed.value = true
		} finally {
			suggesting.value = false
		}
	}
	function back() {
		if (getCurrentPages().length > 1) uni.navigateBack()
		else uni.reLaunch({ url: '/pages/index/index' })
	}
	async function jump() {
		if (anchor.value) {
			anchor.value = ''
			await owner?.$nextTick()
		}
		anchor.value = 'discussion'
	}
	function copy() {
		uni.setClipboardData({ data: 'https://www.xiaohongshu.com/explore/' + id })
	}
	function choose() {
		if (!stream.value && photos.value.length === 1) start('image', 0)
		else options.value = true
	}
	function start(kind: 'image' | 'video', index?: number) {
		options.value = false
		if (item.value) void save(item.value, kind, index)
	}

	const notesVersion = ref(0)
	const { refreshing, pull } = usePullRefresh(async () => {
		await load()
		if (!error.value) notesVersion.value++
	})
</script>
<style scoped>
	.reader { --ink: #18181b; --quiet: #71717a; height: 100vh; display: flex; flex-direction: column; background: white; }
	.page { height: 0; flex: 1; min-height: 0; }
	.nav { padding: 0 104px 0 4px; flex: none; }
	.nav .owner { gap: 10px; text-align: left; height: 48px; flex: 1; min-width: 0; }
	.owner .avatar { width: 36px; height: 36px; border: none; }
	.name { font-size: 15px; font-weight: 650; }
	.origin,.source { font-size: 12px; color: #71717a; }
	.source { margin-bottom: 8px; }
	.paper { padding: 20px 20px 28px; }
	.byline,.info { font-size: 13px; color: #71717a; }
	.byline { margin-top: 16px; gap: 8px; }
	.likes { gap: 4px; }
	.info { margin-top: 6px; }
	.reader .author { width: 100%; margin: 0 0 20px; text-align: left; }
	.section { margin: 20px -20px 0; padding: 20px 20px 0; border-top: 8px solid var(--color-background); }
	.section.suggestions { border: none; padding: 18px 12px 16px; margin-bottom: -28px; background: var(--color-background); }
	.section .heading { margin-bottom: 12px; }
	.dock { padding: 10px 20px max(10px,env(safe-area-inset-bottom)); gap: 16px; box-shadow: 0 -1px 0 #14172612,0 -8px 22px #14172605; background: white; }
	.dock .tool { min-width: 44px; min-height: 46px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; font-size: 12px; font-weight: 500; }
	.dock .pill { height: 46px; margin-left: auto; max-width: 188px; }
	.choice.row { gap: 12px; width: 100%; height: 56px; }
	@media (max-width: 360px) {
		.dock { gap: 8px; padding-inline: 12px; }
		.dock .pill { font-size: 14px; }
	}
</style>
