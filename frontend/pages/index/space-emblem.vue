<template>
	<view class="emblem" :class="state" aria-hidden="true">
		<view v-if="state === 'waiting'" class="flight">
			<image class="layer trail" :src="trail" />
			<image class="layer" :src="plane" />
		</view>
		<view v-else class="envelope">
			<image class="layer" :src="back" />
			<image class="layer note" :src="letter" />
			<image class="layer" :src="pocket" />
		</view>
		<image class="spark leading" :src="star" />
		<image class="spark trailing" :src="star" />
	</view>
</template>

<script setup lang="ts">
	import backSvg from './space-art/back.svg?raw'
	import letterSvg from './space-art/letter.svg?raw'
	import pocketSvg from './space-art/pocket.svg?raw'
	import starSvg from './space-art/star.svg?raw'
	import planeSvg from './space-art/plane.svg?raw'
	import trailSvg from './space-art/trail.svg?raw'

	defineProps<{ state: 'invite' | 'waiting' }>()
	// 动画交给小程序的视图层，不依赖 image 内部的 SVG 动画支持。
	const src = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
	const back = src(backSvg)
	const letter = src(letterSvg)
	const pocket = src(pocketSvg)
	const star = src(starSvg)
	const plane = src(planeSvg)
	const trail = src(trailSvg)
</script>

<style scoped>
	.emblem { position: relative; width: 64px; height: 48px; pointer-events: none; }
	.envelope, .flight, .layer { position: absolute; inset: 0; width: 100%; height: 100%; }
	.envelope { transform: rotate(-6deg); animation: float-mail 4.8s ease-in-out infinite; }
	.note { animation: lift-note 4.8s ease-in-out infinite; }
	.spark { position: absolute; animation: glint 4.8s ease-in-out infinite; }
	.leading { width: 12px; height: 14px; right: 3px; top: 1px; }
	.trailing { width: 8px; height: 10px; left: 1px; top: 22px; animation-delay: -1.6s; }
	.waiting { width: 80px; }
	.flight { animation: glide 5.4s ease-in-out infinite; }
	.trail { transform-origin: 32% 60%; animation: slipstream 5.4s ease-in-out infinite; }
	.waiting .leading { width: 10px; height: 12px; left: 13px; top: 24px; }
	.waiting .trailing { left: 5px; top: 16px; }
	@keyframes float-mail {
		0%, 75%, 100% { transform: translateY(0) rotate(-6deg); }
		38% { transform: translateY(-2px) rotate(1deg); }
	}
	@keyframes lift-note {
		0%, 12%, 68%, 100% { transform: translateY(0); }
		34%, 43% { transform: translateY(-6px); }
	}
	@keyframes glide {
		0%, 100% { transform: translate(-3px, 2px) rotate(3deg); }
		32% { transform: translate(1px, -2px) rotate(-4deg); }
		52% { transform: translate(4px, -1px) rotate(0deg); }
		75% { transform: translate(1px, 2px) rotate(4deg); }
	}
	@keyframes slipstream {
		0%, 100% { opacity: .6; transform: rotate(-7deg); }
		36% { opacity: 1; transform: rotate(5deg); }
		76% { opacity: .8; transform: rotate(-9deg); }
	}
	@keyframes glint {
		0%, 12%, 70%, 100% { opacity: .5; transform: rotate(-12deg); }
		36% { opacity: 1; transform: translateY(-2px) rotate(12deg); }
	}
	@media (prefers-reduced-motion: reduce) {
		.envelope, .note, .spark, .flight, .trail { animation: none; }
	}
</style>
