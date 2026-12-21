<template>
	<view class="album" :class="{ theater: fullscreen, cinema: showFilm }" :style="{ height, '--bar': bar + 'px' }">
		<!-- 单视频不经过轮播手势层。多图笔记用透明首屏接收横滑，控件独立于 swiper。 -->
		<video v-if="showFilm" :key="video" id="inline-film" class="inline-video" :src="video" :poster="slides[0].src"
			:autoplay="visible && !userPaused" loop :muted="muted" :initial-time="startAt" object-fit="contain"
			:controls="false" :show-center-play-btn="false" :enable-progress-gesture="false"
			@play="onVideoPlay" @pause="onVideoPause" @timeupdate="onVideoTime"
			@error="onVideoError" @rendererror="onVideoError" />
		<swiper v-if="!inactive && (!showFilm || slides.length > 1)" class="gallery" :current="current" :duration="180"
			@transition="stop" @change="changed($event.detail.current, $event.detail.source)">
			<swiper-item v-for="(photo,i) in slides" :key="i">
				<view v-if="showFilm && !i" class="frame" @tap.stop="toggleVideo" />
				<!-- 普通图集 / 实况图 / GIF / 视频降级封面 -->
				<view v-else-if="visible && Math.abs(i - current) <= 1"
					class="frame" role="button" :aria-label="video && !i ? '进入视频详情' : '第 ' + (i+1) + ' 张图'"
					@touchstart="begin" @longpress="hold" @touchend="release" @touchcancel="stop" @click="tap(i)">
					<movable-area v-if="fullscreen && photo.src" class="bounds" scale-area>
						<movable-view class="bounds" scale :scale-min="1" :scale-max="4"
							:direction="zoomed ? 'all' : 'none'" @scale="zoomed = $event.detail.scale > 1.01">
							<hako-photo eager :src="photo.src" mode="aspectFit" />
						</movable-view>
					</movable-area>
					<hako-photo v-else-if="photo.src" eager :src="photo.src" :mode="video && !i ? 'aspectFill' : 'aspectFit'" />
					<button v-else-if="photo.failed" class="retry" @click.stop="emit('retry', i)">重新加载图片</button>
					<text v-else class="loading">正在加载…</text>
					<video v-if="playing && i === current && photo.motion" :key="photo.motion" class="motion"
						:class="{ ready }" :src="photo.motion" autoplay :muted="muted" object-fit="contain"
						:controls="false" :show-center-play-btn="false" :enable-progress-gesture="false"
						@timeupdate="ready = true" @ended="stop" @error="broken" @rendererror="broken" />
					<!-- 仅当内联播放降级为静态封面时，居中只展示单一枚液态玻璃播放键 -->
					<view v-if="video && !i && !fullscreen && videoBroken" class="center-play fallback-play center">
						<view class="liquid-play center">
							<hako-icon name="play" color="#ffffff" :size="26" />
						</view>
					</view>
				</view>
			</swiper-item>
		</swiper>

		<template v-if="showFilm">
			<view class="center-play center" :class="{ 'swipe-through': slides.length > 1 }"
				role="button" :aria-label="videoPlaying ? '暂停视频' : '播放视频'" @tap.stop="toggleVideo">
				<view v-if="!videoPlaying" class="liquid-play center">
					<hako-icon name="play" color="#ffffff" :size="26" />
				</view>
			</view>
			<view class="progress-hit" role="button" aria-label="显示视频控制栏" @tap.stop="revealControls">
				<view class="video-progress"><view class="video-progress-fill" :style="{ width: progress + '%' }" /></view>
			</view>
			<view class="video-footer between" :class="{ revealed: controlsVisible }" :aria-hidden="!controlsVisible">
				<text class="video-clock">{{ clockLabel }}</text>
				<view class="row video-actions">
					<button class="center video-ctrl" hover-class="none" :aria-label="muted ? '打开声音' : '静音'" @tap.stop="toggleSound">
						<hako-icon :name="muted ? 'muted' : 'sound'" color="#ffffff" :size="21" />
					</button>
					<button class="center video-ctrl expand-video" hover-class="none" aria-label="放大进入视频详情页" @tap.stop="enterVideo">
						<hako-icon name="fullScreen" color="#ffffff" :size="20" />
					</button>
				</view>
			</view>
		</template>
		<button v-if="fullscreen" class="center exit" hover-class="none" aria-label="关闭预览" @click="emit('close')">
			<view class="glass-circle center"><hako-icon name="x" color="#ffffff" :size="20" /></view>
		</button>

		<button v-if="!inlineVideo && active?.motion" class="live row" hover-class="none" aria-label="实况，点击播放或长按照片"
			@click.stop="toggle">
			<view class="live-pill row" :class="{ active: playing }">
				<view class="lens-wrap center" :class="{ pulsing: playing && ready, loading: playing && !ready }">
					<view class="lens-outer" />
					<view class="lens-core" />
				</view>
				<text class="live-label">{{ playing ? (ready ? '实况中' : '缓冲中') : 'LIVE' }}</text>
			</view>
		</button>

		<view v-else-if="!inlineVideo && active?.animation" class="gif-badge row">
			<view class="eq row" aria-hidden="true">
				<view class="eq-bar b1" />
				<view class="eq-bar b2" />
				<view class="eq-bar b3" />
			</view>
			<text class="gif-label">{{ active.animation === 'gif' ? 'GIF' : '动图' }}</text>
		</view>

		<view v-if="!inlineVideo && active?.motion && !playing && !fullscreen" class="live-hint">
			<text>轻点 LIVE 或长按播放实况</text>
		</view>

		<button v-if="!inlineVideo && active?.motion" class="audio center" hover-class="none" :aria-label="muted ? '打开原声' : '静音'" @click.stop="muted = !muted">
			<view class="glass-circle center">
				<hako-icon :name="muted ? 'muted' : 'sound'" color="#ffffff" :size="17" />
			</view>
		</button>

		<view v-if="slides.length > 1" class="counter">{{ current + 1 }} / {{ slides.length }}</view>

		<view v-if="slides.length > 1 && !inlineVideo" class="dots center">
			<view v-for="i in indicators" :key="i" class="dot" :class="{ active: i === current }" />
		</view>
	</view>
