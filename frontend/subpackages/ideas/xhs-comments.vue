<template>
	<view>
		<view v-if="!compact" class="heading">评论{{ count == null ? '' : ' · ' + count }}</view>
		<xhs-thread v-for="item in items" :key="item.id" :note-id="noteId" :comment="item" />
		<hako-skeleton v-if="busy && !items.length" layout="comment" label="正在加载评论" />
		<hako-comments-loading v-else-if="busy" />
		<button v-else-if="more || failed" class="touch center more" hover-class="none" @click="load">
			{{ failed ? '加载失败，点击重试' : '查看更多评论' }}
		</button>
		<view v-else class="touch center muted">{{ items.length ? '已显示全部可见评论' : '暂无可见评论' }}</view>
	</view>
</template>
<script setup lang="ts">
	import HakoCommentsLoading from '@/components/hako-comments-loading/hako-comments-loading.vue'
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
	button.more { margin: 10px auto 0; color: var(--accent); font-size: 14px; font-weight: 600; padding: 0 20px; border-radius: 24px; background: var(--tint); }
</style>
