<template>
	<view class="floating-nav dock" :class="{ home: active === 0 }">
		<button v-for="(tab, i) in tabs" :key="tab.label" class="tab center" :aria-selected="i === active"
			:class="{ chosen: i === active }" hover-class="none" @click="emit('select', i)">
			<hako-icon :name="i === active ? tab.active : tab.icon" :size="23" :color="i === active ? theme.accent : '#384459'" />
			<text>{{ tab.label }}</text>
		</button>
	</view>
</template>

<script setup lang="ts">
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { tabs } from './tabs'

	defineProps<{ active: number }>()
	const emit = defineEmits<{ select: [number] }>()
	const { theme } = useTheme()
</script>

<style scoped>
	.dock { position: fixed; z-index: 4; }
	.dock.home { background: linear-gradient(115deg,#fffffff2,#ffffffe6); box-shadow: 0 6px 24px rgba(24,24,27,.1), inset 0 1px 3px #fff; }
</style>
