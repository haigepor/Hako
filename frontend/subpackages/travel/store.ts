import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useSpace } from '@/stores/space'
import { useAuthStore } from '@/stores/auth'
import { ApiError } from '@/api/request'
import { account } from '@/utils/navigation'
import { personalTrips, shareTrip, travel, type Board, type Draft, type Place, type Point, type Trip } from './api'
import { confirm, failure, toast } from './actions'
import { cityCenter, destinations, nearbyCity, type Destination } from './discover'
import { placeKey } from './guide'
import { defaultCity } from './map-directory'
import { travelNoticeAccepted as agreed } from './notice'
import { isQQMapSupported, reverseGeocode } from './qqmap'

// #ifdef MP-WEIXIN
declare const wx: {
	getFuzzyLocation(options: UniNamespace.GetFuzzyLocationOption): void
}
// #endif

function stripCitySuffix(name: string) {
	return name.trim().replace(/(?:特别行政区|自治州|地区|盟|市)$/, '')
}

export const useTravelStore = defineStore('travel-workspace', () => {
	const space = useSpace()
	const auth = useAuthStore()

	const spaceId = computed(() => (space.demo ? '' : space.pair?.id || ''))
	const userId = computed(() => auth.user?.userId)

	const trips = ref<Trip[]>([])
	const board = ref<Board>({ marks: [], comments: [], roadEnabled: true })
	const syncing = ref(false)
	const failed = ref(false)
	const busy = ref(false)

	const destination = ref<Destination>(defaultCity)
	const cityPoint = ref<Point>()
	const userPoint = ref<Point>()
	const locating = ref(false)
	const denied = ref(false)
	const locationHint = ref('')
	const locatedArea = ref('')

	let sequence = 0
	let locationTicket = 0
	let attemptedLocate = false

	watch(
		() => destination.value.id,
		async id => {
			cityPoint.value = undefined
			const center = await cityCenter(id)
			if (destination.value.id === id) cityPoint.value = center
		},
		{ immediate: true }
	)

	const wishes = computed(() => {
		const items = new Map<string, Place>()
		for (const m of board.value.marks) {
			if (m.place) items.set(m.target, m.place)
		}
		return [...items.values()]
	})

	function hasWish(place: Place, mine = true) {
		const key = placeKey(place)
		return board.value.marks.some(m => m.mine === mine && m.kind === 'wish' && m.target === key)
	}

	function intent(place: Place) {
		const mine = hasWish(place)
		const other = hasWish(place, false)
		return other ? (mine ? '两人都想去' : '另一半想去') : mine ? '我想去' : '还未加入想去清单'
	}

	function selectCity(item: Destination) {
		attemptedLocate = true
		locationTicket++
		locating.value = false
		destination.value = item
	}

	async function matchCityByGeocode(point: Point): Promise<{ city?: Destination; area: string }> {
		let area = ''
		if (isQQMapSupported) {
			try {
				const geo = await reverseGeocode(point, false)
				const rawCity = geo.city || geo.province
				area = [rawCity, geo.district].filter(Boolean).join(' · ')
				if (rawCity) {
					const clean = stripCitySuffix(rawCity)
					const matched = await destinations(clean).catch(() => [])
					const exact = matched.find(c => stripCitySuffix(c.name) === clean) || matched[0]
					if (exact) return { city: exact, area }
				}
			} catch {
				// 逆地理失败时平滑回退到坐标邻近城市匹配
			}
		}
		const fallback = await nearbyCity(point).catch(() => undefined)
		return { city: fallback, area: area || (fallback ? fallback.name : '') }
	}

	async function locate(manual: boolean): Promise<Destination | undefined> {
		// #ifdef MP-WEIXIN
		if (locating.value || !agreed.value) return undefined
		attemptedLocate = true
		const ticket = ++locationTicket
		locating.value = true
		try {
			if (!wx.getFuzzyLocation) {
				locationHint.value = '当前微信版本不支持定位，请手选'
				return undefined
			}
			if (manual && denied.value) {
				const setting = await uni.openSetting()
				if (ticket !== locationTicket) return undefined
				if ('scope.userFuzzyLocation' in setting.authSetting && setting.authSetting['scope.userFuzzyLocation'] === false) {
					return undefined
				}
				denied.value = false
			}
			const point = await new Promise<Point>((resolve, reject) => {
				const timer = setTimeout(() => reject(new Error('定位超时')), 12000)
				wx.getFuzzyLocation({ type: 'gcj02', success: resolve, fail: reject, complete: () => clearTimeout(timer) })
			})
			if (ticket !== locationTicket) return undefined
			userPoint.value = { latitude: point.latitude, longitude: point.longitude }
			const { city, area } = await matchCityByGeocode(point)
			if (ticket !== locationTicket) return undefined
			locatedArea.value = area
			locationHint.value = city
				? `当前定位 · ${area || city.name}`
				: '未匹配到附近城市，请手选'
			if (!city) return undefined
			if (!manual) destination.value = city
			return city
		} catch (error) {
			if (ticket !== locationTicket) return undefined
			const message = error && typeof error === 'object' && 'errMsg' in error ? String(error.errMsg) : ''
			denied.value = /auth deny|auth denied|authorize:fail|permission denied|user deny|user denied/i.test(message)
			locationHint.value = denied.value ? '未授权模糊定位' : '定位失败，可手选城市'
			return undefined
		} finally {
			if (ticket === locationTicket) locating.value = false
		}
		// #endif
		// #ifndef MP-WEIXIN
		void manual
		return undefined
		// #endif
	}

	function autoLocateOnce() {
		if (attemptedLocate || !agreed.value) return
		void locate(false)
	}

	function connected() {
		if (spaceId.value) return true
		if (space.demo) toast('预览模式不保存，登录配对后使用')
		else account(space.signedIn ? 'space' : 'login')
		return false
	}

	async function reload() {
		const ticket = ++sequence
		const id = spaceId.value
		syncing.value = auth.signedIn && agreed.value
		if (!syncing.value) {
			failed.value = false
			return
		}
		try {
			const [mine, pair] = await Promise.allSettled([
				personalTrips(),
				id ? Promise.all([travel(id).trips(), travel(id).board()]) : Promise.resolve(null)
			])
			if (ticket !== sequence) return
			if (pair.status === 'rejected' && pair.reason instanceof ApiError && pair.reason.code === 'couple_not_found') {
				space.update(null)
				return
			}
			failed.value = mine.status === 'rejected' || pair.status === 'rejected'
			const own = mine.status === 'fulfilled' ? mine.value.items : trips.value.filter(t => !t.spaceId)
			const shared = pair.status === 'fulfilled' ? pair.value?.[0] || [] : trips.value.filter(t => t.spaceId)
			trips.value = [...own, ...shared].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
			if (pair.status === 'fulfilled' && pair.value) {
				board.value = { ...pair.value[1], roadEnabled: true }
			} else if (mine.status === 'fulfilled') {
				board.value = { ...board.value, roadEnabled: true }
			}
			if (mine.status === 'rejected') failure(mine.reason)
			else if (pair.status === 'rejected') failure(pair.reason)
		} finally {
			if (ticket === sequence) syncing.value = false
		}
	}

	async function refreshTrips() {
		const ticket = sequence
		await space.refresh()
		if (ticket === sequence) await reload()
	}

	async function refreshBoardSilently() {
		const id = spaceId.value
		if (!id || !agreed.value || busy.value || syncing.value) return
		const ticket = ++sequence
		try {
			const state = await travel(id).board()
			if (ticket === sequence) board.value = { ...state, roadEnabled: true }
		} catch (error) {
			if (ticket === sequence && error instanceof ApiError && error.status === 404) space.update(null)
		}
	}

	function upsertTrip(saved: Trip) {
		const previous = trips.value.find(item => item.id === saved.id)
		const merged = { ...saved, sharedId: previous?.sharedId ?? saved.sharedId }
		trips.value = [merged, ...trips.value.filter(item => item.id !== saved.id)]
		return merged
	}

	function removeTripLocal(id: string) {
		trips.value = trips.value.filter(t => t.id !== id)
		for (const t of trips.value) {
			if (t.sharedId === id) t.sharedId = null
		}
	}

	function getTripById(id: string) {
		return trips.value.find(t => t.id === id)
	}

	async function write<T>(
		action: (api: ReturnType<typeof travel>) => Promise<T>,
		scope: string | null = spaceId.value
	): Promise<T | undefined> {
		if (busy.value || (scope === null ? !auth.signedIn : !connected())) return undefined
		busy.value = true
		sequence++
		syncing.value = false
		try {
			return await action(travel(scope))
		} catch (e) {
			if (e instanceof ApiError && e.code === 'couple_not_found' && scope === spaceId.value) space.update(null)
			if (e instanceof ApiError && e.code === 'trip_changed') {
				if (await confirm('行程有变化', '先刷新核对，再继续操作。', '刷新')) await reload()
			} else {
				failure(e)
			}
			return undefined
		} finally {
			busy.value = false
		}
	}

	async function toggleWish(place: Place): Promise<boolean> {
		if (!place.name.trim()) {
			toast('请填写地点名称')
			return false
		}
		const clean = { ...place, name: place.name.trim() }
		const id = spaceId.value
		const active = !hasWish(clean)
		const ok = await write(async api => {
			await api.mark({ kind: 'wish', place: clean }, active)
			const state = await api.board()
			if (spaceId.value !== id) return false
			board.value = { ...state, roadEnabled: true }
			toast(active ? '已加入想去清单' : '已取消想去')
			return true
		})
		return Boolean(ok)
	}

	async function saveTrip(draft: Draft, scope: string | null, existing?: Trip): Promise<Trip | undefined> {
		const user = userId.value
		return write(async api => {
			const saved = await api.save(draft, existing)
			if (user !== userId.value || (scope && scope !== spaceId.value)) return undefined
			return upsertTrip(saved)
		}, scope)
	}

	async function shareTripToSpace(source: Trip): Promise<Trip | undefined> {
		const id = spaceId.value
		if (!id || source.spaceId) return undefined
		return write(async () => {
			const copy = await shareTrip(id, source)
			if (id !== spaceId.value) return undefined
			source.sharedId = copy.id
			return upsertTrip(copy)
		}, id)
	}

	watch(
		[spaceId, userId, agreed],
		([id, user], [previous, oldUser]) => {
			if (id !== previous || user !== oldUser) {
				trips.value = user !== oldUser
					? []
					: trips.value.filter(t => !t.spaceId).map(t => ({ ...t, sharedId: null }))
				board.value = { marks: [], comments: [], roadEnabled: true }
			}
			void reload()
		},
		{ flush: 'sync', immediate: true }
	)

	return {
		spaceId,
		userId,
		trips,
		board,
		syncing,
		failed,
		busy,
		destination,
		cityPoint,
		userPoint,
		locating,
		denied,
		locationHint,
		locatedArea,
		wishes,
		hasWish,
		intent,
		selectCity,
		locate,
		autoLocateOnce,
		reload,
		refreshTrips,
		refreshBoardSilently,
		upsertTrip,
		removeTripLocal,
		getTripById,
		toggleWish,
		saveTrip,
		shareTripToSpace
	}
})
