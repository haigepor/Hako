<template>
	<view v-if="centered" class="prompt-card centered">
		<image class="hero-illus" :src="image === 'hearts' ? artwork + 'travel/hearts.jpg' : '/subpackages/travel/static/illus-footprints.jpg'" mode="aspectFit" aria-hidden="true" />
		<view class="title">{{ title }}</view>
		<view v-if="subtitle" class="sub">{{ subtitle }}</view>
		<button class="cta" hover-class="none" :style="{ backgroundColor: theme.accent }" @click="emit('press')">
			<text>{{ action }}</text>
			<hako-icon name="next" :size="14" color="#ffffff" />
		</button>
	</view>
	<button v-else class="prompt" hover-class="none" @click="emit('press')">
		<image class="illustration" :src="image === 'folded-map' ? '/subpackages/travel/static/illus-footprints.jpg' : artwork + 'travel/hearts.jpg'" mode="aspectFit" aria-hidden="true" />
		<view class="copy">
			<view class="title">{{ title }}</view>
			<view class="action" :style="{ color: theme.accent }">
				<text>{{ action }}</text>
				<hako-icon name="next" :size="14" :color="theme.accent" />
			</view>
		</view>
	</button>
</template>

<script setup lang="ts">
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { artwork } from '@/utils/artwork'

	defineProps<{ image: 'hearts' | 'folded-map'; title: string; subtitle?: string; action: string; centered?: boolean }>()
	const emit = defineEmits<{ press: [] }>()
	const { theme } = useTheme()
</script>

<style scoped>
	.prompt-card.centered {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		padding: 24px 20px 26px;
		background: #ffffff;
		border-radius: 24px;
		box-shadow: 0 3px 16px rgba(24, 24, 27, 0.04);
	}
	.hero-illus {
		width: 200px;
		height: 126px;
		margin-bottom: 10px;
	}
	.centered .title {
		font-size: 18px;
		font-weight: 700;
		color: #18181b;
	}
	.centered .sub {
		text-wrap: balance;
		margin-top: 6px;
		font-size: 13px;
		line-height: 1.5;
		color: #71717a;
	}
	.cta {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		margin-top: 18px;
		height: 44px;
		padding: 0 22px;
		border-radius: 999px;
		color: #ffffff;
		font-size: 14px;
		font-weight: 600;
	}
	.cta::after { border: 0; }
	button.prompt {
		display: flex;
		align-items: center;
		gap: 14px;
		margin: 8px 0;
		padding: 14px 16px;
		width: 100%;
		box-sizing: border-box;
		text-align: left;
		background: #ffffff;
		border-radius: 22px;
		line-height: 1.5;
		box-shadow: 0 3px 14px rgba(24, 24, 27, 0.04);
	}
	.prompt::after { border: 0; }
	.illustration {
		flex-shrink: 0;
		display: block;
		width: 96px;
		height: 68px;
		border-radius: 14px;
		background: #ffffff;
	}
	.copy { flex: 1; min-width: 0; }
	.title { font-size: 15.5px; color: #18181b; font-weight: 650; }
	.action { display: flex; align-items: center; gap: 4px; margin-top: 5px; font-size: 13.5px; font-weight: 600; }
</style>
