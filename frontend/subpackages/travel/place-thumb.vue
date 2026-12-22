<template>
	<view class="picture" :style="{ width:size+'px', height:size+'px' }">
		<image v-if="source" :key="source" class="spot-photo" :src="source" :data-src="source" mode="aspectFill" lazy-load @error="onError" />
		<hako-icon v-else :name="marker.icon" :color="marker.color" :size="size < 44 ? 17 : 21" />
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import type { Place } from './api'
	import { symbol } from './atlas-geometry'
	import { spotThumbnail } from './atlas'
	import { failedPhotoUrl, fallbackCover, placeCover } from './breeze'

	const props = defineProps({
		place: { type: Object as PropType<Place>, required: true },
		size: { type: Number, default: 48 },
		cover: String
	})
	const failed = ref(new Set<string>())
	// 缩略图失败不清除原图；地图和行程详情仍可单独加载高清图。
	const source = computed(() => {
		const url = spotThumbnail(props.cover || placeCover(props.place))
		if (url && !failed.value.has(url)) return url
		return failed.value.has(fallbackCover) ? '' : fallbackCover
	})
	function onError(event: Event) {
		failed.value.add(failedPhotoUrl(event))
	}
	const marker = computed(() => symbol({place:props.place,tag:''}))
</script>

<style scoped>
	.picture { display:flex; flex:none; align-items:center; justify-content:center; overflow:hidden; border-radius:12px; background:linear-gradient(135deg,#edf3fa,#f6f9fd); }
	.picture image { display:block; width:100%; height:100%; }
</style>
