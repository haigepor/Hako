<template>
	<view class="thread">
		<xhs-message :entry="comment" />
		<view v-if="items.length || more" class="replies">
			<template v-if="expanded">
				<view v-for="reply in items" :key="reply.id" class="answer">
					<xhs-message :entry="reply" nested />
				</view>
			</template>
			<view class="row actions">
				<button class="row toggle" :disabled="busy" :aria-expanded="expanded" hover-class="pressed" @click="toggle">
					<view class="rule" />
					{{ label }}
					<view v-if="!busy" class="center" :class="{ up: expanded && !more }">
						<hako-icon name="down" :size="13" color="#666b77" />
					</view>
				</button>
				<button v-if="expanded && more && items.length" class="row toggle collapse" hover-class="pressed" @click="expanded = false">
					收起<view class="center up"><hako-icon name="down" :size="13" color="#666b77" /></view>
				</button>
			</view>
		</view>
	</view>
</template>
<script setup lang="ts">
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
	const expanded = ref(!!row.replies.length)
	const { items, busy, failed, more, load } = useXhsPage(
		cursor => replies(props.noteId, row.id, cursor),
		{ items: row.replies, cursor: row.repliesCursor, hasMore: row.repliesHasMore, source: row.id.startsWith('archive-') ? 'archive' : 'live' }
	)
	const label = computed(() => {
		if (busy.value) return '正在加载…'
		if (!expanded.value) return '展开 ' + row.repliesCount + ' 条回复'
		if (failed.value) return '回复加载失败，重试'
		return more.value ? '查看更多回复 · 共 ' + row.repliesCount + ' 条' : '收起回复'
	})
	function toggle() {
		if (!expanded.value) {
			expanded.value = true
			if (!items.value.length) void load()
		} else if (more.value) void load()
		else expanded.value = false
	}
</script>
<style scoped>
	.thread { padding: 18px 0; border-bottom: 1px solid var(--line); }
	.replies { margin: 0 0 -10px 48px; }
	.answer { padding-top: 16px; }
	.actions { align-items: center; gap: 8px; }
	.actions .toggle { min-height: 44px; gap: 6px; font-size: 13px; color: #656977; font-weight: 500; }
	.actions .collapse { margin-left: auto; min-width: 44px; flex: none; }
	.rule { width: 20px; height: 1px; background: #c9cbd2; }
	.up { transform: rotate(180deg); }
</style>
