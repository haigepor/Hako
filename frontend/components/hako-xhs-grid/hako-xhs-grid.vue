<template>
	<view class="posts">
		<hako-xhs-card v-for="item in items" :key="item.id" :item="item" />
	</view>
</template>
<script setup lang="ts">
	import HakoXhsCard from '@/components/hako-xhs-card/hako-xhs-card.vue'
	import type { LiveCard } from '@/api/xhs'
	import type { PropType } from 'vue'
	defineProps({ items: { type: Array as PropType<LiveCard[]>, required: true } })
</script>
<style scoped>
	.posts { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; align-items: start; }
</style>
