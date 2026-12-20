<template>
	<button class="prompt" hover-class="pressed" @click="emit('press')">
		<image class="illustration" :src="art(image)" mode="aspectFit" aria-hidden="true" />
		<view class="copy">
			<view class="title">{{ title }}</view>
			<view class="action" :style="{ color:theme.accent }">{{ action }}<hako-icon name="next" :size="14" :color="theme.accent" /></view>
		</view>
	</button>
</template>

<script setup lang="ts">
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { art } from './guide'

	defineProps<{ image: 'hearts' | 'folded-map'; title: string; action: string }>()
	const emit = defineEmits<{ press: [] }>()
	const { theme } = useTheme()
</script>

<style scoped>
	button.prompt { display: flex; align-items: center; gap: 14px; margin: 8px 0; padding: 14px 16px; width: 100%; box-sizing: border-box; text-align: left; background: #fff; border-radius: 22px; line-height: 1.5; box-shadow: 0 3px 12px #23416507; }
	.prompt::after { border: 0; }
	.illustration { flex-shrink: 0; display: block; width: 76px; height: 76px; }
	.copy { flex: 1; min-width: 0; }
	.title { font-size: 16px; color: #182236; font-weight: 600; }
	.action { display: flex; align-items: center; gap: 4px; margin-top: 5px; font-size: 14px; font-weight: 500; }
	.pressed { opacity: .82; transform: scale(.988); }
</style>
