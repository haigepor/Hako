<template>
	<view class="thread">
		<xhs-message :entry="comment" />
		<view v-if="items.length || more" class="replies">
			<view v-for="reply in visible" :key="reply.id" class="answer">
				<xhs-message :entry="reply" nested />
			</view>
			<view v-if="items.length > 1 || more" class="row actions">
				<hako-comments-loading v-if="busy" replies />
				<button v-else class="row toggle" :aria-expanded="expanded" hover-class="none" @click="toggle">
					<view class="rule" />
					{{ label }}
					<view class="center" :class="{ up: expanded && !more }">
						<hako-icon name="down" :size="13" color="#656977" />
					</view>
				</button>
				<button v-if="expanded && more && items.length > 1" class="row toggle fold-replies" hover-class="none" @click="expanded = false">
					收起<view class="center up"><hako-icon name="down" :size="13" color="#666b77" /></view>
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
		comment: { type: Object as PropType<Comment>, required: true }
	})
	const row = props.comment
	const expanded = ref(false)
	const { items, busy, failed, more, load } = useXhsPage(
		cursor => replies(props.noteId, row.id, cursor),
		{ items: row.replies, cursor: row.repliesCursor, hasMore: row.repliesHasMore, source: row.id.startsWith('archive-') ? 'archive' : 'live' }
	)
	const visible = computed(() => expanded.value ? items.value : items.value.slice(0, 1))
	const label = computed(() => {
		if (failed.value && expanded.value) return '加载失败，重新尝试'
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
	.thread { padding: 18px 0; border-bottom: 1px solid var(--line); }
	.replies { margin: 12px 0 0 48px; padding: 0 12px 10px; background: #f7f8fa; border-radius: 4px 16px 16px; }
	.answer { padding-top: 12px; }
	.actions { align-items: center; gap: 8px; margin-bottom: -8px; flex-wrap: wrap; }
	.actions .toggle { min-height: 44px; gap: 6px; font-size: 13px; color: #535f77; font-weight: 600; }
	.actions .fold-replies { margin-left: auto; min-width: 44px; flex: none; }
	.rule { width: 14px; height: 1px; background: #c9cbd2; }
	.up { transform: rotate(180deg); }
	@media (max-width: 360px) {
		.replies { margin-left: 24px; padding: 0 10px 10px; }
	}
</style>
