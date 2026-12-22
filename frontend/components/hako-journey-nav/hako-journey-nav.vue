<template>
	<view class="journey-nav floating-nav" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<button v-for="tab in tabs" :key="tab.id" class="tab" :class="{ chosen: active === tab.id }"
			:aria-selected="active === tab.id" hover-class="none" @click="emit('change', tab.id)">
			<hako-icon :name="tab.icon" :color="active === tab.id ? theme.accent : '#627288'" :size="23" />
			<text>{{ tab.label }}</text>
		</button>
	</view>
</template>

<script setup lang="ts">
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	const { theme } = useTheme()
	const tabs = [
		{ id: 'discover', label: '发现', icon: 'globe' },
		{ id: 'map', label: '地图', icon: 'map' },
		{ id: 'trips', label: '行程', icon: 'calendar' }
	] as const
	type Section = typeof tabs[number]['id']
	defineProps<{ active: Section }>()
	const emit = defineEmits<{ change: [section: Section] }>()
</script>

<style scoped>
	.journey-nav.floating-nav { position: fixed; z-index: 6; max-width: 284px; bottom: max(20px, calc(env(safe-area-inset-bottom) - 6px)); padding: 5px 12px; }
	.journey-nav.floating-nav .tab.chosen { background: transparent; font-weight: 700; }
	.journey-nav.floating-nav .tab { color: #627288; font-size: 12px; }
</style>
