<template>
	<view class="topics" role="tablist">
		<view class="track" aria-hidden="true">
			<view class="slider" :style="{ width: 100 / labels.length + '%', transform: 'translate3d(' + position + '%,0,0)' }" />
		</view>
		<button v-for="label in labels" :key="label" role="tab" class="topic"
			:class="{ active: label === active }" :aria-selected="label === active"
			hover-class="none" @click="emit('select', label)">
			{{ label }}
		</button>
	</view>
</template>

<script setup lang="ts">
	import { computed } from 'vue'

	const props = defineProps<{ labels: string[]; active: string }>()
	const emit = defineEmits<{ select: [label: string] }>()
	const position = computed(() => Math.max(0, props.labels.indexOf(props.active)) * 100)
</script>

<style scoped>
	.topics {
		position: relative;
		display: flex;
		padding: 0 4px;
		margin: 4px 0 14px;
		border-radius: 24px;
		background: #e9edf4;
	}
	.track { position: absolute; inset: 4px; pointer-events: none; }
	.slider {
		height: 100%;
		border-radius: 20px;
		background: white;
		box-shadow: 0 1px 2px #1724480a, 0 2px 6px #17244812;
		transition: transform 300ms cubic-bezier(.22, 1, .36, 1);
	}
	.topics .topic {
		position: relative;
		flex: 1;
		min-width: 0;
		padding: 0;
		margin: 0;
		height: 44px;
		line-height: 44px;
		font-size: 14px;
		font-weight: 400;
		text-align: center;
		background: transparent;
		color: #505a6c;
		transition: color 180ms ease;
	}
	.topic::after { border: none; }
	.topics .active { color: var(--accent); font-weight: 600; }
	@media (prefers-reduced-motion: reduce) {
		.slider, .topics .topic { transition: none; }
	}
</style>
