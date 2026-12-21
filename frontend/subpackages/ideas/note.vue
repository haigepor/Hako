<template>
	<view class="life reader" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view class="row nav" :style="{ paddingTop: top + 'px', paddingRight: navRight + 'px' }">
			<button class="center touch" aria-label="返回" hover-class="none" @click="back"><hako-icon name="back" :size="21" /></button>
			<button v-if="item?.author.id" class="row owner" hover-class="none" @click="openXhs('author', item.author.id)">
				<image v-if="profile?.avatar && !avatarFailed" class="avatar" :src="mediaUrl(profile.avatar)" mode="aspectFill" @error="avatarFailed = true" />
				<view v-else class="avatar soft center">{{ initial }}</view>
				<view class="fill">
					<view class="ellipsis name">{{ displayText(profile?.name || item.author.name) || '博主' }}</view>
					<view class="origin">{{ origin }}</view>
				</view>
			</button>
			<view v-else-if="!item && !error" class="row owner pending-owner" aria-label="正在加载作者">
				<view class="avatar" />
				<view class="name-placeholder" />
			</view>
			<view v-else class="row owner heading">笔记详情</view>
		</view>
		<template v-if="item">
			<scroll-view refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="pull" class="page" scroll-y :show-scrollbar="false" :scroll-into-view="anchor" scroll-with-animation>
				<note-gallery v-if="photos.length || stream" :photos="photos" :index="slide"
					:managed="source === 'live'" :inactive="expanded || hidden"
					@expand="expanded = true" @retry="loadImage" @prepare="prepareNeighbors"
					:video="stream ? mediaUrl(stream.url) : ''" :video-duration="item.video?.duration || 0"
					:video-ratio="stream?.width && stream.height ? stream.height / stream.width : 0"
					@slide="slide = $event" @play="openVideo" @stream-error="tryLowerStream" />
				<view class="editorial">
					<view class="note-sheet">
						<view v-if="!item.author.id" class="source">{{ origin }}</view>
						<note-text :title="item.title" :body="body" :tags="item.tags" />
						<view v-if="stamp || statChips.length" class="between meta-footer">
							<text class="meta-stamp ellipsis">{{ stamp ? (source === 'archive' ? stamp : '编辑于 ' + stamp) : '' }}</text>
							<view v-if="statChips.length" class="row meta-stats">
								<view v-for="chip in statChips" :key="chip.label" class="row stat-item" :aria-label="chip.text + ' ' + chip.label">
									<hako-icon :name="chip.icon" color="#52525b" :size="16" />
									<text>{{ chip.text }}</text>
								</view>
							</view>
						</view>
					</view>
					<view id="discussion" class="comments-block">
						<xhs-comments :key="notesVersion" :note-id="item.id" :author-id="item.author.id" :count="item.stats?.comments" />
					</view>
					<view v-if="item.author.id" class="author-block">
						<button class="author" hover-class="none" @click="openXhs('author', item.author.id)">
							<xhs-profile :user="profile" :name="item.author.name" />
						</button>
						<author-notes :key="notesVersion" :author-id="item.author.id" :exclude="item.id" />
					</view>
					<view class="suggestions">
						<view class="heading">推荐笔记</view>
						<hako-skeleton v-if="suggesting && !picks.length" layout="grid" label="正在加载推荐笔记" />
						<button hover-class="none" v-else-if="suggestFailed" class="touch accent" @click="recommend">推荐暂不可用，点此重试</button>
						<hako-xhs-grid v-else-if="picks.length" :items="picks" />
						<view v-else class="touch center muted">暂无相关笔记</view>
					</view>
				</view>
			</scroll-view>
			<view class="row dock">
				<button class="row comment-pill fill" aria-label="查看评论" hover-class="none" @click="jump">
					<hako-icon name="chat" :size="17" color="#71717a" />
					<text class="ellipsis">{{ item.stats?.comments != null ? '查看 ' + amount(item.stats.comments) + ' 条评论…' : '查看评论…' }}</text>
				</button>
				<button class="center icon-tool" aria-label="复制原文链接" hover-class="none" @click="copy">
					<hako-icon name="copy" :size="20" color="#3f3f46" />
				</button>
				<!-- #ifdef MP-WEIXIN -->
				<button open-type="share" class="center icon-tool" hover-class="none" aria-label="分享笔记">
					<hako-icon name="share" :size="20" color="#3f3f46" />
				</button>
				<!-- #endif -->
				<button hover-class="none" v-if="stream || photos.length" class="pill save-cta" :disabled="saving" @click="choose">
						<text>{{ progress || (stream ? '保存视频' : current?.motion ? '保存' : current?.animation ? '保存动图' : '保存图片') }}</text>
				</button>
			</view>
			<note-gallery v-if="expanded" fullscreen :managed="source === 'live'" :photos="photos" :index="slide"
				:inactive="hidden" @slide="slide = $event" @close="expanded = false" @retry="loadImage" />
			<hako-sheet v-if="options" title="保存到设备" @close="options = false">
				<button v-if="stream" class="choice row" hover-class="none" @click="start('video')">
					<hako-icon name="video" :color="theme.accent" />保存视频{{ duration }}
				</button>
				<button v-if="current?.motion" class="choice row" hover-class="none" @click="start('motion', slide)">
					<hako-icon name="video" :color="theme.accent" />保存实况视频
				</button>
				<button v-if="photos.length" class="choice row" hover-class="none" @click="start('image', slide)">
					<hako-icon name="download" />{{ current?.animation ? '保存当前动图' : stream ? '保存封面' : '保存当前图片' }}
				</button>
				<button v-if="photos.length > 1" class="choice row" hover-class="none" @click="start('image')">
					<hako-icon name="download" />保存全部图片（{{ photos.length }} 张）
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
	import { computed, getCurrentInstance, ref, shallowReactive, watch } from 'vue'
	import { onHide, onLoad, onShareAppMessage, onShow, onUnload } from '@dcloudio/uni-app'
	// #ifdef H5
	import { onBackPress } from '@dcloudio/uni-app'
	// #endif
	import type { LoadedPhoto } from './note-media'
	import { useTheme } from '@/composables/useTheme'
	import { unique } from '@/composables/useXhsDiscovery'
	import { ApiError } from '@/api/request'
	import { mediaUrl, note, related, userInfo, type LiveCard, type Note, type Profile, type Source } from '@/api/xhs'
	import { displayText, dateLabel, openXhs, noteBody, amount } from '@/utils/xhs'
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
	import { lowerStream, preferredStream, useXhsSave } from './use-xhs-save'

	const { theme } = useTheme()
	const { save, saving, progress, photoFile } = useXhsSave()
	const item = ref<Note>()
	const profile = ref<Profile>()
	const source = ref<Source>()
	const origin = computed(() => source.value === 'archive' ? 'haok · 已收录笔记' : 'haok · 原笔记')
	const error = ref('')
	const options = ref(false)
	let top = 8
	let navRight = 16
	// #ifdef MP-WEIXIN
	const capsule = uni.getMenuButtonBoundingClientRect()
	const { windowWidth } = uni.getWindowInfo()
	top = Math.max(8, capsule.top + capsule.height / 2 - 22)
	navRight = Math.max(96, windowWidth - capsule.left + 8)
	// #endif
	const owner = getCurrentInstance()?.proxy
	const anchor = ref('')
	const avatarFailed = ref(false)
	const initial = computed(() => Array.from(item.value?.author.name || '博')[0])
	const slide = ref(0)
	const expanded = ref(false)
	const hidden = ref(false)
	const loaded = shallowReactive(new Map<string, LoadedPhoto | null>())
	async function loadImage(index: number) {
		const url = item.value?.images[index]?.url
		if (source.value !== 'live' || !url || loaded.get(url)) return
		loaded.delete(url)
		try {
			loaded.set(url, await photoFile(url))
		} catch {
			loaded.set(url, null)
		}
	}
	function prepareNeighbors() {
		void loadImage(slide.value - 1)
		void loadImage(slide.value + 1)
	}
	watch([item, slide, expanded, hidden], () => {
		if (hidden.value) return
		void loadImage(slide.value)
		if (expanded.value) prepareNeighbors()
	})
	onHide(() => { hidden.value = true })
	onShow(() => { hidden.value = false })
	// #ifdef H5
	onBackPress(() => {
		if (!expanded.value) return false
		expanded.value = false
		return true
	})
	// #endif
	const body = computed(() => item.value ? noteBody(item.value) : '')
	const picks = ref<LiveCard[]>([])
	const suggesting = ref(true)
	const suggestFailed = ref(false)
	const photos = computed(() => item.value?.images.map(image => {
		const file = loaded.get(image.url)
		return {
			width: image.width, height: image.height,
			src: source.value === 'archive' ? mediaUrl(image.url) : file?.path || '',
			failed: file === null, animation: file?.animation,
			motion: image.motionUrl && mediaUrl(image.motionUrl)
		}
	}) || [])
	const current = computed(() => photos.value[slide.value])
	const stream = ref<ReturnType<typeof preferredStream>>()
	function tryLowerStream() {
		if (!item.value || !stream.value) return
		const next = lowerStream(item.value, stream.value)
		if (next) stream.value = next
	}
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
	const statChips = computed(() => {
		const s = item.value?.stats
		if (!s) return []
		const list: Array<{ icon: 'heart' | 'bookmark' | 'share'; label: string; text: string }> = []
		if (s.likes != null) list.push({ icon: 'heart', label: '赞', text: amount(s.likes) })
		if (s.collects != null) list.push({ icon: 'bookmark', label: '收藏', text: amount(s.collects) })
		if (s.shares != null) list.push({ icon: 'share', label: '分享', text: amount(s.shares) })
		return list
	})
	let id = ''
	let unloaded = false
	let revision = 0
	onUnload(() => { unloaded = true; revision++ })
	onLoad(query => {
		id = query?.id || ''
		void load()
	})
	onShareAppMessage(() => ({
		title: displayText(item.value?.title || '') || 'haok 笔记', path: '/subpackages/ideas/note?id=' + encodeURIComponent(id),
		imageUrl: item.value?.images[0] ? mediaUrl(item.value.images[0].url) : artwork + 'life/flowers.jpg'
	}))
	async function load() {
		const current = ++revision
		error.value = ''
		try {
			const result = await note(id)
			if (unloaded || current !== revision) return
			if (result.note.author.id !== item.value?.author.id) profile.value = undefined
			avatarFailed.value = false
			source.value = result.source
			if (slide.value >= result.note.images.length) slide.value = 0
			item.value = result.note
			stream.value = preferredStream(result.note)
		} catch (err) {
			if (unloaded || current !== revision) return
			const code = err instanceof ApiError ? err.code : ''
			const msg = code === 'xhs_unavailable' ? '实时笔记暂时连不上'
				: code === 'xhs_note_not_found' ? '这篇笔记暂不可见' : '笔记加载失败'
			error.value = msg
			if (item.value) uni.showToast({ title: msg, icon: 'none' })
			return
		}
		void recommend()
		const author = item.value.author
		if (author.id) {
			try {
				const loaded = (await userInfo(author.id)).user
				if (!unloaded && current === revision) {
					avatarFailed.value = false
					profile.value = loaded
				}
			} catch {
				if (!unloaded && current === revision) profile.value = undefined
			}
		} else {
			profile.value = undefined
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
		if (options.value) { options.value = false; return }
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
	function openVideo(time = 0) {
		if (item.value) openXhs('video', item.value.id, time)
	}
	function copy() {
		uni.setClipboardData({
			data: 'https://www.xiaohongshu.com/explore/' + id,
			fail: () => uni.showToast({ title: '复制失败，请稍后重试', icon: 'none' })
		})
	}
	function choose() {
		if (!stream.value && !current.value?.motion && photos.value.length === 1) start('image', 0)
		else options.value = true
	}
	function start(kind: 'image' | 'video' | 'motion', index?: number) {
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
	.reader { --ink: #18181b; --quiet: #71717a; height: 100vh; display: flex; flex-direction: column; background: #ffffff; }
	.page { height: 0; flex: 1; min-height: 0; }
	.nav { padding: 0 16px 6px 4px; flex: none; border-bottom: 1px solid #0000000a; background: #fff; }
	.nav .owner { gap: 10px; text-align: left; height: 46px; flex: 1; min-width: 0; }
	.nav .owner .fill { min-width: 0; line-height: 1.3; }
	.owner .avatar { width: 36px; height: 36px; border: none; flex: none; }
	.pending-owner .avatar, .name-placeholder { background: #f0f1f5; }
	.name-placeholder { width: 88px; height: 14px; border-radius: 7px; }
	.name { font-size: 15px; font-weight: 650; line-height: 1.3; }
	.origin,.source { font-size: 12px; color: #71717a; line-height: 1.35; }
	.source { margin-bottom: 8px; }
	.editorial { background: #ffffff; }
	.note-sheet { padding: 18px 20px 18px; }
	.meta-footer {
		margin-top: 16px;
		gap: 10px;
		flex-wrap: wrap;
	}
	.meta-stamp {
		font-size: 12.5px;
		line-height: 18px;
		color: #a1a1aa;
		font-variant-numeric: tabular-nums;
	}
	.meta-stats {
		gap: 14px;
		flex-wrap: wrap;
		flex: none;
	}
	.stat-item {
		gap: 4px;
		font-size: 12.5px;
		line-height: 18px;
		color: #52525b;
		font-variant-numeric: tabular-nums;
	}
	.comments-block {
		margin: 0 20px;
		padding: 18px 0 12px;
		border-top: 1px solid #f0f0f3;
	}
	.author-block {
		margin: 4px 20px 0;
		padding: 18px 0 16px;
		border-top: 1px solid #f0f0f3;
	}
	.reader .author { width: 100%; margin: 0 0 16px; text-align: left; }
	.suggestions {
		margin-top: 6px;
		padding: 18px 12px 24px;
		background: var(--color-background);
	}
	.suggestions .heading { margin: 0 6px 12px; font-size: 16px; font-weight: 700; color: #18181b; }
	.dock {
		flex: none;
		padding: 9px 16px max(10px, env(safe-area-inset-bottom));
		gap: 8px;
		border-top: 1px solid #f0f0f3;
		background: rgba(255, 255, 255, .96);
		-webkit-backdrop-filter: blur(18px);
		backdrop-filter: blur(18px);
	}
	.dock .comment-pill {
		min-width: 0;
		height: 38px;
		padding: 0 14px;
		border-radius: 999px;
		background: #f4f4f5;
		color: #71717a;
		font-size: 13.5px;
		gap: 7px;
	}
	.dock .comment-pill:active { background: #ebecf0; }
	.dock .icon-tool {
		flex: none;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		transition: background-color 140ms ease;
	}
	.dock .icon-tool:active { background: #f4f4f5; }
	.dock .save-cta {
		flex: none;
		height: 38px;
		padding: 0 18px;
		font-size: 14px;
		font-weight: 600;
		border-radius: 999px;
	}
	.choice.row { gap: 12px; width: 100%; height: 56px; }
	@media (max-width: 360px) {
		.dock { gap: 6px; padding-inline: 12px; }
		.dock .comment-pill { padding: 0 11px; font-size: 13px; }
		.dock .icon-tool { width: 36px; height: 36px; }
		.dock .save-cta { padding: 0 14px; font-size: 13.5px; }
	}
</style>
