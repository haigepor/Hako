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
					<view v-else class="flow-face"><hako-icon name="user" color="#76849a" :size="14" /></view>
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
	.excerpt { box-sizing: border-box; padding: 12px; background: linear-gradient(135deg,#fff,var(--tint)); }
	.excerpt text { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden; white-space: normal; font-size: 14px; line-height: 21px; color: #42526b; }
</style>
