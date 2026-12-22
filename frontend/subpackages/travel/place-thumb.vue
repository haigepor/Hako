<template>
	<view class="picture" :style="{ width:size+'px', height:size+'px', backgroundColor:marker.color+'13' }">
		<image v-if="url && url !== failed" :src="url" mode="aspectFill" lazy-load @error="failed = url" />
		<hako-icon v-else :name="marker.icon" :color="marker.color" :size="size < 44 ? 17 : 21" />
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import type { Place } from './api'
	import { symbol } from './atlas-geometry'
	import { placeCover } from './breeze'

	const props = defineProps({
		place: { type: Object as PropType<Place>, required: true },
		size: { type: Number, default: 48 }
	})
	const failed = ref('')
	const url = computed(() => placeCover(props.place))
	const marker = computed(() => symbol({place:props.place,tag:''}))
</script>

<style scoped>
	.picture { display:flex; flex:none; align-items:center; justify-content:center; overflow:hidden; border-radius:12px; }
	.picture image { display:block; width:100%; height:100%; }
</style>
