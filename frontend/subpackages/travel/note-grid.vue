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
		</view>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { waterfall } from '@/utils/waterfall'
	import type { Note } from './discover'
	import { openNote, useNoteActions } from './note-actions'

	const props = defineProps({ items: { type: Array as PropType<Note[]>, required: true } })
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
	.flow-grid { gap: 12px; }
	.flow-grid .flow-card { background: transparent; box-shadow: none; border-radius: 0; margin-bottom: 4px; }
	.flow-cover { border-radius: 15px; }
	.flow-title { margin: 9px 2px 7px; font-size: 15px; color: #152339; font-weight: 630; line-height: 1.45; }
	.flow-meta { padding: 0 2px; color: #647388; }
	.flow-meta .flow-action { margin-right: 0; padding-right: 0; }
</style>
