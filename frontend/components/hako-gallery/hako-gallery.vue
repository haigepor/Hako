<template>
	<view class="gallery">
		<hako-header class="nav" title="" glass intercept @back="emit('close')" />
		<swiper :current="index" class="full-image" @change="index = $event.detail.current">
			<swiper-item v-for="(photo,i) in photos" :key="i">
				<view class="canvas" @click="emit('close')"><hako-photo v-if="Math.abs(i - index) <= 1" eager :src="photo" :fallback="thumbnails?.[i]" mode="aspectFit" /></view>
			</swiper-item>
		</swiper>
		<view v-if="photos.length > 1" class="center strip">
			<button hover-class="none" v-for="(photo,i) in photos" :key="i" class="strip-item" :class="{ active: i === index }" :aria-label="'第' + (i + 1) + '张'" @click="index = i">
				<view class="media"><hako-photo :src="thumbnails?.[i] || thumbnailPath(photo)" /></view>
			</button>
		</view>
	</view>
</template>

<script setup lang="ts">
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { thumbnailPath } from '@/api/images'
	import { ref, watch } from 'vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	const props = defineProps<{ photos: string[]; thumbnails?: string[]; start: number }>()
	const emit = defineEmits<{ close: [] }>()
	const index = ref(props.start)
	watch(() => props.photos, (next, previous) => {
		const retained = next.indexOf(previous[index.value])
		index.value = retained >= 0 ? retained : 0
	})
</script>

<style scoped>
	.gallery { position: fixed; inset: 0; z-index: 40; background: #101116; }
	.gallery .full-image { position: absolute; top: 13%; width: 100%; height: 70%; }
	.full-image .canvas { width: 100%; height: 100%; }
	.gallery .strip { position: absolute; bottom: 9%; left: 0; right: 0; gap: 9px; padding: 3px 8px; }
	.strip .strip-item { border-radius: 12px; opacity: .65; }
	.strip .active { opacity: 1; outline: 2px solid white; }
	.strip .media { width: 56px; max-width: 100%; height: 56px; }
</style>
