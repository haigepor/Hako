<template>
	<view class="comments-wrap">
		<view v-if="!compact" class="comments-head">
			<text class="comments-title">{{ count != null ? '共 ' + count + ' 条评论' : '评论' }}</text>
		</view>
		<xhs-thread v-for="item in items" :key="item.id" :note-id="noteId" :comment="item" :author-id="authorId" />
		<hako-skeleton v-if="busy && !items.length" layout="comment" label="正在加载评论" />
		<hako-comments-loading v-else-if="busy" />
		<button v-else-if="more || failed" class="touch center more" hover-class="none" @click="load">
			{{ failed ? '加载失败，点击重试' : '查看更多评论' }}
		</button>
		<view v-else class="center end-tip">{{ items.length ? '— 已经到底了 —' : '暂无可见评论' }}</view>
	</view>
</template>

<script setup lang="ts">
	import HakoCommentsLoading from '@/components/hako-comments-loading/hako-comments-loading.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { onMounted } from 'vue'
	import { comments } from '@/api/xhs'
	import XhsThread from './xhs-thread.vue'
	import { useXhsPage } from './use-xhs-page'

	const props = defineProps<{ noteId: string; authorId?: string; count?: number | null; compact?: boolean }>()
	const { items, more, busy, failed, load } = useXhsPage(cursor => comments(props.noteId, cursor))
	onMounted(load)
</script>

<style scoped>
	.comments-head { margin-bottom: 4px; }
	.comments-title {
		font-size: 15.5px;
		font-weight: 700;
		color: #18181b;
		font-variant-numeric: tabular-nums;
	}
	.more {
		margin: 12px auto 4px;
		color: var(--accent);
		font-size: 13.5px;
		font-weight: 600;
		height: 38px;
		min-height: 38px;
		padding: 0 20px;
		border-radius: 999px;
		background: var(--tint);
	}
	.end-tip {
		padding: 16px 0 4px;
		font-size: 12px;
		color: #b4b4bc;
		letter-spacing: .02em;
	}
</style>
