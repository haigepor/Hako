<template>
	<view class="life player" :class="{ discussing: sheet === 'comments', immersive: fullscreen }"
		:style="{ '--accent': theme.accent, '--tint': theme.tint, '--top': top + 'px' }">
		<view class="row bar" :style="{ marginTop: top + 'px', marginRight: barRight + 'px' }">
			<button class="center touch" hover-class="none" :aria-label="fullscreen ? '退出全屏' : '返回'" @click="back">
				<hako-icon name="back" color="#ffffff" :size="24" />
			</button>
			<button v-if="!fullscreen && item?.author.id" class="row creator" hover-class="none" @click="openXhs('author', item.author.id)">
				<image v-if="avatar" class="avatar" :src="avatar" mode="aspectFill" @error="avatar = ''" />
				<view v-else class="avatar center">{{ initial }}</view>
				<text class="ellipsis creator-name">{{ displayText(item.author.name) }}</text>
			</button>
		</view>
		<view v-if="loading || failure" class="notice" :class="{ pending: loading }">
			<hako-skeleton v-if="loading" layout="video" label="正在加载视频" />
			<view v-else class="failure-text">{{ failure }}</view>
			<button hover-class="none" v-if="!loading && origin" class="pill" @click="retry">重新加载</button>
			<button hover-class="none" v-if="!loading" class="touch back-link" @click="back">返回</button>
		</view>
		<template v-else-if="item && stream">
			<view class="viewport">
				<video id="film" :key="generation" class="film" :class="{ native: fullscreen }"
					:src="mediaUrl(stream.url)" :poster="poster" :muted="muted" :controls="fullscreen"
					:autoplay="autoplay" :initial-time="startAt" :show-center-play-btn="false"
					:enable-progress-gesture="false" object-fit="contain"
					@play="played" @pause="paused" @ended="ended" @waiting="waiting"
					@timeupdate="tick" @error="broken" @fullscreenchange="fullscreen = $event.detail.fullScreen" />
				<button v-if="!fullscreen" hover-class="none" class="stage center" :aria-label="playing ? '暂停' : '播放'" @tap.stop="toggle">
					<text v-if="buffering" class="wait">缓冲中…</text>
					<view v-else-if="!playing && (!sheet || sheet === 'comments')" class="center resume">
						<hako-icon :name="finished ? 'retry' : 'play'" color="white" :size="32" />
					</view>
				</button>
				<view v-if="sheet === 'comments'" class="compact-controls">
					<text class="time">{{ clock(elapsed) }} / {{ clock(duration) }}</text>
					<button hover-class="none" class="touch center" :aria-label="muted ? '开启声音' : '静音'" @click="muted = !muted">
						<hako-icon :name="muted ? 'muted' : 'sound'" :size="20" color="white" />
					</button>
				</view>
			</view>
			<view v-if="!fullscreen && sheet !== 'comments'" class="bottom">
				<view class="caption-area" role="button" aria-label="查看图文详情" @tap="detail">
					<view class="headline ellipsis">{{ displayText(item.title || body) || '视频笔记' }}</view>
					<view v-if="item.tags.length || stamp" class="row metadata">
						<text v-if="item.tags.length" class="fill ellipsis tags">#{{ displayText(item.tags.slice(0, 3).join('  #')) }}</text>
						<text v-if="stamp" class="stamp ellipsis">{{ stamp }}</text>
					</view>
				</view>
				<view class="timeline">
					<view v-if="position !== null" class="tooltip">{{ clock(position) }} / {{ clock(duration) }}</view>
					<slider class="track" :max="Math.ceil(duration) || 1" :value="position ?? elapsed" :disabled="!duration"
						:active-color="theme.accent" background-color="#ffffff40" :block-size="position === null ? 12 : 18"
						@changing="position = $event.detail.value" @change="seek($event.detail.value)" />
				</view>
				<view class="row playback">
					<button hover-class="none" class="touch center" :aria-label="playing ? '暂停' : '播放'" @tap.stop="toggle">
						<hako-icon :name="playing ? 'pause' : 'play'" :size="22" color="#ffffff" />
					</button>
					<text class="fill time">{{ clock(position ?? elapsed) }} / {{ clock(duration) }}</text>
					<button v-if="streams.length > 1" class="touch center quality" hover-class="none" aria-label="切换画质" @click="quality">
						<text class="ellipsis">{{ stream.quality || '画质' }}</text>
					</button>
					<button hover-class="none" class="touch center sound" :aria-label="muted ? '开启声音' : '静音'" @click="muted = !muted">
						<hako-icon :name="muted ? 'muted' : 'sound'" :size="23" color="#ffffff" />
					</button>
					<button hover-class="none" class="touch center fullscreen" aria-label="全屏" @click="full">
						<hako-icon name="fullScreen" :size="21" color="#ffffff" />
					</button>
				</view>
				<view class="row actions">
					<button class="action-item" hover-class="none" aria-label="评论" @click="show('comments')">
						<hako-icon name="chat" color="#ffffff" :size="20" />
						<text>评论{{ item.stats?.comments ? ' ' + amount(item.stats.comments) : '' }}</text>
					</button>
					<button class="action-item media-tool" :disabled="saving" hover-class="none" :aria-label="progress || '保存'" @click="show('save')">
						<view v-if="saving" class="saving-ring" aria-hidden="true" />
						<hako-icon v-else name="download" color="#ffffff" :size="20" />
						<text>{{ compactProgress || '保存' }}</text>
					</button>
					<!-- #ifdef MP-WEIXIN -->
					<button class="action-item" open-type="share" hover-class="none" aria-label="分享">
						<hako-icon name="shareVideo" color="#ffffff" :size="20" />
						<text>分享</text>
					</button>
					<!-- #endif -->
					<!-- #ifdef H5 -->
					<button class="action-item" hover-class="none" aria-label="分享" @click="copy">
						<hako-icon name="shareVideo" color="#ffffff" :size="20" />
						<text>分享</text>
					</button>
					<!-- #endif -->
					<button class="action-item" hover-class="none" aria-label="相关视频" @click="show('related')">
						<hako-icon name="relatedVideo" color="#ffffff" :size="20" />
						<text>相关视频</text>
					</button>
				</view>
			</view>
			<view v-if="commentsOpened" class="discussion"
				:class="{ open: commentsActive, closing: closingComments, dragging: dragOffset > 0 }"
				:style="dragOffset ? { transform: 'translateY(' + dragOffset + 'px)' } : undefined">
				<view class="discussion-head">
					<view class="drag-handle" @touchstart="beginDrag" @touchmove.stop.prevent="moveDrag"
						@touchend="endDrag" @touchcancel="cancelDrag">
						<view class="grip" />
					</view>
					<view class="between head-row">
						<view class="fill heading-drag" @touchstart="beginDrag" @touchmove.stop.prevent="moveDrag"
							@touchend="endDrag" @touchcancel="cancelDrag">
							<view class="heading">评论 {{ item.stats?.comments ?? '' }}</view>
						</view>
						<button class="center touch close-btn" aria-label="关闭评论" hover-class="none" @click="close">
							<view class="close-icon"><hako-icon name="x" :size="17" color="#52525b" /></view>
						</button>
					</view>
				</view>
				<scroll-view class="conversation" scroll-y :show-scrollbar="false">
					<xhs-comments :key="item.id" :note-id="item.id" :author-id="item.author.id" :count="item.stats?.comments" compact />
				</scroll-view>
			</view>
			<hako-sheet v-if="sheet === 'related' || sheet === 'save'" :title="titles[sheet]" @close="close">
				<scroll-view v-if="sheet === 'related'" class="drawer" scroll-y>
					<view v-if="fetching" class="touch muted center">正在找相关视频…</view>
					<button hover-class="none" v-else-if="relatedFailed" class="touch accent" @click="find">加载失败，点此重试</button>
					<view v-else-if="!candidates.length" class="touch muted center">暂时没有相关视频</view>
					<button hover-class="none" v-for="post in candidates" :key="post.id" class="row option" :disabled="switching" @click="choose(post.id)">
						<image v-if="post.cover" class="thumb" :src="mediaUrl(post.cover)" mode="aspectFill" />
						<view class="fill">{{ displayText(post.title) || '视频笔记' }}<view class="muted">{{ displayText(post.author.name) }}</view></view>
						<hako-icon name="play" :color="theme.accent" />
					</button>
				</scroll-view>
				<template v-else>
					<button hover-class="none" class="row option" @click="download('video')"><hako-icon name="video" :color="theme.accent" />保存视频</button>
					<button hover-class="none" v-if="poster" class="row option" @click="download('image',0)"><hako-icon name="photo" />保存封面</button>
					<button hover-class="none" v-if="item.images.length > 1" class="row option" @click="download('image')"><hako-icon name="download" />全部保存（{{ item.images.length }} 张）</button>
				</template>
			</hako-sheet>
		</template>
	</view>
