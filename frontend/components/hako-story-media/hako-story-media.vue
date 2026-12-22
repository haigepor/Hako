<template>
	<view v-if="current" class="viewer">
		<view class="center top" :style="{ marginTop: top + 'px' }">
			<button class="center close" aria-label="关闭预览" hover-class="none" @click="emit('close')">
				<hako-icon name="x" color="#fff" :size="24" />
			</button>
			<text>{{ index + 1 }} / {{ items.length }}</text>
		</view>
		<swiper class="stage" :current="index" :duration="220" @change="index = $event.detail.current">
			<swiper-item v-for="(file,i) in items" :key="file.src">
				<view v-if="file.kind === 'image'" class="frame" @click="emit('close')">
					<hako-photo v-if="Math.abs(i - index) <= 1" eager :src="i === index ? file.src : file.thumb || file.src" mode="aspectFit" />
				</view>
				<video v-else-if="i === index && video && !failure" class="frame" :src="video"
					controls object-fit="contain" :autoplay="true" :duration="file.durationMs / 1000"
					@error="failure = '播放失败，请重试'" />
				<view v-else class="frame">
					<hako-photo v-if="file.thumb && Math.abs(i - index) <= 1" eager :src="file.thumb" mode="aspectFit" />
					<view v-if="i === index" class="status center" :class="{ dim: loading || failure }">
						<button v-if="!loading && !failure" class="center play" aria-label="播放视频" @click="loadVideo">
							<hako-icon name="play" color="#fff" :size="30" />
						</button>
						<text v-else>{{ failure || '正在加载视频…' }}</text>
						<button hover-class="none" v-if="failure" class="center retry" @click="loadVideo">
							<hako-icon name="retry" color="#fff" :size="17" />重新加载
						</button>
					</view>
				</view>
			</swiper-item>
		</swiper>
		<scroll-view v-if="items.length > 1" class="strip" scroll-x :scroll-into-view="'frame-' + index" scroll-with-animation>
			<view class="film">
				<button hover-class="none" v-for="(file,i) in items" :id="'frame-' + i" :key="file.src" class="shot"
					:class="{ active: i === index }" :aria-label="'查看第 ' + (i + 1) + ' 项'" @click="index = i">
					<view class="tile">
						<hako-photo v-if="file.thumb || file.kind === 'image'" :src="file.thumb || file.src" />
						<view v-if="file.kind === 'video'" class="clock center">
							<hako-icon name="play" color="#fff" :size="12" />{{ duration(file.durationMs) }}
						</view>
					</view>
				</button>
			</view>
		</scroll-view>
		<view v-if="view && story" class="row byline">
			<image class="portrait" :src="view.author.avatar || (view.mine ? dinner.avatar : space.partnerAvatar)" mode="aspectFill" />
			<view class="fill">
				<view class="row caption">
					<text class="ellipsis name">{{ view.author.name }}</text>
					<text class="time">{{ beijingDate(view === story.views[0] ? story.occurredAt : view.createdAt) }}</text>
				</view>
				<view v-if="story.location" class="row place"><hako-icon name="pin" color="#ddd" :size="14" /><text class="ellipsis">{{ story.location }}</text></view>
			</view>
		</view>
		<view v-else-if="album" class="row byline">
			<button v-if="storyFailed" class="touch" hover-class="none" @click="emit('retry')">记录加载失败，点击重试</button>
			<view v-else class="byline-placeholder" aria-label="正在读取记录" />
		</view>
		<view class="row toolbar">
			<template v-if="story || album">
				<button v-if="!inDetail" class="tool" :class="{ disabled: !view }" :disabled="!view" hover-class="none" @click="openStory"><hako-icon name="book" color="#fff" :size="23" />查看记录</button>
				<button class="tool media-tool" :class="{ marked: favorite && view, disabled: marking || !view }" :disabled="marking || !view" hover-class="none" @click="toggleFavorite">
					<hako-icon :name="favorite ? 'bookmarkOn' : 'bookmark'" :color="favorite ? '#ffda7e' : '#fff'" :size="23" />
					{{ favorite ? '已收藏' : '收藏记录' }}
				</button>
			</template>
			<button v-if="current.kind === 'image'" class="tool media-tool" :class="{ disabled: loading || saving }" hover-class="none" :disabled="loading || saving" @click="previewOriginal">
				<view v-if="loading" class="saving-ring" aria-hidden="true" />
				<hako-icon v-else name="search" color="#fff" :size="23" />
				{{ loading ? '加载中' : '查看原图' }}
			</button>
			<button class="tool media-tool" :class="{ disabled: saving || loading }" hover-class="none" :disabled="saving || loading" @click="save">
				<view v-if="saving" class="saving-ring" aria-hidden="true" />
				<hako-icon v-else name="download" color="#fff" :size="23" />
				{{ saving ? '保存中' : current.kind === 'video' ? '保存视频' : '高清保存' }}
			</button>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { computed, onUnmounted, ref, watch, type PropType } from 'vue'
	import { mediaGeneration } from '@/api/images'
	import { fullMedia, saveMedia, type StoryMedia } from '@/api/record-media'
	import { beijingDate, markStory, type Story } from '@/api/records'
	import { showError } from '@/api/validation'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { useDinner } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'

	const props = defineProps({
		items: { type: Array as PropType<StoryMedia[]>, required: true },
		start: { type: Number, required: true },
		story: Object as PropType<Story>,
		album: Boolean,
		storyFailed: Boolean,
		inDetail: Boolean
	})
	const emit = defineEmits<{ close: []; retry: []; selectMedia: [id: string]; favorite: [id: string, favorite: boolean] }>()
	const dinner = useDinner()
	const space = useSpace()
	const index = ref(props.start)
	const current = computed(() => props.items[index.value])
	const view = computed(() => props.story?.views.find(v => v.photos.some(file => file.id === current.value?.id)))
	const video = ref('')
	const loading = ref(false)
	let original = ''
	const failure = ref('')
	const saving = ref(false)
	const marking = ref(false)
	const favorite = ref(!!props.story?.favorite)
	let top = 12
	// #ifdef MP-WEIXIN
	const capsule = uni.getMenuButtonBoundingClientRect()
	top = capsule.top + capsule.height / 2 - 22
	// #endif

	function duration(ms: number) {
		const sec = Math.ceil(ms / 1000)
		return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2,'0')
	}

	let revision = 0
	async function previewOriginal() {
		if (loading.value || saving.value) return
		const request = revision
		loading.value = true
		try {
			const path = await fullMedia(current.value, original)
			if (request !== revision) return
			original = path
			await uni.previewImage({ urls: [path] })
		} catch (error) {
			if (request === revision) showError(error)
		} finally {
			if (request === revision) loading.value = false
		}
	}

	async function loadVideo() {
		if (loading.value || saving.value) return
		const request = revision
		loading.value = true
		failure.value = ''
		video.value = ''
		try {
			const path = await fullMedia(current.value, '')
			if (revision === request) video.value = path
		} catch (error) {
			if (revision === request) failure.value = error instanceof Error ? error.message : '视频加载失败'
		} finally {
			if (request === revision) loading.value = false
		}
	}
	watch(() => props.items, (next, prior) => {
		const retained = next.findIndex(item => item.src === prior[index.value]?.src)
		if (retained < 0) {
			emit('close')
			uni.showToast({ title: '这项内容已移除', icon: 'none' })
			return
		}
		index.value = retained
	})
	watch(() => current.value?.src, () => {
		if (current.value?.id) emit('selectMedia', current.value.id)
		revision++
		original = ''
		video.value = ''
		failure.value = ''
		loading.value = false
	})
	watch(mediaGeneration, () => {
		revision++
		video.value = ''
		emit('close')
	})
	let closed = false
	onUnmounted(() => { closed = true; revision++ })
	watch(() => props.story?.favorite, value => { favorite.value = !!value })

	function openStory() {
		if (!props.story) return
		const target = encodeURIComponent(props.story.id)
		const focus = view.value && view.value !== props.story.views[0]
			? '&photoId=' + encodeURIComponent(current.value.id) : ''
		uni.navigateTo({
			url: '/subpackages/kitchen/record?record=' + target + focus,
			success: () => emit('close'),
			fail: () => uni.showToast({ title: '无法打开记录，请重试', icon: 'none' })
		})
	}
	async function toggleFavorite() {
		if (marking.value || !props.story) return
		const id = props.story.id
		const scope = dinner.scope
		marking.value = true
		try {
			const result = await markStory(scope,id,{ favorite: !favorite.value })
			if (closed || scope !== dinner.scope) return
			if (props.story?.id === id) favorite.value = result.favorite
			emit('favorite',id,result.favorite)
		} catch (error) {
			showError(error)
		} finally {
			marking.value = false
		}
	}
	async function save() {
		if (saving.value || loading.value) return
		saving.value = true
		try {
			const item = current.value
			const request = revision
			const available = () => !closed && revision === request && current.value?.src === item.src
			if (await saveMedia(item, available, item.kind === 'video' ? video.value : original)) uni.showToast({ title: '已保存到相册', icon: 'success' })
		} catch (error) {
			showError(error)
		} finally {
			saving.value = false
		}
	}
