<template>
	<view v-if="photo" class="framed"><hako-photo :src="photo" /></view>
	<image v-else-if="name === 'calendar'" class="calendar-art" src="/subpackages/dates/static/calendar.webp" mode="aspectFit" />
	<view v-else class="sprite">
		<image :src="artwork + 'life/objects.webp'" :style="{ left: -(index % 3) * 100 + '%', top: -Math.floor(index / 3) * 100 + '%' }" />
	</view>
</template>

<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { computed, type PropType } from 'vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import type { Cover } from '@/api/dates'

	const props = defineProps({
		name: { type: String as PropType<Cover | 'today' | 'bell'>, required: true },
		photo: String
	})
	const index = computed(() => ['calendar','cake','house','hearts','case','map','bell','gift','today'].indexOf(props.name))
</script>

<style scoped>
	:host { display: block; width: 100%; height: 100%; }
	.calendar-art, .sprite, .framed { width: 100%; height: 100%; position: relative; overflow: hidden; }
	.sprite { mix-blend-mode: multiply; }
	.sprite image { position: absolute; width: 300%; height: 300%; max-width: none; }
	.framed { border-radius: 22%; }
</style>