</template>

<script setup lang="ts">
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { artwork } from '@/utils/artwork'
	import { computed, ref, nextTick } from 'vue'
	import { onHide, onLoad, onShareAppMessage, onShow, onUnload } from '@dcloudio/uni-app'
	import { mediaUrl, note, related, userInfo, type Note, type LiveCard } from '@/api/xhs'
	import { useTheme } from '@/composables/useTheme'
	import { unique } from '@/composables/useXhsDiscovery'
	import { displayText, dateLabel, openXhs, noteBody, amount } from '@/utils/xhs'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import XhsComments from './xhs-comments.vue'
	import { lowerStream, preferredStream, useXhsSave } from './use-xhs-save'

	const { theme } = useTheme()
	const { saving, progress, compactProgress, save } = useXhsSave()
	let top = 12
	let barRight = 16
	// #ifdef MP-WEIXIN
	const capsule = uni.getMenuButtonBoundingClientRect()
	const { windowWidth } = uni.getWindowInfo()
	top = Math.max(8, capsule.top + capsule.height / 2 - 22)
	barRight = Math.max(96, windowWidth - capsule.left + 8)
	// #endif
	const item = ref<Note>()
	const body = computed(() => item.value ? noteBody(item.value) : '')
	const avatar = ref('')
	const initial = computed(() => Array.from(item.value?.author.name || '博')[0])
	const poster = computed(() => item.value?.images.length ? mediaUrl(item.value.images[0].url) : '')
	const streams = computed(() => item.value?.video?.streams || [])
	const stream = ref<ReturnType<typeof preferredStream>>()

	const stamp = computed(() => {
		const n = item.value
		if (!n) return ''
		const date = dateLabel(n.publishedAt).replace(/^\d{4}\.(\d+)\.(\d+)$/, '$1月$2日')
		return [date, n.ipLocation].filter(Boolean).join(' · ')
	})
	const loading = ref(true)
	const failure = ref('')
	const generation = ref(0)
	const playing = ref(false)
	const buffering = ref(false)
	const finished = ref(false)
	const fullscreen = ref(false)
	const muted = ref(true)
	const autoplay = ref(true)
	const startAt = ref(0)
	const duration = ref(0)
	const position = ref<number | null>(null)
	const elapsed = ref(0)
	const candidates = ref<LiveCard[]>([])
	const fetching = ref(false)
	const switching = ref(false)
	const relatedFailed = ref(false)
	const titles = { comments: '评论', related: '相关视频', save: '保存到设备' }
	type Sheet = keyof typeof titles
	const sheet = ref<Sheet | ''>('')
	const commentsOpened = ref(false)
	const commentsActive = ref(false)
	const closingComments = ref(false)
	const dragOffset = ref(0)
	let dragStart = 0
	let commentsTimer: ReturnType<typeof setTimeout> | undefined
	function beginDrag(e: { touches: ArrayLike<{ clientY: number }> }) {
		if (!e.touches.length) return
		dragStart = e.touches[0].clientY
		dragOffset.value = 0
	}
	function moveDrag(e: { touches: ArrayLike<{ clientY: number }> }) {
		if (!e.touches.length) return
		dragOffset.value = Math.max(0, e.touches[0].clientY - dragStart)
	}
	function endDrag() {
		const moved = dragOffset.value
		dragOffset.value = 0
		if (moved >= 56) close()
	}
	function cancelDrag() {
		dragOffset.value = 0
	}
	let resume = false
	let pageActive = true
	let visible = true
	let disposed = false
	let refreshed = false
	let origin = ''
	let revision = 0
	let player: UniNamespace.VideoContext | undefined
	let waitTimer: ReturnType<typeof setTimeout> | undefined

	onLoad(query => {
		origin = query?.id || ''
		const start = Math.max(0, Number(query?.t) || 0)
		void load(origin, start)
	})
	onShow(() => { pageActive = true; visible = true })
	onHide(() => { pageActive = false; hide() })
	// #ifdef H5
	function visibility() {
		if (document.hidden) hide()
		else if (pageActive) visible = true
	}
	document.addEventListener('visibilitychange', visibility)
	// #endif
	onUnload(() => {
		// #ifdef H5
		document.removeEventListener('visibilitychange', visibility)
		// #endif
		clearTimeout(commentsTimer)
		disposed = true
		revision++
		hide()
		player = undefined
	})
	onShareAppMessage(() => ({
		title: displayText(item.value?.title || '') || '视频笔记', imageUrl: poster.value || artwork + 'life/flowers.jpg',
		path: '/subpackages/ideas/note?id=' + encodeURIComponent(item.value?.id || origin)
	}))

	function clock(value: number) {
		const digits = (n: number) => String(Math.floor(n)).padStart(2,'0')
		return digits(value / 60) + ':' + digits(value % 60)
	}
	function keep(on: boolean) {
		// #ifdef MP-WEIXIN
		uni.setKeepScreenOn({ keepScreenOn: on })
		// #endif
	}
	function hide() {
		visible = resume = false
		player?.pause()
		paused()
	}
	function played() {
		clearTimeout(waitTimer)
		if (!visible || (sheet.value && sheet.value !== 'comments')) {
			player?.pause()
			return
		}
		playing.value = true
		finished.value = buffering.value = false
		keep(true)
	}
	function waiting() {
		if (!visible || (sheet.value && sheet.value !== 'comments')) return
		buffering.value = true
		clearTimeout(waitTimer)
		waitTimer = setTimeout(broken, 15000)
	}
	function paused() {
		playing.value = buffering.value = false
		clearTimeout(waitTimer)
		keep(false)
	}
	function ended() {
		paused()
		finished.value = true
	}
	function tick(event: Event | { detail: { duration: number; currentTime: number } }) {
		const media = 'detail' in event ? event.detail : event.currentTarget
		if (!media || !('currentTime' in media) || typeof media.currentTime !== 'number') return
		if ('duration' in media && typeof media.duration === 'number' && media.duration > 0) duration.value = media.duration
		if (position.value === null) elapsed.value = media.currentTime
		buffering.value = false
		clearTimeout(waitTimer)
	}
	function toggle() {
		if (playing.value) player?.pause()
		else {
			if (finished.value) player?.seek(0)
			player?.play()
		}
	}
	function seek(value: number) {
		position.value = null
		elapsed.value = Math.min(duration.value, value)
		player?.seek(elapsed.value)
	}
	function full() {
		// 微信开发者工具不一定进入原生全屏，先让同一播放器占满页面。
		// #ifdef MP-WEIXIN
		fullscreen.value = true
		// #endif
		player?.requestFullScreen({})
	}
	async function mount(next: NonNullable<typeof stream.value>, time: number, play: boolean) {
		player?.pause()
		paused()
		player = undefined
		startAt.value = elapsed.value = time
		position.value = null
		autoplay.value = play && visible
		finished.value = false
		duration.value = item.value?.video?.duration || 0
		stream.value = next
		generation.value++
		clearTimeout(commentsTimer)
		commentsActive.value = false
		closingComments.value = false
		dragOffset.value = 0
		sheet.value = ''
		loading.value = false
		await nextTick()
		// film 属于页面，按页面作用域查找；内联播放器才需要传组件实例。
		if (!disposed) player = uni.createVideoContext('film')
	}
	async function load(id: string, time = 0) {
		const current = ++revision
		if (!id) {
			loading.value = false
			failure.value = '没有找到这条视频'
			return
		}
		loading.value = true
		failure.value = ''
		try {
			const result = await note(id)
			if (disposed || current !== revision) return
			const next = preferredStream(result.note)
			if (!next) {
				failure.value = '暂无可播放视频'
				return
			}
			await install(result.note, next, time)
		} catch {
			if (!disposed && current === revision) failure.value = '视频加载失败，请稍后重试'
		} finally {
			if (!disposed && current === revision) loading.value = false
		}
	}
	async function install(n: Note, next: NonNullable<typeof stream.value>, time: number) {
		if (n.id !== item.value?.id) {
			commentsOpened.value = false
			commentsActive.value = false
			closingComments.value = false
		}
		item.value = n
		candidates.value = []
		avatar.value = ''
		await mount(next, time, true)
		if (!n.author.id || disposed) return
		void userInfo(n.author.id).then(({ user }) => {
			if (item.value?.id === n.id && user.avatar) avatar.value = mediaUrl(user.avatar)
		}).catch(() => { /* 保留昵称首字 */ })
	}
	function broken() {
		if (loading.value || disposed || !stream.value) return
		const next = item.value && lowerStream(item.value, stream.value)
		if (next) return void mount(next, elapsed.value, true)
		paused()
		stream.value = undefined
		if (refreshed) {
			failure.value = '视频暂时无法播放'
			return
		}
		refreshed = true
		void load(item.value?.id || origin, elapsed.value)
	}
	function retry() {
		refreshed = false
		void load(item.value?.id || origin, elapsed.value)
	}
	function quality() {
		const play = playing.value
		uni.showActionSheet({
			itemList: streams.value.map(s => s.quality || (s.height ? s.height + 'p' : s.format || '默认')),
			success: ({ tapIndex }) => {
				const next = streams.value[tapIndex]
				if (next !== stream.value) void mount(next, elapsed.value, play)
			}
		})
	}
	function show(panel: Sheet) {
		if (panel === 'comments') {
			clearTimeout(commentsTimer)
			closingComments.value = false
			dragOffset.value = 0
			const first = !commentsOpened.value
			commentsOpened.value = true
			sheet.value = panel
			if (first) commentsTimer = setTimeout(() => { commentsActive.value = true }, 20)
			else commentsActive.value = true
			return
		}
		resume = playing.value
		player?.pause()
		sheet.value = panel
		if (panel === 'related') void find()
	}
	function close() {
		if (sheet.value === 'comments' || commentsActive.value) {
			clearTimeout(commentsTimer)
			commentsActive.value = false
			closingComments.value = true
			dragOffset.value = 0
			sheet.value = ''
			commentsTimer = setTimeout(() => { closingComments.value = false }, 220)
			return
		}
		revision++
		sheet.value = ''
		switching.value = false
		if (resume && visible) player?.play()
		resume = false
	}
	async function find() {
		if (!item.value) return
		const id = item.value.id
		const current = ++revision
		fetching.value = true
		relatedFailed.value = false
		try {
			const result = await related(id, 12)
			if (current === revision) candidates.value = unique(result.items.filter(v => v.type === 'video' && v.id !== id))
		} catch {
			if (current === revision) relatedFailed.value = true
		} finally {
			if (current === revision) fetching.value = false
		}
	}
	async function choose(id: string) {
		if (switching.value) return
		const current = ++revision
		switching.value = true
		try {
			const result = await note(id)
			if (current !== revision) return
			const next = preferredStream(result.note)
			if (!next) {
				const modal = await uni.showModal({ title: '暂无可播放视频', content: '要打开这篇笔记吗？', confirmText: '查看笔记' })
				if (modal.confirm && current === revision) openXhs('note', id)
				return
			}
			refreshed = false
			await install(result.note, next, 0)
		} catch {
			if (current === revision) uni.showToast({ title: '切换失败，请重试', icon: 'none' })
		} finally {
			if (current === revision) switching.value = false
		}
	}
	function download(kind: 'video' | 'image', index?: number) {
		resume = false
		close()
		if (item.value) void save(item.value, kind, index)
	}
	function copy() {
		if (!item.value?.id) return
		uni.setClipboardData({
			data: 'https://www.xiaohongshu.com/explore/' + item.value.id,
			fail: () => uni.showToast({ title: '复制失败，请稍后重试', icon: 'none' })
		})
	}
	function detail() {
		if (!item.value) return
		const pages = getCurrentPages<{ options?: { id?: string } }>()
		const previous = pages[pages.length - 2]
		if (previous?.route === 'subpackages/ideas/note' && previous.options?.id === item.value.id) uni.navigateBack()
		else uni.redirectTo({ url: '/subpackages/ideas/note?id=' + encodeURIComponent(item.value.id) })
	}
	function back() {
		if (fullscreen.value) {
			player?.exitFullScreen()
			fullscreen.value = false
		} else if (sheet.value) close()
		else if (getCurrentPages().length > 1) uni.navigateBack()
		else uni.redirectTo({ url: '/subpackages/ideas/note?id=' + encodeURIComponent(item.value?.id || origin) })
	}
