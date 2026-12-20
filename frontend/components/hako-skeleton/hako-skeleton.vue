<template>
	<view class="placeholders" :aria-label="label" aria-busy="true">
		<view v-for="i in rows" :key="i" class="placeholder" aria-hidden="true">
			<view class="tile" />
			<view class="lines"><view class="line" /><view class="line short" /></view>
		</view>
	</view>
</template>

<script setup lang="ts">
	withDefaults(defineProps<{ label: string; rows?: number }>(), { rows: 3 })
</script>

<style scoped>
	.placeholders { padding: 16px; }
	.placeholder { display: flex; align-items: center; gap: 12px; padding: 14px; border-radius: 20px; background: #ffffffd9; }
	.placeholder + .placeholder { margin-top: 12px; }
	.tile, .line { border-radius: 14px; background: #e8ebf0; animation: breathe 1.4s ease-in-out infinite alternate; }
	.tile { width: 48px; height: 48px; }
	.lines { flex: 1; }
	.line { width: 72%; height: 13px; }
	.short { width: 45%; height: 10px; margin-top: 10px; }
	@keyframes breathe { to { opacity: .45; } }
	@media (prefers-reduced-motion: reduce) { .tile, .line { animation: none; } }
</style>
