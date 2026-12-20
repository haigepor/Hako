<template>
	<view class="journey-nav floating-nav" :style="{ '--accent': theme.accent }">
		<button v-for="tab in tabs" :key="tab.id" class="tab" :class="{ chosen: active === tab.id }"
			:aria-selected="active === tab.id" hover-class="pressed" @click="emit('change', tab.id)">
			<hako-icon :name="tab.icon" :color="active === tab.id ? theme.accent : '#384459'" :size="23" />
			<text>{{ tab.label }}</text>
		</button>
	</view>
</template>

<script setup lang="ts">
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	const { theme } = useTheme()
	const tabs = [
		{ id: 'dates', label: '纪念日', icon: 'calendar' },
		{ id: 'discover', label: '发现', icon: 'globe' },
		{ id: 'map', label: '地图', icon: 'map' },
		{ id: 'trips', label: '行程', icon: 'case' }
	] as const
	type Section = typeof tabs[number]['id']
	defineProps<{ active: Section }>()
	const emit = defineEmits<{ change: [section: Section] }>()
</script>

<style scoped>
	.journey-nav { position: fixed; z-index: 6; }
</style>
