<template>
	<view class="travel catalog">
		<button v-for="(card,i) in cards" :key="card.map.id" class="row map-card" :class="{ lead: !i }" hover-class="none" @click="openAtlas(card.map)">
			<image class="cover" mode="aspectFill"
				:src="!broken[card.map.id] && card.map.coverUrl || fallbackCover" :lazy-load="!!i"
				@error="broken[card.map.id] = true" />
			<view class="grow copy">
				<view class="title">{{ card.title }}</view>
				<view class="row info">
					<hako-icon v-if="card.traveler" name="user" aria-label="旅行者地图" :size="14" :color="theme.accent" />
					<text v-if="card.days">建议 {{ card.days }} 天 ·</text>{{ card.summary }}
					<view v-if="card.map.likes" class="row"><hako-icon name="heart" color="#627389" :size="14" />{{ card.map.likes }}</view>
				</view>
			</view>
			<view class="center go"><hako-icon :name="i ? 'next' : 'arrow'" :size="i ? 16 : 19" :color="i ? '#8296a9' : theme.accent" /></view>
		</button>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import type { MapSummary } from './atlas'
	import { useTheme } from '@/composables/useTheme'
	import { fallbackCover } from './breeze'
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

	const cards = computed(() => props.items.map(cardFor))
</script>

<style scoped>
	@import './travel.css';
	.catalog .map-card { width: 100%; gap: 13px; margin-bottom: 15px; text-align: left; }
	.cover { width: 68px; height: 68px; border-radius: 13px; background: white; flex: none; }
	.copy { display: flex; flex-direction: column; gap: 6px; }
	.title { font-size: 16px; font-weight: 650; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
	.info { font-size: 13px; color: #627389; flex-wrap: wrap; }
	.catalog .lead { padding:12px; border-radius:20px; background:white; box-shadow:0 4px 14px #1c4c8f08; }
	.lead .cover { width:88px; height:88px; border-radius:15px; }
	.lead .title { font-size:17px; line-height:1.4; }
	.lead .go { flex:none; width:34px; height:34px; border-radius:50%; background:var(--tint); }
	@media (max-width:360px) {
		.catalog .lead { padding:10px; gap:10px; }
		.lead .cover { width:70px; height:70px; }
	}
</style>
