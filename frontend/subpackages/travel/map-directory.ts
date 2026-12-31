import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { findMap, getAtlas, type Atlas, type MapSummary } from './atlas'
import type { Trip } from './api'

export const defaultCity = { id: '100812', name: '北京', nameEn: 'Beijing' }
let selectedMap: MapSummary | undefined
let selectedTrip: Trip | undefined

function navigateTravel(url: string, replace = false) {
	if (replace || getCurrentPages().length >= 9) uni.redirectTo({ url })
	else uni.navigateTo({ url })
}

export function openAtlas(map: MapSummary, spot = 0, initial = 'all') {
	selectedMap = map
	const url = `/subpackages/travel/atlas?atlas=${encodeURIComponent(initial)}&cityId=${encodeURIComponent(map.cityId)}&mapId=${encodeURIComponent(map.id)}&spot=${spot}`
	navigateTravel(url)
}

export function openTripPage(trip: Trip | string, first = 0, replace = false) {
	const id = typeof trip === 'string' ? trip : trip.id
	if (typeof trip !== 'string') selectedTrip = trip
	const query = first ? `&day=${first}` : ''
	navigateTravel(`/subpackages/travel/trip?tripId=${encodeURIComponent(id)}${query}`, replace)
}

export function peekSelectedTrip(id: string): Trip | undefined {
	return selectedTrip?.id === id ? selectedTrip : undefined
}

export function openTravelHome(tab: 'discover' | 'map' | 'trips' = 'discover') {
	const url = `/subpackages/travel/index?tab=${tab}`
	navigateTravel(url, true)
}

export function useAtlas(visible: Ref<boolean>, cityId: Ref<string>, mapId: Ref<string>) {
	const summary = shallowRef<MapSummary>()
	const atlas = shallowRef<Atlas>()
	const mapError = ref(false)
	const mapTitle = computed(() => summary.value?.title || '旅行地图')
	async function loadAtlas() {
		if (!visible.value) return
		mapError.value = false
		try {
			const id = mapId.value
			const city = cityId.value
			const entry = selectedMap?.id === id && (!city || selectedMap.cityId === city)
				? selectedMap
				: findMap(city, id)
			const detail = city
				? getAtlas(id, city, true)
				: Promise.resolve(entry).then(map => getAtlas(id, map.cityId, true))
			const [map, data] = await Promise.all([entry, detail])
			if (!visible.value || mapId.value !== id || cityId.value !== city) return
			summary.value = map
			map.count = data.spots.length
			atlas.value = data
		} catch {
			mapError.value = true
		}
	}
	watch([visible, cityId, mapId], loadAtlas, { immediate: true })
	return { summary, atlas, mapTitle, mapError, loadAtlas }
}
