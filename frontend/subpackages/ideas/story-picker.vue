<template>
	<hako-sheet title="关联已有日常" @close="emit('close')">
		<scroll-view scroll-y class="stories" @scrolltolower="more">
			<button v-for="story in stories" :key="story.id" class="row pick" :disabled="busy" hover-class="none" @click="emit('select',story.id)">
				<view v-if="story.photo" class="media thumb"><hako-photo :src="story.photo" /></view>
				<view v-else class="center media thumb"><hako-icon name="book" color="#71717a" /></view>
				<view class="fill">
					<view class="ellipsis">{{ story.title }}</view>
					<view class="muted">{{ story.time }}</view>
				</view>
				<hako-icon name="next" color="#71717a" :size="16" />
			</button>
			<hako-skeleton v-if="loading" layout="dish" label="正在读取日常" />
			<button hover-class="none" v-else-if="failed || hasMore" class="center link load" @click="more">{{ failed ? '加载失败，点此重试' : '更早的日常' }}</button>
			<view v-else-if="!stories.length" class="empty">还没有发布过日常</view>
		</scroll-view>
		<button hover-class="none" class="pill soft" :disabled="busy" @click="emit('create')">写日常并关联</button>
	</hako-sheet>
</template>

<script setup lang="ts">
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { ref, onMounted } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { timeline, type Story } from '@/api/records'
	import { ApiError } from '@/api/request'
	import { useSpace } from '@/stores/space'

	const props = defineProps<{ spaceId:string; busy:boolean }>()
	const emit = defineEmits<{ close:[]; select:[id:string]; create:[] }>()
	const space = useSpace()
	const stories = ref<Story[]>([])
	const loading = ref(false)
	const failed = ref(false)
	const hasMore = ref(true)
	let offset = 0
	onMounted(more)
	async function more() {
		if (loading.value || !hasMore.value) return
		failed.value = false
		loading.value = true
		try {
			const page = await timeline(props.spaceId,offset)
			const seen = new Set(stories.value.map(s => s.id))
			stories.value.push(...page.items.filter(s => !s.draft && !seen.has(s.id)))
			offset += page.items.length
			hasMore.value = page.items.length > 0 && offset < page.total
		} catch (error) {
			if (error instanceof ApiError && error.code === 'couple_not_found' && props.spaceId === space.pair?.id) space.update(null)
			failed.value = true
		} finally {
			loading.value = false
		}
	}
</script>

<style scoped>
	.stories { height: 52vh; margin-bottom: 14px; }
	.stories .pick { gap: 12px; width: 100%; padding: 10px 0; }
	.pick + .pick { border-top: 1px solid var(--line); }
	.pick .thumb { width: 52px; height: 52px; border-radius: 12px; }
	.load { width: 100%; }
</style>
