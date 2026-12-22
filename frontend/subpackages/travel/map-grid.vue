<template>
	<view class="travel catalog">
		<button v-for="(card,i) in cards" :key="card.map.id" class="row map-card" :class="{ lead: !i }" hover-class="none" @click="openAtlas(card.map)">
			<image v-if="!i" class="scene" mode="aspectFill" :src="mapArt(card.title, true)" />
			<image v-else-if="card.cover && !broken[card.map.id]" class="cover" mode="aspectFill" :src="card.cover"
				lazy-load @error="broken[card.map.id] = true" />
			<image v-else class="cover" mode="aspectFill" :src="breeze('coast')" />
			<view class="grow copy">
				<view class="title">{{ card.title }}</view>
				<view class="row info">
					<hako-icon v-if="card.traveler" name="user" aria-label="旅行者地图" :size="14" :color="i ? theme.accent : '#fff'" />
					<text v-if="card.days">建议 {{ card.days }} 天 ·</text>{{ card.summary }}
					<view v-if="card.map.likes" class="row"><hako-icon name="heart" :color="i ? '#627389' : '#fff'" :size="14" />{{ card.map.likes }}</view>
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
	import { breeze, mapArt } from './breeze'
	import { openAtlas } from './map-directory'

	const props = defineProps({ items: { type: Array as PropType<MapSummary[]>, required: true } })
	const { theme } = useTheme()
	const broken = ref<Record<string, boolean>>({})

	function cardFor(map: MapSummary) {
		return {
			map, title: map.title, traveler: map.origin === 'user',
			cover: map.origin === 'user' && map.coverUrl ? map.coverUrl : mapArt(map.title) || breeze('lake'),
			summary: map.count ? map.count + ' 个地点' : map.layerCount + ' 个图层',
			days: /[一二三四五六七八九十0-9]\s*(天|日游)/.test(map.title) ? 0 : map.durationDays
		}
	}

	const cards = computed(() => props.items.map(cardFor))
</script>

<style scoped>
	@import './travel.css';
	.catalog .map-card { width: 100%; gap: 13px; margin-bottom: 15px; text-align: left; }
	.cover { width: 82px; height: 62px; border-radius: 13px; background: white; flex: none; }
	.copy { display: flex; flex-direction: column; gap: 6px; }
	.title { font-size: 16px; font-weight: 650; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
	.info { font-size: 13px; color: #627389; flex-wrap: wrap; }
	.lead { position: relative; border-radius: 18px; height: min(45vw,205px); align-items: flex-end; padding: 17px; overflow: hidden; color: white; }
	.scene,.lead::before { position: absolute; inset: 0; height: 100%; width: 100%; }
	.lead::before { content: ''; z-index: 1; background: linear-gradient(transparent 20%,#042141b5); }
	.lead .copy,.lead .go { position: relative; z-index: 2; }
	.lead .copy { flex-direction: column-reverse; }
	.lead .info { color: white; }
	.lead .title { font-size: 21px; line-height: 1.3; }
	.lead .go { width: 34px; height: 34px; border-radius: 50%; background: white; }
</style>
