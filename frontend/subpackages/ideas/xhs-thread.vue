<template>
	<view class="thread">
		<xhs-message :entry="comment" :author-id="authorId" />
		<view v-if="items.length || more" class="replies">
			<view v-for="reply in visible" :key="reply.id" class="answer">
				<xhs-message :entry="reply" :author-id="authorId" nested />
			</view>
			<view v-if="items.length > 1 || more" class="row actions">
				<hako-comments-loading v-if="busy" replies />
				<button v-else class="row toggle" :aria-expanded="expanded" hover-class="none" @click="toggle">
					<view class="rule" />
					<text>{{ label }}</text>
					<view class="center" :class="{ up: expanded && !more }">
						<hako-icon name="down" :size="13" color="#52525b" />
					</view>
				</button>
				<button v-if="expanded && more && items.length > 1" class="row toggle fold-replies" hover-class="none" @click="expanded = false">
					<text>收起</text>
					<view class="center up"><hako-icon name="down" :size="13" color="#52525b" /></view>
				</button>
			</view>
		</view>
	</view>
</template>

<script setup lang="ts">
	import HakoCommentsLoading from '@/components/hako-comments-loading/hako-comments-loading.vue'
	import { computed, ref, type PropType } from 'vue'
	import { replies, type Comment } from '@/api/xhs'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import XhsMessage from './xhs-message.vue'
	import { useXhsPage } from './use-xhs-page'

	const props = defineProps({
		noteId: { type: String, required: true },
		comment: { type: Object as PropType<Comment>, required: true },
		authorId: String
	})
	const row = props.comment
	const expanded = ref(false)
	const { items, busy, failed, more, load } = useXhsPage(
		cursor => replies(props.noteId, row.id, cursor),
		{ items: row.replies, cursor: row.repliesCursor, hasMore: row.repliesHasMore, source: row.id.startsWith('archive-') ? 'archive' : 'live' }
	)
	const visible = computed(() => expanded.value ? items.value : items.value.slice(0, 1))
	const label = computed(() => {
		if (failed.value && expanded.value) return '加载失败，重试'
		if (expanded.value) return more.value ? '查看更多回复' : '收起回复'
		const remaining = (more.value ? Math.max(items.value.length, row.repliesCount) : items.value.length) - visible.value.length
		return remaining > 0 ? '展开 ' + remaining + ' 条回复' : '展开回复'
	})
	function toggle() {
		if (!expanded.value) {
			expanded.value = true
			if (items.value.length <= 1 && more.value) void load()
		} else if (more.value) void load()
		else expanded.value = false
	}
</script>

<style scoped>
	.thread { padding: 16px 0; border-bottom: 1px solid #f4f4f6; }
	.thread:last-of-type { border-bottom: none; padding-bottom: 6px; }
	.replies {
		margin: 13px 0 0 45px;
		display: flex;
		flex-direction: column;
		gap: 13px;
	}
	.answer { min-width: 0; }
	.actions { align-items: center; gap: 10px; margin-top: -4px; flex-wrap: wrap; }
	.actions .toggle {
		min-height: 36px;
		gap: 6px;
		font-size: 13px;
		color: #52525b;
		font-weight: 500;
	}
	.actions .fold-replies { margin-left: auto; flex: none; }
	.rule { width: 18px; height: 1px; background: #d4d4d8; flex: none; }
	.toggle .center { transition: transform 180ms ease; }
	.up { transform: rotate(180deg); }
	@media (max-width: 360px) {
		.replies { margin-left: 34px; }
	}
</style>
