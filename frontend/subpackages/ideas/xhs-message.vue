<template>
	<view class="comment-line" :class="{ nested }">
		<view class="portrait" aria-hidden="true">
			<image v-if="avatar && !failed" class="photo" mode="aspectFill" :src="avatar" lazy-load @error="failed = true" />
			<image v-else class="portraits" :src="artwork + 'ideas/portraits.png'" :style="portrait" />
		</view>
		<view class="fill content-col">
			<view class="row identity">
				<text class="nickname ellipsis">{{ displayText(entry.author.name) || '读者' }}</text>
				<text v-if="isAuthor" class="author-tag">作者</text>
				<template v-if="target">
					<text class="to">回复</text>
					<text class="target-name ellipsis">{{ displayText(target) }}</text>
				</template>
			</view>
			<hako-comment-text class="comment-copy" :text="displayText(entry.content)" :nested="nested" />
			<view v-if="info" class="metadata">{{ info }}</view>
		</view>
		<view v-if="entry.likes" class="like-col" :aria-label="entry.likes + ' 个赞'">
			<hako-icon name="heart" :size="nested ? 15 : 17" color="#71717a" />
			<text class="like-num">{{ amount(entry.likes) }}</text>
		</view>
	</view>
</template>

<script setup lang="ts">
	import HakoCommentText from '@/components/hako-comment-text/hako-comment-text.vue'
	import { artwork } from '@/utils/artwork'
	import { computed, ref, watch, type PropType } from 'vue'
	import { mediaUrl, type Comment, type Reply } from '@/api/xhs'
	import { displayText, amount, dateLabel } from '@/utils/xhs'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'

	const props = defineProps({
		entry: { type: Object as PropType<Comment | Reply>, required: true },
		authorId: String,
		nested: Boolean
	})
	const failed = ref(false)
	const avatar = computed(() => mediaUrl(props.entry.author.avatar))
	watch(avatar, () => { failed.value = false })
	const isAuthor = computed(() => !!(props.authorId && props.entry.author.id && props.entry.author.id === props.authorId))
	const target = computed(() => 'replyTo' in props.entry && props.entry.replyTo)
	const info = computed(() => [dateLabel(props.entry.createdAt), props.entry.ipLocation].filter(Boolean).join(' '))
	const portrait = computed(() => {
		const key = props.entry.author.id || props.entry.id
		const slot = Array.from(key).reduce((n, ch) => (n * 5 + ch.charCodeAt(0)) % 12, 0)
		return { left: -(slot % 4) * 100 + '%', top: -Math.floor(slot / 4) * 100 + '%' }
	})
</script>

<style scoped>
	.comment-line { display: flex; gap: 11px; align-items: flex-start; }
	.portrait {
		position: relative;
		width: 34px;
		height: 34px;
		border-radius: 50%;
		overflow: hidden;
		background: #f4f4f5;
		flex: none;
	}
	.photo { width: 100%; height: 100%; }
	.portraits { position: absolute; width: 400%; height: 300%; }
	.content-col { min-width: 0; }
	.identity { gap: 6px; min-height: 19px; font-size: 13px; color: #71717a; flex-wrap: nowrap; }
	.nickname { min-width: 0; font-weight: 500; color: #71717a; }
	.author-tag {
		flex: none;
		padding: 1px 6px;
		border-radius: 6px;
		background: var(--tint);
		color: var(--accent);
		font-size: 10.5px;
		font-weight: 600;
		line-height: 16px;
	}
	.to { color: #a1a1aa; font-size: 12px; flex: none; }
	.target-name { min-width: 0; font-size: 12.5px; font-weight: 500; color: #71717a; }
	.comment-copy { display: block; margin-top: 3px; color: #18181b; font-size: 14.5px; line-height: 1.62; }
	.metadata { margin-top: 5px; font-size: 12px; line-height: 16px; color: #a1a1aa; font-variant-numeric: tabular-nums; }
	.like-col {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: flex-start;
		gap: 2px;
		min-width: 28px;
		padding-top: 3px;
		flex: none;
	}
	.like-num {
		font-size: 11.5px;
		line-height: 14px;
		color: #71717a;
		font-variant-numeric: tabular-nums;
	}
	.nested { gap: 9px; }
	.nested .portrait { width: 24px; height: 24px; }
	.nested .identity { font-size: 12.5px; }
	.nested .comment-copy { font-size: 14px; margin-top: 2px; }
</style>
