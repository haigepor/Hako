<template>
	<view class="comment" :class="{ nested }">
		<view class="body" :class="{ folded: long && !expanded }"><text selectable>{{ content }}</text></view>
		<button v-if="long" class="row fold" :aria-expanded="expanded" hover-class="none" @click="expanded = !expanded">
			{{ expanded ? '收起全文' : '展开全文' }}
			<view class="center" :class="{ up: expanded }"><hako-icon name="down" :size="13" :color="theme.accent" /></view>
		</button>
	</view>
</template>

<script setup lang="ts">
	import { computed, getCurrentInstance, onMounted, ref, watch } from 'vue'
	import { commentEmoji } from '@/utils/comment-emoji'
	import { useTheme } from '@/composables/useTheme'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'

	const props = defineProps<{ text: string; nested?: boolean }>()
	const { theme } = useTheme()
	const expanded = ref(false)
	const content = computed(() => commentEmoji(props.text.trim()) || '此条没有文字内容')
	const owner = getCurrentInstance()?.proxy
	const long = ref(false)
	async function measure() {
		expanded.value = false
		long.value = false
		const text = content.value
		if (text.length < 24 && !text.includes('\n')) return
		await owner?.$nextTick()
		uni.createSelectorQuery().in(owner).select('.body').boundingClientRect(rect => {
			if (rect && !Array.isArray(rect) && rect.height && text === content.value) {
				long.value = rect.height > (props.nested ? 3 * 22 : 5 * 24) + 1
			}
		}).exec()
	}
	onMounted(measure)
	watch([content, () => props.nested], measure)
</script>

<style scoped>
	.comment { font-size: 15px; line-height: 24px; color: #26272b; }
	.comment.nested { font-size: 14px; line-height: 22px; }
	.body { display: block; white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; }
	.folded { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 5; overflow: hidden; }
	.nested .folded { -webkit-line-clamp: 3; }
	.comment .fold { gap: 3px; color: var(--accent); font-size: 13px; min-height: 44px; margin: -4px 0 -6px; font-weight: 500; }
	.up { transform: rotate(180deg); }
</style>
