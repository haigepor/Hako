<template>
	<view class="slate" :class="{ compact }">
		<image v-if="art" class="art" mode="aspectFit" :src="art" />
		<view v-else-if="failed" class="symbol center">
			<hako-icon name="retry" :color="theme.accent" :size="30" />
		</view>
		<view class="title">{{ title }}</view>
		<view v-if="hint" class="hint">{{ hint }}</view>
		<button v-if="action" class="pill" hover-class="pressed" @click="emit('action')">{{ action }}</button>
	</view>
</template>

<script setup lang="ts">
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'

	defineProps<{ title: string; hint?: string; action?: string; art?: string; compact?: boolean; failed?: boolean }>()
	const emit = defineEmits<{ action: [] }>()
	const { theme } = useTheme()
</script>

<style scoped>
	.slate { text-align: center; color: var(--ink); padding: min(11vh,92px) 16px 32px; }
	.slate .art, .symbol { margin: 0 auto 20px; animation: settle 260ms ease-out; }
	.slate .art { width: 166px; max-width: 84%; height: min(21vh,160px); }
	.symbol { width: 68px; height: 68px; background: var(--tint); border-radius: 50%; }
	.title { font-size: 21px; font-weight: 700; line-height: 30px; overflow-wrap: anywhere; }
	.hint { margin: 7px auto 0; max-width: 280px; line-height: 22px; font-size: 14px; color: #626d84; }
	.slate .pill { height: 46px; width: 165px; max-width: 100%; margin: 24px auto 0; }
	.compact { padding: min(5vh,42px) 12px 20px; }
	.compact .art { height: min(16vh,124px); width: 140px; margin-bottom: 14px; }
	.compact .title { font-size: 18px; line-height: 26px; }
	.compact .pill { width: 136px; height: 44px; font-size: 15px; margin-top: 16px; background: var(--tint); color: var(--accent); }
	@keyframes settle { from { opacity: 0; transform: translateY(5px) scale(.96); } to { opacity: 1; transform: none; } }
	@media (max-height: 695px) {
		.compact { padding-top: 16px; }
		.compact .art { height: 83px; margin-bottom: 8px; }
		.slate { padding-bottom: 14px; }
	}
</style>
