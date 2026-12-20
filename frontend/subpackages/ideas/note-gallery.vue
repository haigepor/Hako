<template>
	<view class="album">
		<swiper class="gallery" :style="{ height }" :duration="220" @change="changed($event.detail.current)">
			<swiper-item v-for="(photo,i) in photos" :key="i">
				<button class="frame" :aria-label="video && !i ? '播放视频' : '放大第 ' + (i+1) + ' 张图'"
					@click="video && !i ? emit('play') : preview(photo.src)">
					<template v-if="Math.abs(i - current) <= 1">
						<image v-if="i === current && ratio > 1" class="ambient" aria-hidden="true" :src="photo.src" mode="aspectFill" />
						<hako-photo eager :src="photo.src" mode="aspectFit" />
					</template>
				</button>
			</swiper-item>
		</swiper>
		<view v-if="photos.length > 1" class="counter">{{ current + 1 }} / {{ photos.length }}</view>
		<button v-if="video && !current" class="row movie" hover-class="pressed" @click="emit('play')">
			<hako-icon name="play" color="white" :size="17" />播放视频{{ duration }}
		</button>
		<view v-if="photos.length > 1" class="dots center">
			<view v-for="i in indicators" :key="i" class="dot" :class="{ active: i === current }" />
		</view>
	</view>
</template>
<script setup lang="ts">
	import { computed, ref, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	type Photo = { src: string; width: number | null; height: number | null }
	const props = defineProps({
		photos: { type: Array as PropType<Photo[]>, required: true },
		video: Boolean, duration: String
	})
	const emit = defineEmits<{ play: []; change: [number] }>()
	const current = ref(0)
	const ratio = computed(() => {
		const photo = props.photos[current.value]
		return photo?.width && photo.height ? photo.height / photo.width : 1.25
	})
	const height = computed(() => `min(${ratio.value * 100}vw, ${ratio.value * 480}px, 58vh)`)
	const indicators = computed(() => {
		const start = Math.max(0, Math.min(current.value - 3, props.photos.length - 7))
		return props.photos.slice(start, start + 7).map((_,i) => start + i)
	})
	function changed(index: number) {
		current.value = index
		emit('change', index)
	}
	function preview(src: string) {
		uni.previewImage({ urls: props.photos.map(photo => photo.src), current: src })
	}
</script>
<style scoped>
	.album { position: relative; width: 100%; }
	.gallery { overflow: hidden; width: 100%; background: #f5f7fb; transition: height 180ms ease; }
	.gallery .frame { display: block; position: relative; overflow: hidden; height: 100%; width: 100%; }
	.ambient { position: absolute; left: -10%; top: -10%; width: 120%; height: 120%; filter: blur(20px) brightness(.78); pointer-events: none; }
	.counter,.album .movie { position: absolute; border-radius: 24px; background: #101116a8; color: white; backdrop-filter: blur(14px); }
	.counter { top: 12px; right: 12px; font-size: 12px; padding: 4px 10px; pointer-events: none; font-variant-numeric: tabular-nums; }
	.album .movie { bottom: 16px; left: 16px; height: 44px; padding: 0 14px; gap: 6px; font-size: 14px; font-weight: 600; border: 1px solid #fff3; }
	.dots { position: absolute; bottom: 12px; left: 50%; transform: translateX(-50%); gap: 4px; background: #15151a50; padding: 5px 8px; border-radius: 12px; pointer-events: none; }
	.movie + .dots { left: auto; right: 12px; transform: none; }
	.dot { height: 5px; width: 5px; background: #fff8; border-radius: 12px; transition: width 180ms; }
	.dot.active { background: white; width: 14px; }
</style>
