<template>
	<hako-sheet travel :title="title" @close="emit('cancel')">
		<view class="travel">
			<view class="description">{{ content }}</view>
			<view class="row">
				<button hover-class="none" class="pill soft" :disabled="busy" @click="emit('confirm')">{{ action }}</button>
				<button hover-class="none" class="pill grow keep" :disabled="busy" @click="emit('cancel')">{{ keep }}</button>
			</view>
		</view>
	</hako-sheet>
</template>

<script setup lang="ts">
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'

	defineProps<{ title: string; content: string; action: string; keep: string; busy?: boolean }>()
	const emit = defineEmits<{ confirm: []; cancel: [] }>()
</script>

<style scoped>
	@import './travel.css';
	.description { color: #52525b; font-size: 15px; line-height: 1.65; padding: 4px 0 24px; }
</style>
