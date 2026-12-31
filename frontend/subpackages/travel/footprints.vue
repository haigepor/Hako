<template>
	<view class="life travel footprints" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view class="travel-header">
			<hako-header title="旅行足迹" glass />
		</view>

		<view class="content">
			<view v-if="auth.signedIn && store.trips.length" class="stats-card">
				<view class="between stats-head">
					<view>
						<view class="stats-title">{{ scope === 'shared' ? '双人行程' : '全部行程' }}</view>
					</view>
					<view v-if="store.spaceId" class="row scope-switch">
						<button hover-class="none" class="center scope-btn" :aria-pressed="scope === 'all'" :class="{ active: scope === 'all' }" @click="scope = 'all'">全部</button>
						<button hover-class="none" class="center scope-btn" :aria-pressed="scope === 'shared'" :class="{ active: scope === 'shared' }" @click="scope = 'shared'">双人</button>
					</view>
				</view>
				<view v-if="filteredTrips.length" class="stats-grid">
					<view class="stat-item highlight">
						<view class="stat-num">{{ cityGroups.length }}</view>
						<view class="hint">覆盖城市</view>
					</view>
					<view class="stat-item">
						<view class="stat-num">{{ filteredTrips.length }}</view>
						<view class="hint">行程数</view>
					</view>
					<view class="stat-item">
						<view class="stat-num">{{ totalStops }}</view>
						<view class="hint">计划站点</view>
					</view>
					<view class="stat-item">
						<view class="stat-num">{{ totalDays }}</view>
						<view class="hint">行程天数</view>
					</view>
				</view>
				<view v-if="cityGroups.length" class="map-card">
					<!-- #ifndef H5 -->
					<map
						id="footprint-map"
						class="fp-map"
						:latitude="mapCenter.latitude"
						:longitude="mapCenter.longitude"
						:scale="mapCenter.zoom"
						:enable-rotate="false"
						:enable-overlooking="false"
						:markers="mapMarkers"
						@markertap="onMarkerTap"
						@callouttap="onMarkerTap"
					/>
					<!-- #endif -->
					<!-- #ifdef H5 -->
					<view class="h5-map">
						<view class="strong">已覆盖 {{ cityGroups.length }} 座城市</view>
						<view class="hint">交互式足迹地图请在微信小程序中查看</view>
					</view>
					<!-- #endif -->
					<scroll-view scroll-x :show-scrollbar="false" class="city-badges">
						<view class="row city-badge-row">
							<button
								hover-class="none"
								class="center city-chip"
								:class="{ active: !selectedCity }"
								@click="selectCity('')"
							>
								全部城市
							</button>
							<button
								v-for="city in cityGroups"
								:key="city.name"
								hover-class="none"
								class="center city-chip"
								:class="{ active: selectedCity === city.name }"
								@click="selectCity(city.name)"
							>
								<text>{{ city.name }}</text>
								<text class="chip-num">{{ city.stops }}站</text>
							</button>
						</view>
					</scroll-view>
				</view>
				<view v-else-if="!resolving && totalStops" class="hint">暂时未匹配到城市，下拉刷新可重试。</view>
			</view>

			<travel-prompt v-if="!auth.signedIn && !auth.busy" centered image="folded-map" title="查看我的足迹" subtitle="登录后查看行程和一起计划过的城市。" action="登录查看" @press="account('login', 'resume=1')" />
			<travel-prompt v-else-if="store.failed" centered image="folded-map" title="行程同步失败" action="重新加载" @press="store.reload" />
			<hako-skeleton v-else-if="auth.busy || resolving || store.syncing" layout="list" label="正在整理行程城市" />

			<travel-prompt
				v-else-if="!filteredTrips.length"
				centered
				image="folded-map"
				title="还没有旅行足迹"
				subtitle="添加行程站点后，在这里回看计划中的城市。"
				action="去建行程"
				@press="openTravelHome('trips')"
			/>

			<view v-else class="timeline">
				<view class="between section-head">
					<text class="strong">{{ selectedCity ? selectedCity + ' · 相关行程' : '行程时间轴' }}</text>
					<text class="hint">{{ visibleTrips.length }} 份行程</text>
				</view>
				<button
					v-for="item in visibleTrips"
					:key="item.trip.id"
					hover-class="none"
					class="row fp-trip"
					@click="openTripPage(item.trip)"
				>
					<image class="fp-cover" :src="tripScene(item.trip)" mode="aspectFill" />
					<view class="grow fp-copy">
						<view class="row fp-head">
							<text class="phase-tag" :class="item.status.phase">{{ item.status.label }}</text>
							<text v-if="item.cities.length" class="city-tag">{{ item.cities.join(' · ') }}</text>
						</view>
						<view class="strong ellipsis fp-title">{{ item.trip.title }}</view>
						<view class="hint">{{ period(item.trip.startDate, item.trip.days.length) }} · {{ item.stopsCount }} 站</view>
					</view>
					<hako-icon name="next" :size="16" color="#8398af" />
				</button>
			</view>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { useAuthStore } from '@/stores/auth'
	import { account } from '@/utils/navigation'
	import { computed, ref, watch } from 'vue'
	import { onLoad, onShow } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { useTheme } from '@/composables/useTheme'
	import type { Point, Trip } from './api'
	import { tripScene } from './breeze'
	import { fitPoints, geo } from './atlas-geometry'
	import { nearbyCity } from './discover'
	import { period, tripLifecycle } from './guide'
	import { openTravelHome, openTripPage } from './map-directory'
	import { travelNoticeAccepted } from './notice'
	import { useTravelStore } from './store'
	import TravelPrompt from './travel-prompt.vue'

	interface CityFootprint {
		id: number
		name: string
		point: Point
		trips: number
		stops: number
	}

	const { theme } = useTheme()
	const auth = useAuthStore()
	const store = useTravelStore()

	const scope = ref<'all' | 'shared'>('all')
	const selectedCity = ref('')
	const resolving = ref(false)
	const tripCityMap = ref<Record<string, Array<{ name: string; point: Point; stops: number }>>>({})

	const filteredTrips = computed(() =>
		store.trips.filter(t => (scope.value === 'shared' ? !!t.spaceId : true))
	)

	const totalStops = computed(() =>
		filteredTrips.value.reduce((sum, t) => sum + t.days.reduce((s, d) => s + d.stops.length, 0), 0)
	)
	const totalDays = computed(() =>
		filteredTrips.value.reduce((sum, t) => sum + t.days.length, 0)
	)

	let resolveTicket = 0
	async function resolveCities() {
		const ticket = ++resolveTicket
		resolving.value = true
		const cache = new Map<string, string>()
		const result: Record<string, Array<{ name: string; point: Point; stops: number }>> = {}
		try {
			for (const trip of store.trips) {
				const seen = new Map<string, { name: string; point: Point; stops: number }>()
				for (const { place } of trip.days.flatMap(day => day.stops)) {
					const key = place.latitude + ',' + place.longitude
					let name = cache.get(key)
					if (!name) {
						name = (await nearbyCity(place).catch(() => undefined))?.name
						if (ticket !== resolveTicket) return
						if (!name) continue
						cache.set(key, name)
					}
					const match = seen.get(name)
					if (match) match.stops++
					else seen.set(name, { name, point: { latitude: place.latitude, longitude: place.longitude }, stops: 1 })
				}
				result[trip.id] = Array.from(seen.values())
			}
			if (ticket === resolveTicket) tripCityMap.value = result
		} finally {
			if (ticket === resolveTicket) resolving.value = false
		}
	}

	watch(() => store.trips.map(t => t.id + ':' + t.version).join(','), () => { void resolveCities() }, { immediate: true })

	const cityGroups = computed<CityFootprint[]>(() => {
		const map = new Map<string, { point: Point; trips: Set<string>; stops: number }>()
		for (const trip of filteredTrips.value) {
			const cities = tripCityMap.value[trip.id] || []
			for (const c of cities) {
				const existing = map.get(c.name)
				if (existing) {
					existing.trips.add(trip.id)
					existing.stops += c.stops
				} else {
					map.set(c.name, { point: c.point, trips: new Set([trip.id]), stops: c.stops })
				}
			}
		}
		return Array.from(map, ([name, info], idx) => ({
			id: idx + 1,
			name,
			point: info.point,
			trips: info.trips.size,
			stops: info.stops
		})).sort((a, b) => b.stops - a.stops)
	})

	// 直接给原生地图首帧提供全览中心与缩放，避免初次挂载时丢失 includePoints。
	const viewport = uni.getWindowInfo()
	const mapCenter = computed(() => {
		const active = cityGroups.value.find(city => city.name === selectedCity.value)
		if (active) return { ...active.point, zoom: 11 }
		const points = cityGroups.value.map(city => city.point)
		const size = { width: viewport.windowWidth - 68, height: Math.max(220, viewport.windowHeight * .34) - 44 }
		const frame = fitPoints(size, points, { latitude: 35.86, longitude: 104.19 }, 3)
		return { ...geo(frame.x, frame.y - 16 / 2 ** frame.zoom), zoom: Math.min(11, Math.floor(frame.zoom)) }
	})

	const mapMarkers = computed(() =>
		cityGroups.value.map(city => {
			const active = selectedCity.value === city.name
			return {
				id: city.id,
				latitude: city.point.latitude,
				longitude: city.point.longitude,
				iconPath: '/subpackages/travel/static/pin-photo.png',
				width: active ? 38 : 30,
				height: active ? 38 : 30,
				anchor: { x: 0.5, y: 0.5 },
				zIndex: active ? 20 : 5,
				callout: {
					content: `${city.name} · ${city.trips}次`,
					display: 'ALWAYS',
					fontSize: active ? 13 : 12,
					padding: 6,
					borderRadius: 14,
					borderWidth: 1,
					borderColor: active ? '#ffffff' : '#e4e4e7',
					bgColor: active ? theme.value.accent : '#ffffff',
					color: active ? '#ffffff' : '#18181b'
				}
			}
		})
	)

	watch(scope, () => { selectedCity.value = '' })
	watch(cityGroups, list => {
		if (!list.some(c => c.name === selectedCity.value)) selectedCity.value = ''
	})

	function selectCity(name: string) {
		selectedCity.value = name
	}

	function onMarkerTap(e: { detail?: { markerId?: number }; markerId?: number }) {
		const id = e.detail?.markerId ?? e.markerId
		const target = cityGroups.value.find(c => c.id === id)
		if (target) selectCity(selectedCity.value === target.name ? '' : target.name)
	}

	const visibleTrips = computed(() =>
		filteredTrips.value
			.filter(t => !selectedCity.value || (tripCityMap.value[t.id] || []).some(c => c.name === selectedCity.value))
			.map((trip: Trip) => ({
				trip,
				status: tripLifecycle(trip.startDate, trip.days.length),
				stopsCount: trip.days.reduce((sum, d) => sum + d.stops.length, 0),
				cities: (tripCityMap.value[trip.id] || []).map(c => c.name)
			}))
			.sort((a, b) => b.trip.startDate.localeCompare(a.trip.startDate))
	)

	onLoad(() => {
		if (!travelNoticeAccepted.value) uni.redirectTo({ url: '/subpackages/travel/index' })
	})

	onShow(() => { if (travelNoticeAccepted.value) void store.refreshTrips() })

	usePullRefresh(async () => {
		await store.refreshTrips()
		await resolveCities()
	})
