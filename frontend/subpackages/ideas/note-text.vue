<template>
	<view class="prose">
		<view v-if="heading" class="headline">{{ displayText(heading) }}</view>
		<view v-if="content" class="body-wrap">
			<text selectable class="body">{{ displayText(long && !expanded ? excerpt + '…' : content) }}</text>
			<button
				hover-class="none"
				v-if="long"
				class="row expand-link"
				:aria-expanded="expanded"
				@click="expanded = !expanded"
			>
				<text>{{ expanded ? '收起' : '展开全文' }}</text>
				<hako-icon name="down" :size="14" color="#71717a" :class="{ flipped: expanded }" />
			</button>
		</view>
		<view v-if="tags.length" class="tags-wrap">
			<text v-for="(tag, i) in shownTags" :key="i" class="tag-chip">
				#{{ displayText(tag) }}
			</text>
			<button
				hover-class="none"
				v-if="hasExtraTags"
				class="center tag-more"
				@click="showAllTags = !showAllTags"
			>
				{{ showAllTags ? '收起' : '+' + (tags.length - MAX_TAGS) }}
			</button>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { displayText } from '@/utils/xhs'

	const MAX_TAGS = 6
	const props = defineProps<{ title: string; body: string; tags: string[] }>()
	const expanded = ref(false)
	const showAllTags = ref(false)

	const rawTitle = computed(() => props.title.trim())

	const heading = computed(() => {
		if (rawTitle.value) {
			const stripped = rawTitle.value.replace(/[\s「『【《（(\[“‘]+$/u, '').trim()
			if (stripped && stripped !== rawTitle.value && props.body.trim().startsWith(stripped)) {
				return stripped
			}
			return rawTitle.value
		}
		return props.body.match(/^.{1,44}?(?:[。！？]|(?=\n|$))/u)?.[0] || ''
	})

	const content = computed(() => {
		const text = props.body.trim()
		if (!text) return ''
		if (rawTitle.value) {
			if (text === rawTitle.value || text === heading.value) return ''
			const lines = text.split('\n')
			const first = lines[0]?.trim() || ''
			if (first && (first === heading.value || first === rawTitle.value)) {
				return lines.slice(1).join('\n').trim()
			}
			return text
		}
		return text.slice(heading.value.length).trim()
	})

	const excerpt = computed(() =>
		Array.from(content.value).slice(0, 170).join('').split('\n').slice(0, 6).join('\n')
	)
	const long = computed(() => content.value !== excerpt.value)
	const hasExtraTags = computed(() => props.tags.length > MAX_TAGS)
	const shownTags = computed(() =>
		hasExtraTags.value && !showAllTags.value ? props.tags.slice(0, MAX_TAGS) : props.tags
	)
</script>

<style scoped>
	.prose { overflow-wrap: anywhere; }
	.headline {
		font-size: 20px;
		line-height: 1.44;
		font-weight: 700;
		color: #18181b;
		letter-spacing: -0.01em;
	}
	.body-wrap { margin-top: 12px; }
	.body {
		font-size: 15.5px;
		display: block;
		line-height: 1.82;
		color: #27272a;
		white-space: pre-wrap;
	}
	.expand-link {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		margin-top: 6px;
		min-height: 32px;
		font-size: 14px;
		font-weight: 500;
		color: #71717a;
	}
	.flipped { transform: rotate(180deg); }
	.tags-wrap {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 14px;
	}
	.tag-chip {
		display: inline-flex;
		align-items: center;
		height: 28px;
		padding: 0 11px;
		border-radius: 999px;
		background: var(--tint);
		color: var(--accent);
		font-size: 12.5px;
		font-weight: 500;
		line-height: 1;
		box-sizing: border-box;
	}
	.tag-more {
		height: 28px;
		padding: 0 10px;
		border-radius: 999px;
		background: #f4f4f5;
		color: #71717a;
		font-size: 12px;
		font-weight: 500;
		box-sizing: border-box;
	}
</style>
