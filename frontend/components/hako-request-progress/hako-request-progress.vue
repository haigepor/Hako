<template>
	<view v-if="progressVisible" class="request-track" role="status" aria-label="正在加载"
		:style="{ top: top + 'px', color: theme.accent }">
		<view class="runner" />
		<view class="runner echo" />
	</view>
</template>

<script setup lang="ts">
	import { progressVisible } from '@/api/progress'
	import { useTheme } from '@/composables/useTheme'

	const { theme } = useTheme()
	let top = 82
	// #ifdef MP-WEIXIN
	const capsule = uni.getMenuButtonBoundingClientRect()
	top = Math.round(capsule.top + capsule.height / 2 + 21)
	// #endif
</script>

<style scoped>
	.request-track {
		position: fixed; left: 0; right: 0; z-index: 1000; max-width: 480px; height: 3px;
		margin: auto; overflow: hidden; pointer-events: none;
	}
	.request-track::before { content: ""; position: absolute; inset: 0; background: currentColor; opacity: .11; }
	.runner {
		position: absolute; left: 0; width: 36%; height: 100%; border-radius: 99px;
		background: currentColor; animation: glide 1.32s cubic-bezier(.42,0,.38,1) -.24s infinite;
	}
	.echo { opacity: .45; animation-delay: -.02s; }
	@keyframes glide {
		0% { transform: translateX(-100%) scaleX(.42); }
		46% { transform: translateX(80%) scaleX(1.4); }
		100% { transform: translateX(285%) scaleX(.5); }
	}
	@media (prefers-reduced-motion: reduce) {
		.runner { animation: none; left: 32%; }
		.echo { display: none; }
	}
</style>
