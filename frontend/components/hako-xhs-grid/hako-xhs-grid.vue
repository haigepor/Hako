<template>
	<view class="flow-grid">
		<view v-for="(column,i) in columns" :key="i" class="flow-column">
			<hako-xhs-card v-for="item in column" :key="item.id" :item="item" :frame="item.frame" />
		</view>
	</view>
</template>
<script setup lang="ts">
	import HakoXhsCard from '@/components/hako-xhs-card/hako-xhs-card.vue'
	import type { LiveCard } from '@/api/xhs'
	import { computed, type PropType } from 'vue'
	import { waterfall } from '@/utils/waterfall'
	const props = defineProps({ items: { type: Array as PropType<LiveCard[]>, required: true } })
	const columns = computed(() => waterfall(props.items))
</script>
<style scoped>
	@import '../../styles/waterfall.css';
	.flow-column { display: flex; flex-direction: column; gap: 12px; }
</style>
