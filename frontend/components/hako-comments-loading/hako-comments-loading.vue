<template>
	<view class="center loading" role="status">
		<view class="center dots" aria-hidden="true"><view /><view /><view /></view>
		{{ replies ? '加载回复中' : '加载评论中' }}
	</view>
</template>
<script setup lang="ts">
	defineProps<{ replies?: boolean }>()
</script>
<style scoped>
	.loading { min-height: 44px; gap: 8px; font-size: 13px; color: #71717a; }
	.dots { gap: 3px; }
	.dots view { width: 5px; height: 5px; background: var(--accent); border-radius: 50%; animation: pulse 1.1s infinite ease-in-out; }
	.dots view:nth-child(2) { animation-delay: .14s; }
	.dots view:nth-child(3) { animation-delay: .28s; }
	@keyframes pulse { 0%, 75%, 100% { opacity: .22; } 35% { opacity: .95; } }
</style>
