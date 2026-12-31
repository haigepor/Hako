<template>
	<view class="life travel" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view class="travel-header" :class="{ raised: scrolled }">
			<view class="top-bar">
				<hako-header :title="scrolled && trip ? trip.title : '行程详情'" glass />
			</view>
		</view>

		<journey
			v-if="trip"
			:key="journeyKey"
			:space-id="store.spaceId"
			:trip="trip"
			:board="store.board"
			:wishes="store.wishes"
			:first="day"
			@wish="store.toggleWish"
			@saved="onSaved"
			@reload="reloadTrip"
			@removed="onRemoved"
			@share-trip="showShare"
			@browse="openTravelHome('map')"
		/>

		<view v-else class="status center">
			<hako-skeleton v-if="loading || store.syncing" layout="note" label="正在同步行程" />
			<travel-prompt
				v-else-if="store.failed"
				image="folded-map"
				title="行程同步失败"
				action="点此重试"
				@press="reloadTrip"
			/>
			<travel-prompt
				v-else
				image="folded-map"
				centered
				title="暂时无法查看行程"
				:subtitle="auth.signedIn ? '请核对当前账号和行程的分享范围。' : '请登录创建或接收这份行程的账号。'"
				:action="auth.signedIn ? '返回我的行程' : '登录查看'"
				@press="auth.signedIn ? goTrips() : account('login', 'resume=1')"
			/>
		</view>

		<hako-sheet travel v-if="shareSheet && trip && store.spaceId" title="分享给另一半" @close="shareSheet = false">
			<view class="share-summary">
				<view class="trip-meta">
					<text class="strong">{{ trip.title }}</text>
					<text class="hint">{{ period(trip.startDate, trip.days.length) }} · {{ trip.days.length }} 天 {{ totalStops }} 站</text>
				</view>
				<view class="perforation hint">副本包含日期、起点、站点、预约和备注</view>
			</view>
			<view class="row prose"><hako-icon name="users" :color="theme.accent" />你和{{ partnerName }}都能查看、编辑或删除双人副本。</view>
			<view class="row prose"><hako-icon name="lock" :color="theme.accent" />个人原件仅自己可见，两份行程独立修改。</view>
			<button hover-class="none" class="pill submit-trip sheet-submit" :disabled="store.busy" @click="copyTrip"><hako-icon name="users" color="#fff" />创建双人副本</button>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, watch } from 'vue'
	import { onLoad, onPageScroll, onShow } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { useTheme } from '@/composables/useTheme'
	import { useSpace } from '@/stores/space'
	import { useAuthStore } from '@/stores/auth'
	import { account, back } from '@/utils/navigation'
	import type { Trip } from './api'
	import { period, tripLifecycle } from './guide'
	import { openTravelHome, openTripPage, peekSelectedTrip } from './map-directory'
	import { travelNoticeAccepted } from './notice'
	import { useTravelStore } from './store'
	import Journey from './journey.vue'
	import TravelPrompt from './travel-prompt.vue'

	const { theme } = useTheme()
	const store = useTravelStore()
	const auth = useAuthStore()
	const space = useSpace()

	const scrolled = ref(false)
	onPageScroll(({ scrollTop }) => { scrolled.value = scrollTop > 0 })

	const tripId = ref('')
	const day = ref(0)
	const explicitDay = ref(false)
	const journeyKey = ref(0)
	const loading = ref(true)
	const shareSheet = ref(false)
	const localTrip = ref<Trip>()

	const trip = computed(() => store.getTripById(tripId.value) || localTrip.value)
	const totalStops = computed(() => trip.value?.days.reduce((sum, d) => sum + d.stops.length, 0) ?? 0)
	const partnerName = computed(() => space.pair?.settings.partnerAlias || space.pair?.partner.nickname || '另一半')

	function resolveDefaultDay(target: Trip) {
		if (explicitDay.value) return Math.min(day.value, Math.max(0, target.days.length - 1))
		const status = tripLifecycle(target.startDate, target.days.length)
		if (status.phase === 'ongoing' && status.activeDayIndex !== null) {
			return Math.min(status.activeDayIndex, Math.max(0, target.days.length - 1))
		}
		return Math.min(day.value, Math.max(0, target.days.length - 1))
	}

	watch(
		() => store.getTripById(tripId.value),
		found => {
			if (found) {
				localTrip.value = found
				day.value = resolveDefaultDay(found)
			}
		}
	)

	onLoad(q => {
		if (!q?.tripId) {
			uni.redirectTo({ url: '/subpackages/travel/index?tab=trips' })
			return
		}
		if (!travelNoticeAccepted.value) {
			const dayParam = Number(q.day) ? `&day=${Number(q.day)}` : ''
			uni.redirectTo({ url: `/subpackages/travel/index?tripId=${encodeURIComponent(q.tripId)}${dayParam}` })
			return
		}
		tripId.value = q.tripId
		explicitDay.value = q.day !== undefined && q.day !== ''
		day.value = explicitDay.value && Number.isFinite(Number(q.day)) ? Math.max(-1, Number(q.day)) : 0
		localTrip.value = store.getTripById(tripId.value) || peekSelectedTrip(tripId.value)
		if (localTrip.value) day.value = resolveDefaultDay(localTrip.value)
		void reloadTrip()
	})

	onShow(() => {
		if (tripId.value && !loading.value && !shareSheet.value) void store.refreshTrips()
	})

	async function reloadTrip() {
		loading.value = true
		try {
			await store.refreshTrips()
			const latest = store.getTripById(tripId.value)
			localTrip.value = latest
			if (latest) {
				day.value = resolveDefaultDay(latest)
				journeyKey.value++
			}
		} finally {
			loading.value = false
		}
	}

	function onSaved(saved: Trip) {
		localTrip.value = store.upsertTrip(saved)
	}

	function onRemoved() {
		if (tripId.value) store.removeTripLocal(tripId.value)
		goTrips()
	}

	function goTrips() {
		if (getCurrentPages().length > 1) back()
		else openTravelHome('trips')
	}

	function showShare(source: Trip) {
		const copy = store.trips.find(t => t.id === source.sharedId && t.spaceId === store.spaceId)
		if (copy) return openTripPage(copy, 0, true)
		shareSheet.value = true
	}

	async function copyTrip() {
		const source = trip.value
		if (!source) return
		const copy = await store.shareTripToSpace(source)
		if (!copy) return
		shareSheet.value = false
		openTripPage(copy, 0, true)
	}

	usePullRefresh(async () => {
		if (!shareSheet.value) await reloadTrip()
	})
</script>

<style scoped>
	@import './travel.css';
	.top-bar { position: relative; }
	.raised .top-bar { background: rgba(245, 245, 245, 0.94); backdrop-filter: blur(16px); box-shadow: 0 2px 10px rgba(15, 23, 42, 0.05); }
	.status { min-height: 70vh; padding: 24px; }
	.share-summary { border-radius: 20px; overflow: hidden; background: #f4f4f5; }
	.trip-meta { padding: 12px 14px 4px; display: flex; flex-direction: column; gap: 4px; }
	.perforation { padding: 8px 14px 12px; border-top: 1px dashed #cfe0f2; margin-top: 8px; }
	.prose { margin: 16px 0; font-size: 14px; line-height: 1.6; }
	.submit-trip { width: 100%; margin-top: 14px; }
</style>
