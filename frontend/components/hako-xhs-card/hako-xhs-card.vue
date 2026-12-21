<template>
	<button class="post" hover-class="none" @click="openXhs('note', item.id)">
		<view class="flow-cover" :style="{ paddingTop: (frame || 125) + '%' }">
			<view class="flow-image">
				<hako-photo :src="item.cover ? mediaUrl(item.cover) : artwork + 'life/flowers.jpg'" />
			</view>
			<view v-if="item.type === 'video'" class="center video-badge" aria-label="视频笔记">
				<hako-icon name="play" :size="14" color="#ffffff" />
			</view>
		</view>
		<view class="flow-title">{{ displayText(item.title) || 'haok 笔记' }}</view>
		<view class="flow-meta">
			<text class="flow-author">{{ displayText(item.author.name) || (item.archiveId ? '已收录笔记' : 'haok') }}</text>
			<view v-if="item.likes !== null" class="likes-wrap">
				<hako-icon name="heart" color="#9ca3af" :size="14" />
				<text class="likes-num">{{ amount(item.likes) }}</text>
			</view>
		</view>
	</button>
</template>
<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { mediaUrl, type LiveCard } from '@/api/xhs'
	import { displayText, amount, openXhs } from '@/utils/xhs'
	import type { PropType } from 'vue'
	defineProps({ frame: Number, item: { type: Object as PropType<LiveCard>, required: true } })
</script>
<style scoped>
	@import '../../styles/waterfall.css';
	.post {
		display: block;
		width: 100%;
		border-radius: 14px;
		overflow: hidden;
		background: #ffffff;
		padding-bottom: 11px;
		text-align: left;
		box-shadow: 0 1px 2px rgba(24, 24, 27, 0.03), 0 4px 12px rgba(24, 24, 27, 0.03);
	}
	.video-badge {
		position: absolute;
		right: 8px;
		top: 8px;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background: rgba(16, 17, 22, 0.52);
		border: 1px solid rgba(255, 255, 255, 0.24);
		-webkit-backdrop-filter: blur(8px);
		backdrop-filter: blur(8px);
	}
	.likes-wrap {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		flex: none;
		color: #71717a;
	}
	.likes-num {
		font-size: 12px;
		font-variant-numeric: tabular-nums;
	}
</style>