</script>

<style scoped>
	@import './travel.css';
	.footprints { min-height: 100vh; padding-bottom: calc(28px + env(safe-area-inset-bottom)); }
	.content { padding: 12px 16px 24px; display: flex; flex-direction: column; gap: 14px; }
	.stats-card {
		padding: 18px; border-radius: 24px; background: #ffffff;
		border: 1px solid rgba(24, 24, 27, 0.045);
		box-shadow: 0 3px 16px rgba(24, 24, 27, 0.04);
	}
	.stats-head { align-items: center; gap: 10px; margin-bottom: 16px; }
	.stats-title { font-size: 18px; font-weight: 700; color: #18181b; }
	.stats-head .hint { font-size: 12.5px; margin-top: 3px; }
	.scope-switch { flex: none; gap: 0; border-radius: 999px; background: #f4f4f5; padding: 3px; }
	.scope-btn { height: 44px; padding: 0 14px; border-radius: 999px; font-size: 13px; font-weight: 600; background: #f4f4f5; }
	.scope-btn.active { background: #fff; color: var(--accent); box-shadow: 0 1px 5px #18181b1a; }
	.stats-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin-bottom: 18px; }
	.stat-item { text-align: center; }
	.stat-item + .stat-item { border-left: 1px solid #eeeef0; }
	.highlight .stat-num { color: var(--accent); }
	.stat-item .hint { font-size: 12px; }
	.stat-num { font-size: 25px; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1.2; margin-bottom: 4px; }
	.fp-map { width: 100%; height: 34vh; min-height: 220px; border-radius: 18px; overflow: hidden; }
	.h5-map { padding: 28px 16px; text-align: center; background: linear-gradient(155deg, #e0f2fe, #f0fdf4); }
	.city-badges { white-space: nowrap; padding: 12px 0 0; box-sizing: border-box; }
	.city-badge-row { gap: 8px; }
	.city-chip {
		flex: none; height: 44px; padding: 0 13px; border-radius: 999px; gap: 5px;
		background: #f4f4f5; border: 0; font-size: 13px; font-weight: 550; color: #52525b;
	}
	.city-chip.active { background: var(--accent); border-color: var(--accent); color: #ffffff; }
	.chip-num { font-size: 12px; opacity: .82; }
	.section-head { padding: 6px 2px 2px; font-size: 17px; }
	.timeline { display: flex; flex-direction: column; gap: 10px; }
	.fp-trip {
		width: 100%; text-align: left; padding: 13px 14px; gap: 12px;
		border-radius: 20px; background: #ffffff; border: 1px solid rgba(15, 23, 42, 0.04);
		box-shadow: 0 4px 16px rgba(15, 23, 42, 0.045); box-sizing: border-box;
	}
	.fp-cover { width: 62px; height: 62px; border-radius: 16px; flex: none; background: #f4f4f5; }
	.fp-copy { min-width: 0; }
	.fp-head { gap: 6px; margin-bottom: 4px; flex-wrap: wrap; }
	.phase-tag { padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 650; }
	.phase-tag.ongoing { background: #dcfce7; color: #15803d; }
	.phase-tag.upcoming { background: #dbeafe; color: #1d4ed8; }
	.phase-tag.completed { background: #f4f4f5; color: #71717a; }
	.city-tag { font-size: 12px; color: var(--accent); background: var(--tint); padding: 2px 8px; border-radius: 999px; font-weight: 600; }
	.fp-title { font-size: 16px; color: #18181b; margin-bottom: 3px; }
	.ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