</template>
<script setup lang="ts">
	import { computed, getCurrentInstance, nextTick, onMounted, onUnmounted, ref, watch, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	type Photo = { src: string; width: number | null; height: number | null; motion?: string; animation?: string; failed?: boolean }
	const props = defineProps({
		photos: { type: Array as PropType<Photo[]>, required: true },
		index: { type: Number, default: 0 },
		managed: Boolean, fullscreen: Boolean, inactive: Boolean,
		video: { type: String, default: '' },
		videoRatio: { type: Number, default: 0 },
		videoDuration: { type: Number, default: 0 }
	})
	const emit = defineEmits<{ play: [number]; 'stream-error': []; slide: [number]; expand: []; close: []; retry: [number]; prepare: [] }>()
	const current = ref(props.index)
	const slides = computed<Photo[]>(() =>
		props.photos.length ? props.photos : props.video ? [{ src: '', width: 3, height: 4 }] : []
	)
	const active = computed(() => slides.value[current.value])
	const inlineVideo = computed(() => !!props.video && !props.fullscreen && current.value === 0)

	// LIVE 实况播放状态
	const playing = ref(false)
	const ready = ref(false)
	const muted = ref(true)
	const visible = ref(true)

	// 内联视频播放状态
	const videoPlaying = ref(false)
	const videoBroken = ref(false)
	const videoElapsed = ref(0)
	const videoTotal = ref(props.videoDuration || 0)
	const showFilm = computed(() => inlineVideo.value && !props.inactive && !videoBroken.value)
	const progress = computed(() => videoTotal.value > 0 ? Math.min(100, 100 * videoElapsed.value / videoTotal.value) : 0)
	const startAt = ref(0)
	const userPaused = ref(false)
	const controlsVisible = ref(false)
	let hideTimer: ReturnType<typeof setTimeout> | undefined
	let videoCtx: UniNamespace.VideoContext | undefined

	const owner = getCurrentInstance()?.proxy
	let observer: UniNamespace.IntersectionObserver | undefined

	function ensureVideoCtx() {
		if (!videoCtx && owner) videoCtx = uni.createVideoContext('inline-film', owner)
		return videoCtx
	}

	function formatClock(sec: number) {
		const s = Math.max(0, Math.floor(sec))
		return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
	}

	const clockLabel = computed(() => {
		const total = videoTotal.value || props.videoDuration
		if (!total) return ''
		return formatClock(videoElapsed.value) + ' / ' + formatClock(total)
	})

	onMounted(() => {
		if (props.fullscreen) return
		if (!props.managed && !props.video) return
		observer = uni.createIntersectionObserver(owner, { nativeMode: true })
		observer.relativeToViewport().observe('.album', result => {
			visible.value = result.intersectionRatio > 0
			if (!visible.value) {
				stop()
				hideControls()
				videoCtx?.pause()
			} else if (showFilm.value && !userPaused.value) {
				ensureVideoCtx()?.play()
			}
		})
	})
	onUnmounted(() => {
		observer?.disconnect()
		videoCtx?.pause()
		clearTimeout(hideTimer)
	})

	const zoomed = ref(false)
	let held = false
	let bar = 12
	// #ifdef MP-WEIXIN
	bar = uni.getMenuButtonBoundingClientRect().top - 6
	// #endif

	watch(() => props.index, i => { current.value = i })
	watch(() => props.videoDuration, d => { if (d > 0 && !videoTotal.value) videoTotal.value = d })
	watch(() => props.video, () => {
		videoCtx = undefined
		startAt.value = videoBroken.value ? videoElapsed.value : 0
		videoBroken.value = false
		videoElapsed.value = startAt.value
		videoTotal.value = props.videoDuration || 0
		userPaused.value = false
		hideControls()
	})
	watch([() => props.inactive, () => active.value?.motion], stop)
	// 切图或进入沉浸页会卸载 video，不能复用上一个节点的上下文。
	watch(showFilm, mounted => {
		if (mounted) {
			void nextTick(() => {
				if (showFilm.value) ensureVideoCtx()
			})
		} else {
			startAt.value = videoElapsed.value
			hideControls()
			videoCtx?.pause()
			videoCtx = undefined
			videoPlaying.value = false
		}
	}, { immediate: true })
	watch(() => slides.value.length, len => {
		if (current.value >= len) current.value = Math.max(0, len - 1)
	})

	const ratio = computed(() => {
		if (inlineVideo.value && props.videoRatio > 0) return props.videoRatio
		const photo = slides.value[current.value]
		return photo?.width && photo.height ? photo.height / photo.width : 1.25
	})
	const height = computed(() => {
		if (props.fullscreen) return '100vh'
		const limit = inlineVideo.value ? '76vh' : '58vh'
		return `min(${ratio.value * 100}vw, ${ratio.value * 480}px, ${limit})`
	})
	const indicators = computed(() => {
		const start = Math.max(0, Math.min(current.value - 3, slides.value.length - 7))
		return slides.value.slice(start, start + 7).map((_,i) => start + i)
	})

	function hideControls() {
		clearTimeout(hideTimer)
		controlsVisible.value = false
	}
	function revealControls() {
		clearTimeout(hideTimer)
		controlsVisible.value = true
		if (videoPlaying.value) hideTimer = setTimeout(hideControls, 2500)
	}
	function onVideoPlay() {
		if (!showFilm.value || !visible.value || userPaused.value) {
			videoCtx?.pause()
			return
		}
		videoPlaying.value = true
		if (controlsVisible.value) revealControls()
	}
	function onVideoPause() {
		videoPlaying.value = false
		if (showFilm.value && visible.value && userPaused.value) revealControls()
	}
	function onVideoTime(event: Event | { detail: { duration: number; currentTime: number } }) {
		const media = 'detail' in event ? event.detail : event.currentTarget
		if (!media || !('currentTime' in media) || typeof media.currentTime !== 'number') return
		videoElapsed.value = media.currentTime
		if ('duration' in media && typeof media.duration === 'number' && media.duration > 0) videoTotal.value = media.duration
	}
	function onVideoError() {
		if (!showFilm.value) return
		videoBroken.value = true
		videoPlaying.value = false
		emit('stream-error')
	}
	function toggleVideo() {
		userPaused.value = videoPlaying.value
		revealControls()
		if (userPaused.value) ensureVideoCtx()?.pause()
		else ensureVideoCtx()?.play()
	}
	function toggleSound() {
		muted.value = !muted.value
		revealControls()
	}
	function enterVideo() {
		hideControls()
		ensureVideoCtx()?.pause()
		emit('play', Math.floor(videoElapsed.value))
	}

	// 只有手势能切图。恢复详情位置时微信还会为 current 的程序化更新触发 change。
	function changed(index: number, source: string) {
		if (props.inactive || index === current.value || source !== 'touch') return
		stop()
		zoomed.value = false
		current.value = index
		emit('slide', index)
	}
	function begin(event: TouchEvent) {
		if (props.managed && !props.fullscreen) emit('prepare')
		held = event.touches.length > 1
		if (held) stop()
	}
	function hold() {
		if (held || zoomed.value || !active.value?.motion) return
		held = true
		playing.value = true
	}
	function release() {
		if (held) stop()
	}
	function toggle() {
		if (playing.value) stop()
		else playing.value = true
	}
	function stop() {
		playing.value = false
		ready.value = false
	}
	function broken() {
		if (!playing.value) return
		stop()
		uni.showToast({ title: '实况暂不可用，请刷新笔记', icon: 'none' })
	}
	// 取消微信原生 uni.previewImage 的放大弹窗动画，统一走无缩放动画的干净全屏看图。
	function tap(i: number) {
		if (held || zoomed.value) return
		stop()
		if (props.fullscreen) emit('close')
		else if (props.video && !i) emit('play', 0)
		else emit('expand')
	}
</script>
<style scoped>
	.album { position: relative; width: 100%; }
	.gallery { overflow: hidden; width: 100%; height: 100%; background: #f6f7fa; }
	.cinema { overflow: hidden; background: #0e1014; }
	.cinema .gallery { background: transparent; }
	.gallery .frame, .bounds { position: relative; overflow: hidden; height: 100%; width: 100%; }
	.frame { display: block; user-select: none; }
	.loading, .retry { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); font-size: 14px; color: #87878f; padding: 12px; }
	.theater { position: fixed; inset: 0; z-index: 80; }
	.theater, .theater .gallery { background: #000000; }
	.motion { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; pointer-events: none; transition: opacity 160ms ease; }
	.motion.ready { opacity: 1; }

	.inline-video { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
	.center-play { position: absolute; inset: 0; z-index: 4; }
	.swipe-through, .fallback-play, .liquid-play { pointer-events: none; }
	.liquid-play {
		width: 56px;
		height: 56px;
		border-radius: 50%;
		padding-left: 3px;
		box-sizing: border-box;
		background: rgba(14, 16, 22, .48);
		border: 1px solid rgba(255, 255, 255, .34);
		-webkit-backdrop-filter: blur(12px);
		backdrop-filter: blur(12px);
	}
	.video-footer {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 5;
		padding: 36px 8px 6px 16px;
		background: linear-gradient(transparent, rgba(0, 0, 0, .62));
		pointer-events: none;
		visibility: hidden;
		opacity: 0;
		transform: translateY(16px);
		transition: transform 200ms ease, opacity 160ms ease, visibility 0s 200ms;
	}
	.video-footer.revealed {
		visibility: visible;
		opacity: 1;
		transform: translateY(0);
		transition: transform 240ms cubic-bezier(.2,.8,.2,1), opacity 180ms ease;
	}
	.video-clock { color: white; font-size: 13px; font-variant-numeric: tabular-nums; text-shadow: 0 1px 4px #0006; }
	.revealed .video-actions { pointer-events: auto; }
	.video-actions .video-ctrl { width: 44px; height: 44px; border-radius: 50%; }
	.video-ctrl:active { background: #ffffff24; transform: scale(.94); }
	.progress-hit { position: absolute; bottom: 0; left: 0; right: 0; height: 44px; z-index: 4; }
	.video-progress { position: absolute; bottom: 0; left: 0; right: 0; height: 3px; background: #90909566; pointer-events: none; }
	.video-progress-fill { height: 100%; background: var(--accent); }

	.live, .gif-badge, .audio, .exit { position: absolute; color: #ffffff; }
	.exit, .audio, .live { min-width: 44px; height: 44px; }
	.exit { top: var(--bar); left: 10px; }
	.glass-circle {
		width: 32px;
		height: 32px;
		border-radius: 50%;
		background: rgba(16, 17, 22, 0.46);
		border: 1px solid rgba(255, 255, 255, 0.24);
		-webkit-backdrop-filter: blur(12px);
		backdrop-filter: blur(12px);
	}

	.live { left: 12px; top: 4px; }
	.live-pill {
		height: 28px;
		padding: 0 11px 0 8px;
		border-radius: 999px;
		gap: 6px;
		background: rgba(16, 17, 22, 0.54);
		border: 1px solid rgba(255, 255, 255, 0.24);
		-webkit-backdrop-filter: blur(12px);
		backdrop-filter: blur(12px);
		box-sizing: border-box;
	}
	.live-pill.active {
		background: rgba(16, 17, 22, 0.72);
		border-color: rgba(255, 216, 77, 0.55);
	}
	.lens-wrap { position: relative; width: 15px; height: 15px; flex: none; }
	.lens-outer {
		position: absolute;
		inset: 0;
		border-radius: 50%;
		border: 1.5px dashed rgba(255, 255, 255, 0.9);
		box-sizing: border-box;
	}
	.lens-core {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		border: 1.5px solid #ffffff;
		box-sizing: border-box;
	}
	.lens-wrap.pulsing .lens-outer { border-color: #ffd84d; animation: live-spin 2.4s linear infinite; }
	.lens-wrap.pulsing .lens-core { border-color: #ffd84d; background: #ffd84d; }
	.lens-wrap.loading .lens-outer { border-color: #ffffff; animation: live-spin 1s linear infinite; }
	@keyframes live-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
	.live-label { font-size: 11.5px; font-weight: 700; letter-spacing: 0.04em; line-height: 1; }

	.gif-badge {
		top: 12px;
		left: 12px;
		height: 26px;
		padding: 0 10px 0 8px;
		border-radius: 999px;
		gap: 6px;
		background: rgba(16, 17, 22, 0.54);
		border: 1px solid rgba(255, 255, 255, 0.24);
		-webkit-backdrop-filter: blur(12px);
		backdrop-filter: blur(12px);
		pointer-events: none;
		box-sizing: border-box;
	}
	.eq { gap: 2px; height: 11px; align-items: flex-end; }
	.eq-bar { width: 2px; border-radius: 2px; background: #ffffff; }
	.eq-bar.b1 { height: 6px; animation: gif-eq 1.1s ease-in-out infinite; }
	.eq-bar.b2 { height: 10px; animation: gif-eq 1.1s ease-in-out 0.18s infinite; }
	.eq-bar.b3 { height: 7px; animation: gif-eq 1.1s ease-in-out 0.36s infinite; }
	@keyframes gif-eq { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
	.gif-label { font-size: 11.5px; font-weight: 700; letter-spacing: 0.05em; line-height: 1; }

	.live-hint {
		position: absolute;
		left: 12px;
		bottom: 36px;
		padding: 5px 10px;
		border-radius: 999px;
		background: rgba(16, 17, 22, 0.48);
		border: 1px solid rgba(255, 255, 255, 0.16);
		-webkit-backdrop-filter: blur(10px);
		backdrop-filter: blur(10px);
		color: rgba(255, 255, 255, 0.92);
		font-size: 11px;
		line-height: 1;
		pointer-events: none;
	}

	.audio { bottom: 6px; right: 6px; }

	.theater .live, .theater .gif-badge, .theater .audio { top: auto; bottom: calc(18px + env(safe-area-inset-bottom)); }
	.theater .counter { top: calc(var(--bar) + 8px); left: 50%; right: auto; transform: translateX(-50%); }
	.theater .dots { bottom: calc(30px + env(safe-area-inset-bottom)); }

	.counter {
		position: absolute;
		top: 12px;
		right: 12px;
		border-radius: 999px;
		background: rgba(16, 17, 22, 0.54);
		border: 1px solid rgba(255, 255, 255, 0.2);
		color: #ffffff;
		-webkit-backdrop-filter: blur(12px);
		backdrop-filter: blur(12px);
		font-size: 11.5px;
		font-weight: 600;
		padding: 4px 10px;
		pointer-events: none;
		font-variant-numeric: tabular-nums;
	}
	.dots {
		position: absolute;
		bottom: 12px;
		left: 50%;
		transform: translateX(-50%);
		gap: 4px;
		background: rgba(16, 17, 22, 0.36);
		padding: 4px 8px;
		border-radius: 999px;
		pointer-events: none;
	}
	.dot { height: 5px; width: 5px; background: rgba(255, 255, 255, 0.5); border-radius: 999px; }
	.dot.active { background: #ffffff; width: 13px; }
</style>
