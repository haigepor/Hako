<template>
	<view class="prose">
		<view v-if="heading" class="headline">{{ displayText(heading) }}</view>
		<text v-if="content" selectable class="body">{{ displayText(long && !expanded ? excerpt + '…' : content) }}</text>
		<button hover-class="none" v-if="long" class="touch accent" :aria-expanded="expanded" @click="expanded = !expanded">{{ expanded ? '收起' : '展开全文' }}</button>
		<view v-if="tags.length" class="chips">
			<text v-for="(tag,i) in tags" :key="i" class="soft tag">#{{ displayText(tag) }}</text>
		</view>
	</view>
</template>
<script setup lang="ts">
	import { displayText } from '@/utils/xhs'
	import { computed, ref } from 'vue'
	const props = defineProps<{ title: string; body: string; tags: string[] }>()
	const expanded = ref(false)
	const heading = computed(() => props.title.trim() || props.body.match(/^.{1,44}?(?:[。！？]|(?=\n|$))/u)?.[0] || '')
	const content = computed(() => {
		if (props.title) return props.body === props.title ? '' : props.body
		return props.body.slice(heading.value.length).trim()
	})
	const excerpt = computed(() => Array.from(content.value).slice(0, 180).join('').split('\n').slice(0, 8).join('\n'))
	const long = computed(() => content.value !== excerpt.value)
</script>
<style scoped>
	.prose { overflow-wrap: anywhere; }
	.headline { font-size: 22px; line-height: 1.42; font-weight: 700; letter-spacing: .2px; }
	.body { margin-top: 12px; font-size: 16px; display: block; line-height: 1.75; white-space: pre-wrap; }
	.chips { margin-top: 14px; }
	.tag { font-size: 13px; font-weight: 500; padding: 5px 10px; border-radius: 16px; }
</style>
