<template>
	<view class="comment-line" :class="{ nested }">
		<view class="portrait" aria-hidden="true">
			<image v-if="avatar && !failed" class="photo" mode="aspectFill" :src="avatar" lazy-load @error="failed = true" />
			<image v-else class="portraits" :src="artwork + 'ideas/portraits.png'" :style="portrait" />
		</view>
		<view class="fill">
			<view class="row identity">
				<text class="nickname ellipsis">{{ displayText(entry.author.name) || '读者' }}</text>
				<template v-if="target">
					<text class="to">回复</text>
					<text class="nickname ellipsis">{{ displayText(target) }}</text>
				</template>
				<view v-if="entry.likes" class="row appreciation" :aria-label="entry.likes + ' 个赞'">
					<hako-icon name="heart" :size="15" color="#81848d" />{{ amount(entry.likes) }}
				</view>
			</view>
			<text selectable class="comment-copy">{{ displayText(entry.content) || '此条没有文字内容' }}</text>
			<view v-if="info" class="metadata">{{ info }}</view>
		</view>
	</view>
</template>
<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { computed, ref, type PropType } from 'vue'
	import { mediaUrl, type Comment, type Reply } from '@/api/xhs'
	import { displayText, amount, dateLabel } from '@/utils/xhs'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	const props = defineProps({
		entry: { type: Object as PropType<Comment | Reply>, required: true },
		nested: Boolean
	})
	const failed = ref(false)
	const avatar = computed(() => mediaUrl(props.entry.author.avatar))
	const target = computed(() => 'replyTo' in props.entry && props.entry.replyTo)
	const info = computed(() => [dateLabel(props.entry.createdAt), props.entry.ipLocation].filter(Boolean).join(' · '))
	const portrait = computed(() => {
		const key = props.entry.author.id || props.entry.id
		const slot = Array.from(key).reduce((n, ch) => (n * 5 + ch.charCodeAt(0)) % 12, 0)
		return { left: -(slot % 4) * 100 + '%', top: -Math.floor(slot / 4) * 100 + '%' }
	})
</script>
<style scoped>
	.comment-line { display: flex; gap: 12px; align-items: flex-start; }
	.portrait { position: relative; width: 36px; height: 36px; border-radius: 50%; overflow: hidden; background: #f5f7fb; flex: none; }
	.photo { width: 100%; height: 100%; }
	.portraits { position: absolute; width: 400%; height: 300%; }
	.identity { gap: 6px; min-height: 20px; font-size: 14px; color: #525663; }
	.nickname { min-width: 0; font-weight: 600; }
	.to { color: #93959e; font-size: 12px; flex: none; }
	.appreciation { margin-left: auto; gap: 4px; color: #71717a; font-size: 12px; flex: none; }
	.comment-copy { display: block; color: #18181b; margin-top: 4px; font-size: 15px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
	.metadata { margin-top: 5px; font-size: 12px; line-height: 18px; color: #787b85; }
	.nested { gap: 8px; }
	.nested .portrait { width: 26px; height: 26px; }
	.nested .identity { font-size: 13px; }
	.nested .comment-copy { font-size: 14px; margin-top: 2px; }
</style>
