<template>
	<scroll-view class="topics-scroll" scroll-x :show-scrollbar="false">
		<view class="topics" :class="{ filters }" role="tablist">
			<button
				v-for="label in labels"
				:key="label"
				role="tab"
				class="topic"
				:class="{ active: label === active }"
				:aria-selected="label === active"
				hover-class="none"
				@click="emit('select', label)"
			>
				{{ label }}
			</button>
		</view>
	</scroll-view>
</template>

<script setup lang="ts">
	defineProps<{ labels: string[]; active: string; filters?: boolean }>()
	const emit = defineEmits<{ select: [label: string] }>()
</script>

<style scoped>
	.topics-scroll { width: 100%; white-space: nowrap; margin: 6px 0; }
	.topics { display: flex; align-items: center; gap: 4px; }
	.topics .topic {
		flex: 1; min-width: 0; height: 44px; margin: 0; padding: 0;
		line-height: 34px; font-size: 14px; font-weight: 550; text-align: center;
		background: white; background-clip: padding-box; color: #3f3f46;
		border: 5px solid transparent; border-width: 5px 0; border-radius: 999px;
	}
	.topic::after { border: none; }
	.topics .active { background-color: #18181b; color: #fff; font-weight: 650; }
	.filters .topic { flex: 1 0 19%; font-size: 13px; overflow: hidden; text-overflow: ellipsis; }
	@media (max-width: 359px) { .topics .topic { font-size: 13px; } }
</style>
