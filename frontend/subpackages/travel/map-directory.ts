import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { findMap, getAtlas, type Atlas, type MapSummary } from '@/api/atlas'

export const defaultCity = { id: '100812', name: '北京', nameEn: 'Beijing' }
let selected: MapSummary | undefined

export function openAtlas(map: MapSummary, spot = 0) {
	selected = map
	uni.navigateTo({ url: '/subpackages/travel/index?atlas=all&cityId=' + map.cityId + '&mapId=' + map.id + '&spot=' + spot })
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
			const map = selected?.id === mapId.value && selected.cityId === cityId.value
				? selected : await findMap(cityId.value, mapId.value)
			summary.value = map
			const data = await getAtlas(map.id, map.cityId)
			map.count = data.spots.length
			atlas.value = data
		} catch {
			mapError.value = true
		}
	}
	watch(visible, loadAtlas)
	return { summary, atlas, mapTitle, mapError, loadAtlas }
}
