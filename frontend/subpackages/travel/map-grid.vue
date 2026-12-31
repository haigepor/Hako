<template>
	<view class="travel catalog">
		<button v-for="(card,i) in cards" :key="card.map.id" class="map-card" :class="{ compact: !card.featured }" hover-class="none" @click="openAtlas(card.map)">
			<image class="cover" :mode="!card.featured && !card.traveler ? 'aspectFit' : 'aspectFill'"
				:src="!broken[card.map.id] && card.cover || fallbackCover" :lazy-load="!!i"
				@error="broken[card.map.id] = true" />
			<view class="row copy"><view class="grow">
				<view class="title">{{ card.title }}</view>
				<view class="row info">
					<hako-icon v-if="card.traveler" name="user" aria-label="旅行者地图" :size="14" :color="theme.accent" />
					<text v-if="card.days">建议 {{ card.days }} 天 ·</text>{{ card.summary }}
					<view v-if="card.map.likes" class="row"><hako-icon name="heart" color="#71717a" :size="14" />{{ card.map.likes }}</view>
				</view>
			</view>
			<hako-icon name="next" :size="17" color="#71717a" /></view>
		</button>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, watch, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { getPhotoIndex, photoUrl, type MapSummary } from './atlas'
	import { useTheme } from '@/composables/useTheme'

	import { openAtlas } from './map-directory'

	const fallbackCover = '/subpackages/travel/static/card-minimap.jpg'
	const props = defineProps({ items: { type: Array as PropType<MapSummary[]>, required: true } })
	const { theme } = useTheme()
	const broken = ref<Record<string, boolean>>({})

	const leadPhoto = ref('')
	// 首图是横幅，优先用图鉴里的实景，避免把方形海报标题截断。
	watch(() => props.items[0], (map, _, onCleanup) => {
		leadPhoto.value = ''
		if (map?.origin !== 'official') return
		let active = true
		onCleanup(() => { active = false })
		void getPhotoIndex(map.id, map.cityId).then(counts => {
			const id = counts.keys().next().value
			if (active && id) leadPhoto.value = photoUrl(map.id, map.cityId, id, true)
		}).catch(() => { /* 无照片时保留地图插画 */ })
	}, { immediate: true })

	function cardFor(map: MapSummary, index: number) {
		const featured = index === 0
		const cover = featured && map.origin === 'official' ? leadPhoto.value : map.coverUrl
		return {
			map, featured, cover, title: map.title, traveler: map.origin === 'user',
			summary: map.count ? map.count + ' 个地点' : map.layerCount + ' 个图层',
			days: /[一二三四五六七八九十0-9]\s*(天|日游)/.test(map.title) ? 0 : map.durationDays
		}
	}

	const cards = computed(() => props.items.map(cardFor))
</script>

<style scoped>
	@import './travel.css';
	.catalog .map-card {
		width: 100%; display: block; text-align: left; background: white; margin-bottom: 10px;
		border-radius: 22px; overflow: hidden; box-shadow: 0 2px 8px rgba(24,24,27,.03);
	}
	.cover { display: block; width: 100%; height: clamp(144px,41vw,190px); background: #f5f5f5; }
	.copy { padding: 14px 16px; }
	.catalog .compact { display: flex; align-items: center; padding: 12px; gap: 12px; }
	.compact .cover { flex: none; width: 64px; height: 64px; border-radius: 15px; }
	.compact .copy { flex: 1; min-width: 0; padding: 0; }
	.title { font-size: 17px; font-weight: 650; line-height: 1.4; }
	.info { margin-top: 4px; font-size: 13px; color: #71717a; flex-wrap: wrap; }
</style>
