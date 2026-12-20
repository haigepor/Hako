<template>
	<view class="life player" :class="{ discussing: sheet === 'comments' }"
		:style="{ '--accent': theme.accent, '--top': top + 'px' }">
		<video v-if="stream && !failure" id="film" :key="generation" class="film"
			:src="mediaUrl(stream.url)" :poster="poster" :muted="muted" :controls="fullscreen"
			:autoplay="autoplay" :initial-time="startAt" :show-center-play-btn="false"
			:enable-progress-gesture="false" object-fit="contain"
			@play="played" @pause="paused" @ended="ended" @waiting="waiting"
			@timeupdate="tick" @error="broken" @fullscreenchange="fullscreen = $event.detail.fullScreen" />
		<view class="shade" />
		<view class="row bar" :style="{ top: top + 'px' }">
			<button class="center touch" hover-class="none" aria-label="返回" @click="back"><hako-icon name="back" color="white" :size="24" /></button>
			<button v-if="item?.author.id" class="row touch creator" hover-class="none" @click="openXhs('author', item.author.id)">
				<image v-if="avatar" class="avatar" :src="avatar" mode="aspectFill" @error="avatar = ''" />
				<view v-else class="avatar center">{{ initial }}</view>
				<text class="ellipsis">{{ displayText(item.author.name) }}</text>
			</button>
		</view>
		<view v-if="loading || failure" class="notice" :class="{ pending: loading }">
			<hako-skeleton v-if="loading" layout="video" label="正在加载视频" />
			<view v-else>{{ failure }}</view>
			<button hover-class="none" v-if="!loading" class="pill" @click="retry">重新加载</button>
			<button hover-class="none" v-if="!loading" class="touch" @click="back">返回</button>
		</view>
		<template v-else-if="item && stream">
			<button hover-class="none" class="stage center" :aria-label="playing ? '暂停' : '播放'" @click="toggle">
				<text v-if="buffering" class="wait">缓冲中…</text>
				<view v-else-if="!playing && (!sheet || sheet === 'comments')" class="center resume">
					<hako-icon :name="finished ? 'retry' : 'play'" color="white" :size="42" />
				</view>
			</button>
			<view v-if="sheet === 'comments'" class="compact-controls">
				<text class="time">{{ clock(elapsed) }} / {{ clock(duration) }}</text>
				<button hover-class="none" class="touch center" :aria-label="muted ? '开启声音' : '静音'" @click="muted = !muted">
					<hako-icon :name="muted ? 'muted' : 'sound'" :size="20" color="white" />
				</button>
			</view>
			<view v-else class="bottom">
				<button class="caption" aria-label="查看笔记" hover-class="none" @click="detail">
					<view class="headline">{{ displayText(item.title || body) || '视频笔记' }}</view>
					<view v-if="item.title && body && body !== item.title" class="ellipsis summary">{{ displayText(body) }}</view>
					<view v-if="item.tags.length" class="ellipsis tags">#{{ displayText(item.tags.slice(0,3).join('   #')) }}</view>
					<view class="stamp">{{ stamp }}</view>
				</button>
				<view class="timeline">
					<view v-if="position !== null" class="tooltip">{{ clock(position) }}</view>
					<slider class="track" :max="Math.ceil(duration) || 1" :value="position ?? elapsed" :disabled="!duration"
						:active-color="theme.accent" background-color="#ffffff55" :block-size="position === null ? 14 : 22"
						@changing="position = $event.detail.value" @change="seek($event.detail.value)" />
				</view>
				<view class="row playback">
					<button hover-class="none" class="touch center" :aria-label="playing ? '暂停' : '播放'" @click="toggle">
						<hako-icon :name="playing ? 'pause' : 'play'" :size="24" color="white" />
					</button>
					<text class="fill time">{{ clock(position ?? elapsed) }} / {{ clock(duration) }}</text>
					<button hover-class="none" v-if="streams.length > 1" class="touch quality" @click="quality">{{ stream.quality || '画质' }}⌄</button>
					<button hover-class="none" class="touch center" :aria-label="muted ? '开启声音' : '静音'" @click="muted = !muted">
						<hako-icon :name="muted ? 'muted' : 'sound'" :size="23" color="white" />
					</button>
					<button hover-class="none" class="touch center" aria-label="全屏" @click="full"><hako-icon name="overview" :size="22" color="white" /></button>
				</view>
				<view class="row menu">
					<button class="action-item" hover-class="none" @click="show('comments')">
						<hako-icon name="chat" color="white" :size="24" />评论 {{ item.stats?.comments ?? '' }}
					</button>
					<button class="action-item" :disabled="saving" hover-class="none" @click="show('save')">
						<hako-icon name="download" color="white" :size="24" />{{ progress || '保存' }}
					</button>
					<!-- #ifdef MP-WEIXIN -->
					<button class="action-item" open-type="share" hover-class="none"><hako-icon name="share" color="white" :size="24" />分享</button>
					<!-- #endif -->
					<!-- #ifdef H5 -->
					<button class="action-item" hover-class="none" @click="copy"><hako-icon name="share" color="white" :size="24" />分享</button>
					<!-- #endif -->
					<button class="action-item" hover-class="none" @click="show('related')">
						<hako-icon name="video" color="white" :size="24" />相关视频
					</button>
				</view>
			</view>
			<view v-if="commentsOpened" v-show="sheet === 'comments'" class="discussion">
				<view class="discussion-head" @touchstart="dragStart = $event.touches[0].clientY"
					@touchend="dismissComments($event.changedTouches[0].clientY)">
					<view class="grip" />
					<view class="between">
						<view class="heading">评论 {{ item.stats?.comments ?? '' }}</view>
						<button class="center touch" aria-label="关闭评论" hover-class="none" @click="close">
							<hako-icon name="x" :size="19" />
						</button>
					</view>
				</view>
				<scroll-view class="conversation" scroll-y :show-scrollbar="false">
					<xhs-comments :note-id="item.id" compact />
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
	import { computed, ref, nextTick, getCurrentInstance } from 'vue'
	import { onHide, onLoad, onShareAppMessage, onShow, onUnload } from '@dcloudio/uni-app'
	import { mediaUrl, note, related, userInfo, type Note, type LiveCard } from '@/api/xhs'
	import { useTheme } from '@/composables/useTheme'
	import { unique } from '@/composables/useXhsDiscovery'
	import { displayText, dateLabel, meta, openXhs, noteBody } from '@/utils/xhs'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import XhsComments from './xhs-comments.vue'
	import { preferredStream, useXhsSave } from './use-xhs-save'

	const { theme } = useTheme()
	const { saving, progress, save } = useXhsSave()
	const instance = getCurrentInstance()
	let top = 36
	// #ifdef MP-WEIXIN
	const capsule = uni.getMenuButtonBoundingClientRect()
	top = capsule.top + capsule.height / 2 - 22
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
		return n ? [dateLabel(n.publishedAt), n.ipLocation, meta({ 赞:n.stats?.likes })].filter(Boolean).join(' · ') : ''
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
	let dragStart = 0
	function dismissComments(end: number) {
		if (end - dragStart > 48) close()
	}
	let resume = false
	let visible = true
	let disposed = false
	let refreshed = false
	let origin = ''
	let revision = 0
	let player: UniNamespace.VideoContext | undefined
	let waitTimer: ReturnType<typeof setTimeout> | undefined

	onLoad(query => {
		origin = query?.id || ''
		void load(origin)
	})
	onShow(() => { visible = true })
	onHide(hide)
	// #ifdef H5
	function visibility() {
		if (document.hidden) hide()
		else visible = true
	}
	document.addEventListener('visibilitychange', visibility)
	// #endif
	onUnload(() => {
		// #ifdef H5
		document.removeEventListener('visibilitychange', visibility)
		// #endif
		disposed = true
		revision++
		hide()
		player = undefined
	})
	onShareAppMessage(() => ({
		title: displayText(item.value?.title || '') || '视频笔记', imageUrl: poster.value || artwork + 'life/flowers.jpg',
		path: '/subpackages/ideas/note?id=' + (item.value?.id || origin)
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
		sheet.value = ''
		loading.value = false
		await nextTick()
		if (!disposed) player = uni.createVideoContext('film', instance?.proxy)
	}
	async function load(id: string, time = 0) {
		loading.value = true
		failure.value = ''
		try {
			const result = await note(id)
			if (disposed) return
			const next = preferredStream(result.note)
			if (!next) {
				failure.value = '暂无可播放视频'
				return
			}
			await install(result.note, next, time)
		} catch {
			failure.value = '视频加载失败，请稍后重试'
		} finally {
			loading.value = false
		}
	}
	async function install(n: Note, next: NonNullable<typeof stream.value>, time: number) {
		if (n.id !== item.value?.id) commentsOpened.value = false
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
		if (loading.value || disposed) return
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
			commentsOpened.value = true
			sheet.value = panel
			return
		}
		resume = playing.value
		player?.pause()
		sheet.value = panel
		if (panel === 'related') void find()
	}
	function close() {
		if (sheet.value === 'comments') {
			sheet.value = ''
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
				const result = await uni.showModal({ title: '暂无可播放视频', content: '要打开这篇笔记吗？', confirmText: '查看笔记' })
				if (result.confirm && current === revision) openXhs('note', id)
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
		uni.setClipboardData({ data: 'https://www.xiaohongshu.com/explore/' + item.value?.id })
	}
	function detail() {
		if (!item.value) return
		if (item.value.id === origin && getCurrentPages().length > 1) uni.navigateBack()
		else uni.redirectTo({ url: '/subpackages/ideas/note?id=' + item.value.id })
	}
	function back() {
		if (fullscreen.value) player?.exitFullScreen()
		else if (sheet.value) close()
		else if (getCurrentPages().length > 1) uni.navigateBack()
		else uni.redirectTo({ url: '/subpackages/ideas/note?id=' + encodeURIComponent(item.value?.id || origin) })
	}
</script>

<style scoped>
	.player { position: relative; height: 100vh; overflow: hidden; background: #090a0c; color: white; --quiet: #71717a; }
	.film,.shade { position: absolute; inset: 0; width: 100%; height: 100%; }
	.shade { background: linear-gradient(#0008,transparent 24%,transparent 48%,#060709c9 74%,#060709fa 90%); pointer-events: none; }
	.bar { position: absolute; left: 4px; right: 112px; gap: 8px; z-index: 2; }
	.bar .creator { gap: 8px; min-width: 0; font-weight: 600; }
	.creator .avatar { width: 32px; height: 32px; flex: none; border: none; background: #ffffff30; }
	.player .stage { position: absolute; inset: 0; width: 100%; height: 100%; }
	.resume { margin-bottom: 15vh; width: 84px; height: 84px; border-radius: 50%; border: 1px solid #ffffff50; background: #12151b66; backdrop-filter: blur(12px); }
	.wait { border-radius: 24px; background: #0009; padding: 10px 18px; }
	.notice.pending { top: 0; }
	.notice { position: absolute; top: 40%; width: 100%; text-align: center; }
	.notice .pill { margin: 24px auto 8px; width: 160px; }
	.bottom { position: absolute; bottom: 0; left: 0; right: 0; }
	.bottom .caption { width: 100%; padding: 0 20px; text-align: left; box-sizing: border-box; text-shadow: 0 1px 6px #0008; }
	.headline { font-size: 21px; font-weight: 700; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.summary,.tags { margin-top: 6px; font-size: 14px; }
	.stamp { margin-top: 6px; font-size: 13px; color: #fffd; }
	.timeline { position: relative; display: flex; align-items: center; height: 44px; margin: 0 18px; }
	.track { flex: 1; margin: 0; }
	.tooltip { position: absolute; bottom: 42px; left: 50%; transform: translateX(-50%); padding: 4px 10px; background: #080808dc; border-radius: 14px; font-size: 13px; }
	.playback { margin: -12px 8px 6px; }
	.time { font-size: 13px; font-variant-numeric: tabular-nums; }
	.quality.touch { font-size: 13px; padding: 0 8px; }
	.menu { padding: 10px 4px var(--safe); background: #111215f2; border-top: 1px solid #ffffff20; }
	.menu .action-item { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: 13px; min-height: 48px; }
	.drawer { height: 46vh; }
	.player { --split: 46vh; }
	.film,.stage { transition: height 220ms ease, top 220ms ease; }
	.discussing .film,.discussing .stage { top: calc(var(--top) + 44px); height: calc(var(--split) - var(--top) - 44px); bottom: auto; }
	.discussing .shade { display: none; }
	.discussing .resume { margin: 0; width: 58px; height: 58px; }
	.compact-controls { position: absolute; top: calc(var(--split) - 48px); left: 14px; right: 8px; display: flex; align-items: center; justify-content: space-between; pointer-events: none; }
	.compact-controls .touch { pointer-events: auto; background: #0006; border-radius: 50%; }
	.compact-controls .time { padding: 3px 8px; font-size: 12px; background: #0008; border-radius: 14px; }
	.discussion { position: absolute; top: var(--split); bottom: 0; left: 0; right: 0; background: white; color: #18181b; border-radius: 24px 24px 0 0; padding: 0 20px var(--safe); display: flex; flex-direction: column; animation: reveal 220ms ease; }
	.discussion-head { padding-top: 10px; border-bottom: 1px solid var(--line); }
	.discussion-head .touch { margin-right: -10px; }
	.grip { width: 36px; height: 4px; margin: auto; border-radius: 4px; background: #d6d7db; }
	.conversation { flex: 1; height: 0; min-height: 0; }
	@keyframes reveal { from { transform: translateY(100%); } to { transform: translateY(0); } }
	.option.row { width: 100%; min-height: 56px; padding: 8px 0; gap: 12px; text-align: left; border-bottom: 1px solid var(--line); }
	.thumb { width: 56px; height: 68px; border-radius: 12px; }
	@media (max-height: 600px) { .summary,.tags,.stamp { display: none; } }
</style>
