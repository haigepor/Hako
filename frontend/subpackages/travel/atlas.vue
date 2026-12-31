<template>
	<view class="life travel explorer" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view v-if="!atlas || !summary" class="travel-header">
			<hako-header :title="mapTitle" glass />
		</view>
		<view class="viewport">
			<city-atlas
				v-if="atlas && summary"
				:key="store.spaceId + mapId"
				:summary="summary"
				:atlas="atlas"
				:initial="entry"
				:spot-id="spotId"
				:board="store.board"
				:user-location="store.userPoint"
				:busy="store.busy"
				:failed="store.failed"
				:scrolled="scrolled"
				@back="back"
				@wish="store.toggleWish"
				@plan="planAtlas"
				@refresh="store.reload"
				@locate="store.locate(false)"
			/>
			<view v-else class="map-status center">
				<travel-prompt v-if="mapError" centered image="folded-map" title="暂时无法打开图鉴" action="重新加载" @press="loadAtlas" />
				<hako-skeleton v-else layout="note" label="正在加载地图" />
			</view>
		</view>
		<apply-trip-sheet
			v-if="showApply"
			:pending="pending"
			:default-title="planTitle"
			@close="showApply = false"
			@saved="onApplied"
		/>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref } from 'vue'
	import { onHide, onLoad, onPageScroll, onShow, onUnload } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useSpace } from '@/stores/space'
	import { useAuthStore } from '@/stores/auth'
	import { account, back } from '@/utils/navigation'
	import type { Day, Trip } from './api'
	import { toast } from './actions'
	import { defaultCity, openTripPage, useAtlas } from './map-directory'
	import { travelNoticeAccepted } from './notice'
	import { useTravelStore } from './store'
	import TravelPrompt from './travel-prompt.vue'
	import CityAtlas from './city-atlas.vue'
	import ApplyTripSheet from './apply-trip-sheet.vue'

	const { theme } = useTheme()
	const store = useTravelStore()
	const space = useSpace()
	const auth = useAuthStore()

	const scrolled = ref(false)
	onPageScroll(({ scrollTop }) => { scrolled.value = scrollTop > 0 })

	const entry = ref('all')
	const mapId = ref('')
	const mapCityId = ref(defaultCity.id)
	const spotId = ref(0)
	const ready = ref(false)

	const { summary, atlas, mapTitle, mapError, loadAtlas } = useAtlas(
		computed(() => ready.value && travelNoticeAccepted.value && !!mapId.value),
		mapCityId,
		mapId
	)

	const showApply = ref(false)
	const pending = ref<Day[]>([])
	const planTitle = ref('')

	let refreshTimer: ReturnType<typeof setInterval> | undefined
	function stopRefresh() {
		clearInterval(refreshTimer)
		refreshTimer = undefined
	}

	onLoad(q => {
		if (!travelNoticeAccepted.value) {
			const query = [
				'atlas=' + encodeURIComponent(q?.atlas || 'all'),
				q?.cityId ? 'cityId=' + encodeURIComponent(q.cityId) : '',
				q?.mapId ? 'mapId=' + encodeURIComponent(q.mapId) : '',
				q?.spot ? 'spot=' + encodeURIComponent(q.spot) : ''
			].filter(Boolean).join('&')
			uni.redirectTo({ url: `/subpackages/travel/index?${query}` })
			return
		}
		entry.value = q?.atlas || 'all'
		mapId.value = q?.mapId || '105'
		mapCityId.value = q?.cityId || (mapId.value === '105' ? defaultCity.id : '')
		spotId.value = Number(q?.spot) || 0
		ready.value = true
	})

	onShow(() => {
		if (!showApply.value) void store.refreshBoardSilently()
		stopRefresh()
		refreshTimer = setInterval(() => {
			if (!showApply.value) void store.refreshBoardSilently()
		}, 15000)
	})
	onHide(stopRefresh)
	onUnload(stopRefresh)

	function planAtlas(plan: Day[], name: string) {
		if (space.demo) return toast('预览模式不保存，登录后使用')
		if (!auth.signedIn) return account('login', 'resume=1')
		pending.value = plan
		planTitle.value = name
		showApply.value = true
	}

	function onApplied(saved: Trip, startDay: number) {
		showApply.value = false
		openTripPage(saved, startDay)
	}
</script>

<style scoped>
	@import './travel.css';
	.explorer { min-height: 100vh; display: flex; flex-direction: column; }
	.viewport { flex: 1; min-height: 0; }
	.map-status { height: 60vh; }
</style>
