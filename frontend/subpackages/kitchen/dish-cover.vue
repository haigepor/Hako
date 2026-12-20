<template>
	<hako-photo v-if="photo || !category" :src="photo" />
	<view v-else class="cover"><image :src="art" mode="aspectFit" :aria-label="category" /></view>
</template>

<script setup lang="ts">
	import { computed } from 'vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { useDinner } from '@/stores/dinner'
	import { categoryImage } from './category-art'

	const props = defineProps<{ photo: string; category?: string }>()
	const store = useDinner()
	const art = computed(() => categoryImage(store.categories.find(item => item.name === props.category)?.icon || 'dumpling'))
</script>

<style scoped>
	.cover { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; background: #fff4e8; }
	.cover image { width: 74%; height: 74%; }
</style>
