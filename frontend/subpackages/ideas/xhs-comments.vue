<template>
	<view>
		<view v-if="!compact" class="heading">评论{{ count == null ? '' : ' · ' + count }}</view>
		<hako-skeleton v-if="busy && !items.length" layout="comment" label="正在加载内容" />
		<xhs-thread v-for="item in items" :key="item.id" :note-id="noteId" :comment="item" />
		<button v-if="more" class="touch center accent" :disabled="busy" hover-class="none" @click="load">
			{{ busy ? '正在加载评论…' : failed ? '评论加载失败，点此重试' : '查看更多评论' }}
		</button>
		<view v-else class="touch center muted">{{ items.length ? '已显示全部可见评论' : '暂无可见评论' }}</view>
	</view>
</template>
<script setup lang="ts">
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { onMounted } from 'vue'
	import { comments } from '@/api/xhs'
	import XhsThread from './xhs-thread.vue'
	import { useXhsPage } from './use-xhs-page'
	const props = defineProps<{ noteId: string; count?: number | null; compact?: boolean }>()
	const { items, more, busy, failed, load } = useXhsPage(cursor => comments(props.noteId, cursor))
	onMounted(load)
</script>
<style scoped>
	button.touch { width: 100%; }
</style>
