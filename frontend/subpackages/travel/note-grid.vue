<template>
	<view class="flow-grid">
		<view v-for="(column,i) in columns" :key="i" class="flow-column">
			<view v-for="item in column" :key="item.id" class="flow-card">
				<button class="flow-read" hover-class="none" @click="openNote(item.id)">
					<view class="flow-cover" :style="{ paddingTop: item.frame + '%' }">
						<image v-if="item.cover && !broken[item.id]" :src="item.cover" class="flow-image"
							mode="aspectFill" lazy-load @error="broken[item.id] = true" />
						<view v-else class="center flow-image excerpt"><text>{{ item.content.slice(0,90) || item.title }}</text></view>
					</view>
					<view class="flow-title">{{ item.title }}</view>
				</button>
				<view class="flow-meta">
					<image v-if="item.author.avatar && !broken['a'+item.id]" :src="item.author.avatar" class="flow-face" mode="aspectFill" lazy-load @error="broken['a'+item.id] = true" />
					<view v-else class="flow-face"><hako-icon name="user" color="#71717a" :size="14" /></view>
					<text class="flow-author">{{ item.author.name }}</text>
					<button hover-class="none" class="flow-action" :aria-label="actions.states[item.id]?.liked ? '取消点赞' : '点赞'"
						:disabled="actions.pending[item.id]" @click="actions.update(item.id,'like')">
						<hako-icon :name="actions.states[item.id]?.liked ? 'heartOn' : 'heart'" :size="16" :color="actions.states[item.id]?.liked ? theme.accent : '#647083'" />
						{{ actions.states[item.id]?.likes ?? item.likes }}
					</button>
				</view>
			</view>
			<hako-skeleton v-if="loading" layout="feed-card" label="正在加载更多笔记" />
		</view>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, type PropType } from 'vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { waterfall } from '@/utils/waterfall'
	import type { Note } from './discover'
	import { openNote, useNoteActions } from './note-actions'

	const props = defineProps({ loading: Boolean, items: { type: Array as PropType<Note[]>, required: true } })
	const { theme } = useTheme()
	const actions = useNoteActions()
	const broken = ref<Record<string, boolean>>({})
	const columns = computed(() => waterfall(props.items))
</script>

<style scoped>
	@import './travel.css';
	@import '../../styles/waterfall.css';
	.flow-grid { gap: 12px; }
	.flow-grid .flow-card { margin-bottom: 12px; padding-bottom: 0; border-radius: 18px; box-shadow: 0 2px 8px rgba(24,24,27,.03); }
	.flow-cover { border-radius: 18px 18px 0 0; }
	.flow-title { margin: 10px 10px 0; line-height: 1.45; font-weight: 650; text-wrap: balance; }
	.flow-meta { padding: 0 9px; gap: 5px; color: #52525b; }
	.flow-meta .flow-action { margin: 0; padding: 0; min-width: 44px; height: 44px; gap: 3px; font-variant-numeric: tabular-nums; }
	.excerpt { box-sizing: border-box; padding: 14px; background: linear-gradient(135deg, #ffffff, var(--tint)); }
	.excerpt text { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden; white-space: normal; font-size: 14px; line-height: 21px; color: #3f3f46; }
	.flow-meta .flow-author { flex: 1; min-width: 0; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.flow-meta .flow-action { flex: none; font-size: 12px; }
</style>
