import { computed, ref, watch, type Ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { ApiError } from '@/api/request'
import { travel, type PackingGroup, type PackingItem, type PackingOwner } from './api'
import { placeKey } from './guide'
import type { Day, Place } from './api'
import { toast } from './actions'

export type { PackingGroup, PackingItem, PackingOwner }

const VISITED_PREFIX = 'hako:travel:visited:v1:'
const PACKING_PREFIX = 'hako:travel:packing:v1:'
const BUDGET_PREFIX = 'hako:travel:budget:v1:'

const DEFAULT_PACKING_ITEMS: ReadonlyArray<Omit<PackingItem, 'id' | 'checked'>> = [
	{ title: '身份证 / 护照', group: '证件', owner: 'both' },
	{ title: '驾照 / 学生证等优惠证件', group: '证件', owner: 'both' },
	{ title: '机票 / 高铁 / 酒店确认单', group: '证件', owner: 'me' },
	{ title: '充电宝与多头数据线', group: '数码', owner: 'me' },
	{ title: '手机支架 / 自拍杆 / 相机', group: '数码', owner: 'partner' },
	{ title: '防晒霜与晴雨伞', group: '日化', owner: 'partner' },
	{ title: '常用急救药（肠胃/晕车/创可贴）', group: '日化', owner: 'both' },
	{ title: '洗漱用品与护肤品小样', group: '日化', owner: 'both' },
	{ title: '舒适步行鞋与换洗衣物', group: '衣物', owner: 'both' },
	{ title: '防风薄外套 / 睡衣', group: '衣物', owner: 'both' }
]

export function defaultPackingList(): PackingItem[] {
	return DEFAULT_PACKING_ITEMS.map((item, i) => ({
		...item,
		id: `tpl-${i + 1}`,
		checked: false
	}))
}

// 同一天不重复添加同一地点。用天序而非日期和站序，改出发日或调序不会丢打卡。
export function visitKey(day: number, place: Place) {
	return 'day/' + day + '/' + placeKey(place)
}

export function visitSet(days: Day[], keys: string[]) {
	const stored = new Set(keys)
	const result = new Set<string>()
	days.forEach((day, index) => {
		for (const { place } of day.stops) {
			const key = visitKey(index, place)
			// 旧记录没有天序，只归给首次出现的一站，不给后续重访自动打卡。
			if (stored.delete(placeKey(place)) || stored.has(key)) result.add(key)
		}
	})
	return result
}

export function loadVisitedKeys(tripId: string): string[] {
	if (!tripId) return []
	try {
		const raw = uni.getStorageSync(VISITED_PREFIX + tripId)
		return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : []
	} catch {
		return []
	}
}

export function saveVisitedKeys(tripId: string, keys: string[]) {
	if (!tripId) return
	try {
		uni.setStorageSync(VISITED_PREFIX + tripId, keys)
	} catch {
		// 存储空间不足时静默降级
	}
}

export function loadPackingList(tripId: string): PackingItem[] {
	if (!tripId) return defaultPackingList()
	try {
		const raw = uni.getStorageSync(PACKING_PREFIX + tripId)
		if (!Array.isArray(raw) || !raw.length) return defaultPackingList()
		return raw
			.filter((v): v is PackingItem =>
				!!v && typeof v === 'object' && typeof v.id === 'string' && typeof v.title === 'string'
			)
			.map(item => ({
				id: item.id,
				title: item.title,
				group: (['证件', '数码', '日化', '衣物', '其他'].includes(item.group) ? item.group : '其他') as PackingGroup,
				owner: (['me', 'partner', 'both'].includes(item.owner) ? item.owner : 'both') as PackingOwner,
				checked: Boolean(item.checked)
			}))
	} catch {
		return defaultPackingList()
	}
}

export function savePackingList(tripId: string, items: PackingItem[]) {
	if (!tripId) return
	try {
		uni.setStorageSync(PACKING_PREFIX + tripId, items)
	} catch {
		// 忽略存储异常
	}
}

function loadBudgetCents(tripId: string): number {
	if (!tripId) return 0
	try {
		const raw = Number(uni.getStorageSync(BUDGET_PREFIX + tripId))
		return Number.isInteger(raw) && raw >= 0 ? raw : 0
	} catch {
		return 0
	}
}

function saveBudgetCents(tripId: string, cents: number) {
	if (!tripId) return
	try {
		uni.setStorageSync(BUDGET_PREFIX + tripId, cents)
	} catch {
		// 忽略存储异常
	}
}

/**
 * 行程协作状态（行前分工清单 + 行中打卡 + 预设预算）：
 * - 已登录自动云端双人/个人同步（后端 trip_companions 乐观锁）
 * - 本地同步缓存实现秒开与弱网兜底
 */
export function useTripCompanion(tripId: Ref<string>, scopeId: Ref<string | null>, days: Ref<Day[]>) {
	const auth = useAuthStore()
	const packing = ref<PackingItem[]>(loadPackingList(tripId.value))
	const visited = ref<Set<string>>(visitSet(days.value, loadVisitedKeys(tripId.value)))
	const budgetCents = ref<number>(loadBudgetCents(tripId.value))
	const version = ref(0)
	const syncing = ref(false)
	const cloudSynced = ref(false)
	let ticket = 0

	function cacheLocal(id: string) {
		savePackingList(id, packing.value)
		saveVisitedKeys(id, [...visited.value])
		saveBudgetCents(id, budgetCents.value)
	}

	async function load() {
		const id = tripId.value
		const scope = scopeId.value
		if (!id) return
		const req = ++ticket
		packing.value = loadPackingList(id)
		visited.value = visitSet(days.value, loadVisitedKeys(id))
		budgetCents.value = loadBudgetCents(id)
		cloudSynced.value = false
		if (!auth.signedIn) return
		syncing.value = true
		try {
			const remote = await travel(scope).getCompanion(id)
			if (req !== ticket) return
			version.value = remote.version
			if (remote.version > 0) {
				packing.value = remote.packing.length ? remote.packing : defaultPackingList()
				visited.value = visitSet(days.value, remote.visited)
				budgetCents.value = remote.budgetCents
				cacheLocal(id)
			}
			cloudSynced.value = true
		} catch {
			if (req === ticket) cloudSynced.value = false
		} finally {
			if (req === ticket) syncing.value = false
		}
	}

	watch([tripId, scopeId, () => auth.signedIn], () => { void load() }, { immediate: true })

	async function persistCloud(retry = true): Promise<boolean> {
		const id = tripId.value
		const scope = scopeId.value
		if (!id) return false
		cacheLocal(id)
		if (!auth.signedIn) return true
		const req = ++ticket
		syncing.value = true
		try {
			const saved = await travel(scope).saveCompanion(id, {
				packing: packing.value,
				visited: [...visited.value],
				budgetCents: budgetCents.value,
				version: version.value
			})
			if (req !== ticket) return true
			version.value = saved.version
			cloudSynced.value = true
			return true
		} catch (error) {
			if (req !== ticket) return false
			if (error instanceof ApiError && error.code === 'companion_changed' && retry) {
				try {
					const latest = await travel(scope).getCompanion(id)
					if (req !== ticket) return false
					version.value = latest.version
					return await persistCloud(false)
				} catch {
					toast('云端状态有更新，请刷新后重试')
					return false
				}
			}
			cloudSynced.value = false
			return false
		} finally {
			if (req === ticket) syncing.value = false
		}
	}

	function isVisited(key: string) {
		return visited.value.has(key)
	}

	function toggleVisited(key: string) {
		const next = new Set(visited.value)
		if (next.has(key)) next.delete(key)
		else next.add(key)
		visited.value = next
		void persistCloud()
		return next.has(key)
	}

	function moveVisit(from: number, place: Place, to?: number) {
		const next = new Set(visited.value)
		if (!next.delete(visitKey(from, place))) return
		if (to !== undefined) next.add(visitKey(to, place))
		visited.value = next
		void persistCloud()
	}

	function setPacking(items: PackingItem[]) {
		packing.value = items
		void persistCloud()
	}

	async function setBudget(cents: number) {
		budgetCents.value = Math.max(0, Math.round(cents))
		return persistCloud()
	}

	const packingDoneCount = computed(() => packing.value.filter(i => i.checked).length)

	return {
		packing,
		visited,
		budgetCents,
		syncing,
		cloudSynced,
		packingDoneCount,
		load,
		isVisited,
		toggleVisited,
		moveVisit,
		setPacking,
		setBudget
	}
}
