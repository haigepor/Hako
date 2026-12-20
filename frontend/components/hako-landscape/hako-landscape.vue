<template>
	<view class="scene" :style="{ backgroundColor: theme.sky, color: theme.accent }">
		<view class="sun" :style="{ backgroundColor: theme.sun }" />
		<view class="hill far" :style="{ backgroundColor: theme.ridge }" />
		<view class="hill near" />
		<view class="house">
			<view class="roof" />
			<view class="door" />
		</view>
		<view class="hill front" />
	</view>
</template>

<script setup lang="ts">
	import { useTheme } from '@/composables/useTheme'
	const { theme } = useTheme()
</script>

<style scoped>
	.scene {
		position: relative;
		overflow: hidden;
		border-radius: 28rpx;
		height: 0;
		padding-bottom: 68%;
	}
	.sun, .hill, .house, .roof, .door { position: absolute; }
	.sun {
		width: 24%;
		padding-bottom: 24%;
		border-radius: 50%;
		top: 14%;
		right: 14%;
	}
	.hill {
		width: 150%;
		height: 110%;
		border-radius: 50%;
		background: currentColor;
	}
	.far { top: 44%; left: 10%; transform: rotate(-13deg); }
	.near { top: 50%; right: 0; opacity: 0.45; transform: rotate(14deg); }
	.front { top: 71%; right: -13%; transform: rotate(-8deg); }
	.house { top: 58%; left: 36%; width: 12%; height: 19%; background: #fff8e7; }
	.roof {
		width: 76%;
		padding-bottom: 76%;
		background: #ec7350;
		left: 12%;
		top: -31%;
		transform: rotate(45deg);
	}
	.house::after {
		content: '';
		position: absolute;
		inset: 8% 0 0;
		background: #fff8e7;
	}
	.door { z-index: 1; left: 36%; top: 32%; width: 29%; height: 68%; background: currentColor; }
</style>