</script>

<style scoped>
	.player {
		--split: 46vh;
		--quiet: #71717a;
		display: flex;
		flex-direction: column;
		position: relative;
		height: 100vh;
		overflow: hidden;
		background: #101114;
		color: #fff;
	}
	.bar { flex: none; height: 44px; margin-bottom: 4px; z-index: 5; }
	.bar .creator { min-width: 0; height: 44px; gap: 9px; }
	.creator .avatar { width: 30px; height: 30px; flex: none; border: none; background: #ffffff30; font-size: 14px; }
	.creator-name { font-size: 16px; font-weight: 600; }
	.viewport { flex: 1; min-height: 0; position: relative; background: #000; }
	.film, .viewport .stage { position: absolute; inset: 0; width: 100%; height: 100%; }
	.film:not(.native) { pointer-events: none; }
	.viewport .stage { z-index: 2; }
	.immersive .bar { position: absolute; left: 0; }
	.immersive .bar .touch { filter: drop-shadow(0 1px 3px #0008); }
	.resume { width: 60px; height: 60px; border-radius: 50%; background: #11121780; pointer-events: none; }
	.wait { border-radius: 999px; background: rgba(16, 17, 22, 0.68); padding: 8px 16px; font-size: 13px; }
	.player .notice { position: absolute; top: 38%; width: 100%; padding: 0 24px; box-sizing: border-box; text-align: center; color: #f4f4f6; font-size: 15px; z-index: 4; }
	.player .notice.pending { top: 0; padding: 0; }
	.notice .failure-text { line-height: 22px; color: rgba(255, 255, 255, .92); }
	.notice .pill { margin: 22px auto 10px; width: 160px; }
	.notice .back-link { margin: 4px auto 0; padding: 0 20px; color: rgba(255, 255, 255, .82); font-size: 14px; }

	.bottom { flex: none; padding: 8px 0 env(safe-area-inset-bottom); }
	.caption-area { margin: 0 16px; }
	.headline { font-size: 17px; line-height: 24px; font-weight: 600; }
	.metadata { margin-top: 2px; gap: 12px; font-size: 12px; line-height: 18px; color: #c8c9d0; }
	.tags { white-space: pre; }
	.stamp { max-width: 46%; color: #abacb5; }
	.timeline { position: relative; display: flex; align-items: center; height: 22px; margin: 2px 16px 0; }
	.track { flex: 1; margin: 0; }
	.tooltip { position: absolute; bottom: 36px; left: 50%; transform: translateX(-50%); padding: 5px 12px; background: #101116d6; border-radius: 999px; font-size: 13px; font-variant-numeric: tabular-nums; white-space: nowrap; }
	.playback { margin: -4px 4px 0; }
	.time { font-size: 13px; color: #fffffff2; font-variant-numeric: tabular-nums; }
	.playback .quality { max-width: 23%; font-size: 12px; font-weight: 600; }
	.actions {
		padding: 0 4px;
		gap: 0;
		border-top: 1px solid #ffffff16;
	}
	.actions .action-item {
		flex: 1;
		min-width: 0;
		height: 48px;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 5px;
		font-size: 12.5px;
		line-height: 18px;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.action-item text { overflow: hidden; text-overflow: ellipsis; }
	.action-item, .playback button, .bar button { transition: transform 120ms ease, opacity 120ms ease; }
	.action-item:active:not([disabled]), .playback button:active, .bar button:active { transform: scale(.94); opacity: .7; }
	.drawer { height: 46vh; }
	.discussing .viewport { flex: none; height: calc(var(--split) - var(--top) - 48px); }
	.compact-controls { position: absolute; z-index: 5; bottom: 4px; left: 14px; right: 8px; display: flex; align-items: center; justify-content: space-between; pointer-events: none; }
	.compact-controls .touch { pointer-events: auto; background: #0006; border-radius: 50%; }
	.compact-controls .time { padding: 3px 8px; font-size: 12px; background: #0008; border-radius: 14px; }
	.discussion {
		position: absolute; z-index: 20; top: var(--split); bottom: 0; left: 0; right: 0;
		background: white; color: #18181b; border-radius: 24px 24px 0 0;
		padding: 0 20px var(--safe); display: flex; flex-direction: column;
		box-shadow: 0 -8px 28px rgba(0, 0, 0, .28);
		transform: translateY(100%);
		transition: transform 220ms cubic-bezier(.215, .61, .355, 1);
		visibility: hidden; pointer-events: none;
	}
	.discussion.open { transform: translateY(0); visibility: visible; pointer-events: auto; }
	.discussion.closing { transform: translateY(100%); visibility: visible; pointer-events: none; }
	.discussion.dragging { transition: none; }
	.discussion-head { padding: 0 0 4px; border-bottom: 1px solid var(--line); }
	.drag-handle { padding: 10px 0 6px; touch-action: none; }
	.head-row { gap: 8px; }
	.heading-drag { padding: 6px 0; touch-action: none; }
	.discussion-head .close-btn { margin-right: -8px; flex: none; }
	.close-icon { display: flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 50%; background: #f2f3f5; }
	.grip { width: 38px; height: 4px; margin: 0 auto; border-radius: 4px; background: #d6d7db; }
	.conversation { flex: 1; height: 0; min-height: 0; }
	.option.row { width: 100%; min-height: 56px; padding: 8px 0; gap: 12px; text-align: left; border-bottom: 1px solid var(--line); }
	.thumb { width: 56px; height: 68px; border-radius: 12px; }
	@media (max-height: 600px) {
		.metadata { display: none; }
	}
	@media (max-width: 350px) {
		.actions .action-item { gap: 3px; font-size: 12px; }
	}
</style>
