<template>
	<view>
		<view class="heading">{{ exclude ? '作者的其他笔记' : '全部笔记' }}</view>
		<hako-skeleton v-if="busy && !items.length" layout="grid" label="正在加载内容" />
		<hako-xhs-grid :items="visible" />
		<button hover-class="none" v-if="more || limit < posts.length" class="touch center accent" :disabled="busy" @click="next">
			{{ busy ? '正在加载…' : failed ? '笔记加载失败，点此重试' : '加载更多笔记' }}
		</button>
		<view v-else-if="!posts.length" class="touch center muted">暂无其他笔记</view>
	</view>
</template>
<script setup lang="ts">
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { computed, ref, onMounted } from 'vue'
	import HakoXhsGrid from '@/components/hako-xhs-grid/hako-xhs-grid.vue'
	import { userNotes } from '@/api/xhs'
	import { useXhsPage } from './use-xhs-page'
	const props = defineProps<{ authorId: string; exclude?: string }>()
	const { items, more, busy, failed, load } = useXhsPage(async cursor => {
		const result = await userNotes(props.authorId, cursor)
		if (result.source === 'archive') throw new Error('博主笔记暂不可用')
		return result
	})
	const limit = ref(props.exclude ? 4 : 30)
	const posts = computed(() => items.value.filter(item => item.id !== props.exclude))
	const visible = computed(() => posts.value.slice(0, limit.value))
	async function next() {
		if (limit.value < posts.value.length) {
			limit.value += 30
			return
		}
		await load()
		if (!failed.value) limit.value += 30
	}
	onMounted(load)
</script>
<style scoped>
	.heading { margin-bottom: 12px; }
	.touch { width: 100%; }
</style>
