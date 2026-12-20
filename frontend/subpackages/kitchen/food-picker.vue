<template>
	<view class="foods fade-in">
		<button v-for="entry in foodIcons" :key="entry.id" class="center" hover-class="pressed" role="radio"
			:class="{ chosen: selected === entry.id }" :aria-label="entry.name" :aria-checked="selected === entry.id"
			@click="emit('pick',entry.id)">
			<image :src="categoryImage(entry.id)" mode="aspectFit" />
			<text>{{ entry.name }}</text>
			<view v-if="selected === entry.id" class="tick center"><hako-icon name="check" :size="11" color="#fff" /></view>
		</button>
	</view>
</template>

<script setup lang="ts">
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { categoryImage, foodIcons } from './category-art'

	defineProps<{ selected?: string }>()
	const emit = defineEmits<{ pick: [icon: string] }>()
</script>

<style scoped>
	.foods { display: grid; grid-template-columns: repeat(4,1fr); gap: 6px; margin: 12px 0; }
	.foods button { position: relative; flex-direction: column; gap: 2px; border-radius: 14px; height: 64px; font-size: 12px; transition: background-color 160ms ease-out; }
	.foods .chosen { box-shadow: inset 0 0 0 1.5px var(--accent); background: var(--tint); }
	.foods image { width: 34px; height: 34px; }
	.tick { position: absolute; top: 2px; right: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--accent); }
</style>
