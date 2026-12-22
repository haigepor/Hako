import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { findMap, getAtlas, type Atlas, type MapSummary } from './atlas'

export const defaultCity = { id: '100812', name: '北京', nameEn: 'Beijing' }
let selected: MapSummary | undefined

export function openAtlas(map: MapSummary, spot = 0) {
	selected = map
	const url = '/subpackages/travel/index?atlas=all&cityId=' + map.cityId + '&mapId=' + map.id + '&spot=' + spot
	if (getCurrentPages().length >= 9) uni.redirectTo({ url })
	else uni.navigateTo({ url })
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
			const id = mapId.value, city = cityId.value
			const entry = selected?.id === id && selected.cityId === city ? selected : findMap(city, id)
			const detail = city ? getAtlas(id, city, true) : Promise.resolve(entry).then(map => getAtlas(id, map.cityId, true))
			const [map, data] = await Promise.all([entry, detail])
			if (!visible.value || mapId.value !== id || cityId.value !== city) return
			summary.value = map
			map.count = data.spots.length
			atlas.value = data
		} catch {
			mapError.value = true
		}
	}
	watch(visible, loadAtlas)
	return { summary, atlas, mapTitle, mapError, loadAtlas }
}
