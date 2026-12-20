<template>
	<view class="travel flow-grid">
		<view v-for="(column,i) in columns" :key="i" class="flow-column">
			<button v-for="card in column" :key="card.map.id" class="flow-card" hover-class="pressed" @click="openAtlas(card.map)">
				<view class="flow-cover" :style="{ paddingTop: card.frame + '%' }">
					<image v-if="card.map.coverUrl && !broken[card.map.id]" class="flow-image" :src="card.map.coverUrl"
						mode="aspectFit" lazy-load @error="broken[card.map.id] = true" />
					<image v-else class="flow-image" :src="art('folded-map')" mode="aspectFit" />
				</view>
				<view class="flow-title">{{ card.title }}</view>
				<view v-if="card.days" class="flow-meta duration">
					<hako-icon name="calendar" :size="14" :color="theme.accent" />建议游玩 {{ card.days }} 天
				</view>
				<view class="flow-meta">
					<hako-icon :name="card.traveler ? 'user' : 'pin'" :aria-label="card.traveler ? '旅行者地图' : '地图'" :size="14" :color="theme.accent" />
					<text class="grow">{{ card.summary }}</text>
					<view v-if="card.map.likes" class="row likes"><hako-icon name="heart" color="#71717a" :size="14" />{{ card.map.likes }}</view>
				</view>
			</button>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import type { MapSummary } from '@/api/atlas'
	import { useTheme } from '@/composables/useTheme'
	import { waterfall } from '@/utils/waterfall'
	import { art } from './guide'
	import { openAtlas } from './map-directory'

	const props = defineProps({ items: { type: Array as PropType<MapSummary[]>, required: true } })
	const { theme } = useTheme()
	const broken = ref<Record<string, boolean>>({})

	function cardFor(map: MapSummary) {
		return {
			map, title: map.title, traveler: map.origin === 'user',
			summary: map.count ? map.count + ' 个地点' : map.layerCount + ' 个图层',
			days: /[一二三四五六七八九十0-9]\s*(天|日游)/.test(map.title) ? 0 : map.durationDays
		}
	}

	// 目录是带字横版海报，完整展示；单独一行游玩天数也计入列高。
	const columns = computed(() => waterfall(props.items.map(cardFor), () => 0.7, card => card.days ? 14 : 0))
</script>

<style scoped>
	@import './travel.css';
	@import '../../styles/waterfall.css';
	.duration { margin-bottom: 4px; }
	.likes { flex: none; gap: 3px; }
</style>
