<template>
	<view class="topics" :class="{ filters }" role="tablist">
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

	const props = defineProps<{ labels: string[]; active: string; filters?: boolean }>()
	const emit = defineEmits<{ select: [label: string] }>()
	const position = computed(() => Math.max(0, props.labels.indexOf(props.active)) * 100)
</script>

<style scoped>
	.topics { position: relative; display: flex; padding: 0; margin: 10px -7px 13px; }
	.track { position: absolute; inset: 0; pointer-events: none; }
	.slider { height: 100%; display: flex; justify-content: center; align-items: flex-end; transition: transform 240ms ease; }
	.slider::after { content: ''; width: 34px; height: 5px; border-top: 3px solid var(--accent); border-radius: 55%; transform: rotate(-4deg); }
	.topics .topic { position: relative; flex: 1; min-width: 0; padding: 0; margin: 0; height: 44px; line-height: 40px; font-size: 15px; color: #546271; text-align: center; background: transparent; }
	.topic::after { border: none; }
	.topics .active { color: #10223b; font-size: 18px; font-weight: 700; }
	.filters { gap: 8px; margin: 0; }
	.filters .track { display: none; }
	.filters .topic { height: 34px; line-height: 32px; background: white; border: 1px solid #dfebf7; border-radius: 20px; font-size: 13px; }
	.filters .active { background: var(--accent); border-color: var(--accent); color: white; font-weight: 600; }
	@media (prefers-reduced-motion: reduce) { .slider { transition: none; } }
</style>
