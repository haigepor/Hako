<template>
	<view class="mast" :class="{ scenic: scene === 'discover' && !compact }">
		<image v-if="scene === 'discover' && !compact" class="drawing" mode="aspectFill" src="/subpackages/travel/static/hero-coastal.jpg" aria-hidden="true" />
		<view class="title">{{ title }}</view>
	</view>
</template>

<script setup lang="ts">
	import type { Mast } from './breeze'
	defineProps<{ scene: Mast; title: string; compact?: boolean }>()
</script>

<style scoped>
	.mast { position: relative; padding: 8px 16px 20px; }
	.scenic { height: clamp(224px,59vw,286px); padding: 0; }
	.drawing { position: absolute; inset: 0; width: 100%; height: 100%; }
	.title { font-size: 26px; line-height: 1.26; font-weight: 750; color: #18181b; letter-spacing: -.025em; }
	.scenic .title { position: absolute; top: max(39%, var(--header, 88px)); left: 20px; font-size: 27px; color: #122c44; }
</style>
