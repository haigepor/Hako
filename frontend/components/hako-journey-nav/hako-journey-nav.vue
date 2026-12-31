<template>
	<view class="journey-nav floating-nav" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<button
			v-for="tab in tabs"
			:key="tab.id"
			class="tab"
			:class="{ chosen: active === tab.id }"
			:aria-selected="active === tab.id"
			hover-class="none"
			@click="emit('change', tab.id)"
		>
			<hako-icon :name="tab.icon" :color="active === tab.id ? theme.accent : '#71717a'" :size="20" />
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
		{ id: 'trips', label: '行程', icon: 'case' }
	] as const
	type Section = typeof tabs[number]['id']
	defineProps<{ active: Section }>()
	const emit = defineEmits<{ change: [section: Section] }>()
</script>

<style scoped>
	.journey-nav.floating-nav {
		position: fixed;
		z-index: 6;
		width: 81%;
		max-width: 328px;
		height: 56px;
		box-sizing: border-box;
		bottom: max(18px, calc(env(safe-area-inset-bottom) + 4px));
		padding: 6px;
		gap: 4px;
		border-radius: 999px;
		background: rgba(255, 255, 255, 0.94);
		backdrop-filter: blur(20px);
		border: none;
		box-shadow: 0 4px 18px rgba(24,24,27,.09), 0 2px 4px rgba(24,24,27,.04);
	}
	.journey-nav.floating-nav .tab {
		flex: 1;
		height: 44px;
		flex-direction: row;
		padding: 0;
		gap: 6px;
		color: #71717a;
		font-size: 14px;
		font-weight: 550;
		border-radius: 999px;
		transition: background-color 180ms ease, color 180ms ease;
	}
	.journey-nav.floating-nav .tab.chosen {
		background: var(--tint);
		color: var(--accent);
		font-weight: 650;
	}
</style>
