<template>
	<button class="post" hover-class="none" @click="openXhs('note', item.id)">
		<view class="flow-cover" :style="{ paddingTop: (frame || 125) + '%' }">
			<view class="flow-image">
				<hako-photo :src="item.cover ? mediaUrl(item.cover) : artwork + 'life/flowers.jpg'" />
			</view>
			<view v-if="item.type === 'video'" class="center video" aria-label="视频笔记">
				<hako-icon name="play" :size="16" color="white" />
			</view>
		</view>
		<view class="flow-title">{{ displayText(item.title) || 'haok 笔记' }}</view>
		<view class="flow-meta">
			<text class="flow-author">{{ displayText(item.author.name) || (item.archiveId ? '已收录笔记' : 'haok') }}</text>
			<template v-if="item.likes !== null">
				<hako-icon name="heart" color="#71717a" :size="15" />{{ amount(item.likes) }}
			</template>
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
	button.post { display: block; width: 100%; border-radius: 16px; overflow: hidden; background: white; padding-bottom: 12px; text-align: left; }
	.video { position: absolute; right: 8px; top: 8px; border-radius: 50%; background: #1118; width: 28px; height: 28px; }
</style>