</script>

<style scoped>
	.viewer { position: fixed; inset: 0; z-index: 80; display: flex; flex-direction: column; background: #08090b; color: #fff; padding-bottom: max(12px, env(safe-area-inset-bottom)); font-variant-numeric: tabular-nums; }
	.top { position: relative; flex: none; height: 44px; font-size: 16px; font-weight: 600; }
	.top .close { position: absolute; left: 8px; width: 44px; height: 44px; }
	.stage { flex: 1; min-height: 0; width: 100%; margin: 8px 0; overflow: hidden; }
	.frame { position: relative; width: 100%; height: 100%; }
	.status { position: absolute; inset: 0; flex-direction: column; gap: 12px; }
	.status.dim { background: #0009; }
	.status .play { width: 68px; height: 68px; border-radius: 50%; background: #0008; border: 1px solid #ffffff80; }
	.status .retry { min-height: 44px; gap: 8px; border-radius: 24px; padding: 0 20px; background: #ffffff26; }
	.strip { flex: none; width: 100%; height: 56px; white-space: nowrap; }
	.film { display: inline-flex; min-width: 100%; justify-content: center; padding: 0 12px; box-sizing: border-box; }
	.strip .shot { flex: none; margin: 2px; padding: 2px; border-radius: 10px; border: 2px solid transparent; opacity: .7; }
	.strip .active { border-color: white; opacity: 1; }
	.tile { border-radius: 6px; width: 50px; height: 44px; overflow: hidden; position: relative; background: #242629; }
	.clock { position: absolute; inset: auto 0 0; height: 24px; font-size: 12px; background: linear-gradient(transparent,#000c); }
	.byline-placeholder { width: 130px; height: 14px; background: #ffffff20; border-radius: 8px; }
	.byline { min-height: 44px; margin: 12px 20px 4px; gap: 10px; }
	.portrait { width: 38px; height: 38px; border-radius: 50%; border: 1px solid #fff5; }
	.caption { gap: 10px; }
	.name { min-width: 0; font-size: 15px; font-weight: 600; }
	.time,.place { font-size: 13px; color: #ddd; }
	.time { white-space: nowrap; }
	.place { gap: 4px; margin-top: 3px; }
	.toolbar { border-top: 1px solid #ffffff38; margin: 10px 16px 0; padding-top: 6px; }
	.toolbar .tool { flex: 1; min-height: 60px; display: flex; gap: 5px; flex-direction: column; justify-content: center; align-items: center; color: #fff; font-size: 14px; }
	.toolbar .tool.disabled { background: transparent; color: #fff; opacity: .55; }
	.toolbar .marked { color: #ffda7e; }
	.toolbar .saving-ring { width: 19px; height: 19px; margin: 2px 0; }
	@media (max-height: 660px) {
		.stage { margin: 4px 0; }
		.byline,.toolbar { margin-top: 4px; }
		.toolbar .tool { font-size: 13px; min-height: 52px; }
	}
</style>
