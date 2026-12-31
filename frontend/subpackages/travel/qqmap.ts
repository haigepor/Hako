import type { Place, Point, Road } from './api'
import type QQMapWXClass from './libs/qqmap-wx-jssdk'
import type { QQMapDirectionRoute, QQMapPoiItem, QQMapReverseGeocodeResult } from './libs/qqmap-wx-jssdk'

// #ifdef MP-WEIXIN
import QQMapWXRuntime from './libs/qqmap-wx-jssdk.js'
const TENCENT_MAP_KEY = (import.meta as ImportMeta & { env: { VITE_TENCENT_MAP_KEY?: string } }).env.VITE_TENCENT_MAP_KEY?.trim()
// #endif

export type TravelMode = 'driving' | 'walking' | 'bicycling' | 'transit'

export const TRAVEL_MODES: ReadonlyArray<{ id: TravelMode; label: string }> = [
	{ id: 'driving', label: '驾车' },
	{ id: 'walking', label: '步行' },
	{ id: 'bicycling', label: '骑行' },
	{ id: 'transit', label: '公交' }
]

export interface PoiPlace extends Place {
	id: string
	category: string
	city: string
	district: string
	distance?: number
	tel?: string
}

export interface ReverseGeocodeInfo {
	name: string
	address: string
	province: string
	city: string
	district: string
	street: string
	pois: PoiPlace[]
}

export interface RouteLeg {
	from: Point
	to: Point
	meters: number
	minutes: number
	summary?: string
	fallback?: boolean
}

export interface RoutePlan extends Road {
	mode: TravelMode
	legs: RouteLeg[]
	/** 是否存在部分或全部路段因超限/无路网而回落到直线估算 */
	partialFallback: boolean
	/** 公交线路摘要（仅 transit 模式可能有值） */
	transitSummary?: string
}

export class QQMapError extends Error {
	code: number
	constructor(code: number, message: string) {
		super(message)
		this.name = 'QQMapError'
		this.code = code
	}
}

export const mapUnavailableReason = (() => {
	// #ifdef MP-WEIXIN
	return TENCENT_MAP_KEY ? '' : '暂未配置腾讯地图，实时地点服务不可用'
	// #endif
	// #ifndef MP-WEIXIN
	return '腾讯地图实时服务请在微信小程序中使用'
	// #endif
})()
export const isQQMapSupported = !mapUnavailableReason

let sdkInstance: QQMapWXClass | null = null

function getSdk(): QQMapWXClass {
	// #ifdef MP-WEIXIN
	if (!TENCENT_MAP_KEY) throw new QQMapError(311, mapUnavailableReason)
	if (!sdkInstance) {
		const Ctor = (QQMapWXRuntime as unknown as { default?: typeof QQMapWXClass }).default || QQMapWXRuntime
		sdkInstance = new Ctor({ key: TENCENT_MAP_KEY })
	}
	return sdkInstance
	// #endif
	// #ifndef MP-WEIXIN
	throw new QQMapError(-1, '腾讯地图实时服务请在微信小程序中使用')
	// #endif
}

function validPoint(point?: Point | null): point is Point {
	return !!point
		&& Number.isFinite(point.latitude)
		&& Number.isFinite(point.longitude)
		&& Math.abs(point.latitude) <= 90
		&& Math.abs(point.longitude) <= 180
}

export function serviceUnavailable(error: unknown) {
	return error instanceof QQMapError && [110, 120, 121, 190, 199, 311, 1000].includes(error.code)
}

export function formatQQMapError(error: unknown): string {
	if (error instanceof QQMapError) {
		if (error.code === 110) return '地图来源未获授权（110），请检查来源白名单与小程序 AppID'
		if (error.code === 199) return '腾讯地图服务尚未开通（199）'
		if (error.code === 120) return '地图查询过于频繁，请稍后再试'
		if (error.code === 121) return '腾讯地图每日配额已达上限'
		if (error.code === 311) return '腾讯地图 Key 配置异常'
		if (error.code === 373) return '起终点距离超出当前出行方式支持范围'
		if (error.code === 1000) return '无法连接腾讯地图，请检查网络后重试'
		return error.message || '地图服务暂时不可用'
	}
	if (error instanceof Error) return error.message
	return '地图服务暂时不可用'
}

function toQQMapError(err: { status?: number; message?: string; errMsg?: string } | undefined) {
	const code = typeof err?.status === 'number' ? err.status : 1000
	const msg = err?.message || err?.errMsg || '腾讯地图请求失败'
	return new QQMapError(code, msg)
}

/** 腾讯位置服务 polyline 差分坐标解压（无副作用，不修改原数组） */
export function decodeQQPolyline(raw?: number[]): Point[] {
	if (!Array.isArray(raw) || raw.length < 4) return []
	const points: Point[] = []
	let lat = 0
	let lng = 0
	for (let i = 0; i + 1 < raw.length; i += 2) {
		const a = Number(raw[i])
		const b = Number(raw[i + 1])
		if (!Number.isFinite(a) || !Number.isFinite(b)) continue
		if (i === 0) {
			lat = a
			lng = b
		} else {
			lat += a / 1e6
			lng += b / 1e6
		}
		if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
			points.push({ latitude: lat, longitude: lng })
		}
	}
	return points
}

/** 轻量等距保形抽稀：控制小程序 <map> polyline 点数，避免超长路线卡顿或极值展开溢出 */
export function simplifyPolyline(points: Point[], maxPoints = 320): Point[] {
	if (points.length <= maxPoints) return points
	const result: Point[] = [points[0]]
	const step = (points.length - 1) / (maxPoints - 1)
	for (let i = 1; i < maxPoints - 1; i++) {
		result.push(points[Math.round(i * step)])
	}
	result.push(points[points.length - 1])
	return result
}

export function straightMeters(a: Point, b: Point): number {
	const rad = Math.PI / 180
	const h = Math.sin((a.latitude - b.latitude) * rad / 2) ** 2
		+ Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin((a.longitude - b.longitude) * rad / 2) ** 2
	return Math.round(12742000 * Math.asin(Math.min(1, Math.sqrt(h))))
}

function estimateFallbackMinutes(meters: number, mode: TravelMode): number {
	const speedMeterPerMin: Record<TravelMode, number> = {
		driving: 500,
		walking: 75,
		bicycling: 220,
		transit: 350
	}
	return Math.max(1, Math.round(meters / speedMeterPerMin[mode]))
}

export function formatDistance(meters: number): string {
	if (!Number.isFinite(meters) || meters < 0) return ''
	if (meters < 1000) return `${Math.round(meters)} 米`
	return `${(meters / 1000).toFixed(meters >= 10000 ? 0 : 1)} 公里`
}

export function formatDuration(minutes: number): string {
	if (!Number.isFinite(minutes) || minutes <= 0) return '约 1 分钟'
	const m = Math.round(minutes)
	if (m < 60) return `${m} 分钟`
	const h = Math.floor(m / 60)
	const rem = m % 60
	return rem ? `${h} 小时 ${rem} 分` : `${h} 小时`
}

function normalizePoi(item: QQMapPoiItem, fallbackIndex: number): PoiPlace | null {
	const lat = Number(item.location?.lat)
	const lng = Number(item.location?.lng)
	const title = (item.title || '').trim()
	if (!title || !Number.isFinite(lat) || !Number.isFinite(lng)) return null
	const city = (item.city || item.ad_info?.city || '').trim()
	const district = (item.district || item.ad_info?.district || '').trim()
	const rawAddress = (item.address || '').trim()
	const address = rawAddress || [city, district].filter(Boolean).join('')
	return {
		id: String(item.id || `poi-${fallbackIndex}-${lat.toFixed(5)}-${lng.toFixed(5)}`),
		name: title,
		address,
		latitude: lat,
		longitude: lng,
		category: (item.category || '').trim(),
		city,
		district,
		distance: typeof item._distance === 'number' && Number.isFinite(item._distance) ? Math.round(item._distance) : undefined,
		tel: item.tel?.trim() || undefined
	}
}

/** 关键词实时输入提示（getSuggestion） */
export function suggestPlaces(
	keyword: string,
	options?: { region?: string; location?: Point | null; pageSize?: number }
): Promise<PoiPlace[]> {
	const q = keyword.trim()
	if (!q) return Promise.resolve([])
	const sdk = getSdk()
	return new Promise((resolve, reject) => {
		sdk.getSuggestion({
			keyword: q,
			region: options?.region || '全国',
			region_fix: 0,
			location: validPoint(options?.location)
				? { latitude: options.location.latitude, longitude: options.location.longitude }
				: undefined,
			page_size: options?.pageSize ?? 12,
			page_index: 1,
			success(res) {
				const list = (res.data || [])
					.map((item, idx) => normalizePoi(item, idx))
					.filter((item): item is PoiPlace => !!item)
				resolve(list)
			},
			fail(err) {
				reject(toQQMapError(err))
			}
		})
	})
}

/** 周边/城市 POI 检索（search），显式传入坐标避免 SDK 内部调用 wx.getLocation */
export function searchNearby(
	keyword: string,
	center: Point,
	options?: { region?: string; distance?: number; pageSize?: number; pageIndex?: number }
): Promise<PoiPlace[]> {
	const q = keyword.trim()
	if (!q || !validPoint(center)) return Promise.resolve([])
	const sdk = getSdk()
	return new Promise((resolve, reject) => {
		sdk.search({
			keyword: q,
			location: { latitude: center.latitude, longitude: center.longitude },
			region: options?.region,
			distance: options?.distance ?? 5000,
			auto_extend: options?.region ? 1 : 0,
			page_size: options?.pageSize ?? 15,
			page_index: options?.pageIndex ?? 1,
			success(res) {
				const list = (res.data || [])
					.map((item, idx) => normalizePoi(item, idx))
					.filter((item): item is PoiPlace => !!item)
				resolve(list)
			},
			fail(err) {
				reject(toQQMapError(err))
			}
		})
	})
}

/** 逆地址解析（reverseGeocoder）：坐标转地名、省市区与周边 POI */
export function reverseGeocode(point: Point, withPois = true): Promise<ReverseGeocodeInfo> {
	if (!validPoint(point)) return Promise.reject(new QQMapError(310, '坐标无效'))
	const sdk = getSdk()
	return new Promise((resolve, reject) => {
		sdk.reverseGeocoder({
			location: { latitude: point.latitude, longitude: point.longitude },
			get_poi: withPois ? 1 : 0,
			poi_options: withPois ? 'radius=600;page_size=8;policy=2' : undefined,
			success(res) {
				const result: QQMapReverseGeocodeResult | undefined = res.result
				if (!result) {
					reject(new QQMapError(600, '未获取到地址信息'))
					return
				}
				const comp = result.address_component || {}
				const pois = (result.pois || [])
					.map((item, idx) => normalizePoi(item, idx))
					.filter((item): item is PoiPlace => !!item)
				const recommended = (result.formatted_addresses?.recommend || '').trim()
				const name = pois[0]?.name || recommended || (comp.street_number || comp.street || result.address || '地图选点').trim()
				resolve({
					name,
					address: (result.address || '').trim(),
					province: (comp.province || result.ad_info?.province || '').trim(),
					city: (comp.city || result.ad_info?.city || '').trim(),
					district: (comp.district || result.ad_info?.district || '').trim(),
					street: (comp.street || '').trim(),
					pois
				})
			},
			fail(err) {
				reject(toQQMapError(err))
			}
		})
	})
}

function extractRoutePoints(route: QQMapDirectionRoute, mode: TravelMode): { points: Point[]; transitSummary?: string } {
	if (mode !== 'transit') {
		return { points: decodeQQPolyline(route.polyline) }
	}
	const points: Point[] = []
	const lines: string[] = []
	for (const step of route.steps || []) {
		if (step.polyline?.length) {
			points.push(...decodeQQPolyline(step.polyline))
		}
		if (step.lines?.length) {
			const primary = step.lines[0]
			if (primary.title) lines.push(primary.title)
			if (primary.polyline?.length) {
				points.push(...decodeQQPolyline(primary.polyline))
			}
		}
	}
	return {
		points,
		transitSummary: lines.length ? lines.slice(0, 3).join(' → ') : undefined
	}
}

function directionSegment(from: Point, to: Point, mode: TravelMode): Promise<{
	points: Point[]
	meters: number
	minutes: number
	transitSummary?: string
}> {
	const sdk = getSdk()
	return new Promise((resolve, reject) => {
		sdk.direction({
			mode,
			from: { latitude: from.latitude, longitude: from.longitude },
			to: { latitude: to.latitude, longitude: to.longitude },
			success(res) {
				const route = res.result?.routes?.[0]
				if (!route) {
					reject(new QQMapError(600, '未找到可行路线'))
					return
				}
				const { points, transitSummary } = extractRoutePoints(route, mode)
				if (points.length < 2 || !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) {
					reject(new QQMapError(600, '路线数据不完整，请重试'))
					return
				}
				resolve({
					points,
					meters: Math.round(route.distance),
					minutes: Math.max(1, Math.round(route.duration)),
					transitSummary
				})
			},
			fail(err) {
				reject(toQQMapError(err))
			}
		})
	})
}

const routeCache = new Map<string, { at: number; plan: RoutePlan }>()
const ROUTE_CACHE_TTL = 10 * 60_000

function routeCacheKey(points: Point[], mode: TravelMode) {
	return mode + '|' + points.map(p => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`).join(';')
}

function delay(ms: number) {
	return new Promise<void>(resolve => setTimeout(resolve, ms))
}

/**
 * 多站点路线规划（支持 driving / walking / bicycling / transit）
 * - 自动按相邻站点分段获取真实路网轨迹与每段距离/耗时，避免单次 waypoints 丢失分段信息
 * - 内置 10 分钟内存缓存与节流，防止触发腾讯并发限制（120）
 * - 单段失败或非微信端时平滑降级到直线估算，不阻塞行程预览
 */
export async function planRoute(points: Point[], mode: TravelMode = 'driving'): Promise<RoutePlan> {
	const clean = points.filter(validPoint)
	if (clean.length < 2) {
		return { mode, points: clean, meters: 0, minutes: 0, legs: [], partialFallback: false }
	}
	const key = routeCacheKey(clean, mode)
	const cached = routeCache.get(key)
	if (cached && Date.now() - cached.at < ROUTE_CACHE_TTL) {
		return cached.plan
	}

	// H5 端优雅降级为直线估算，确保辅助预览可用
	if (!isQQMapSupported) {
		const legs: RouteLeg[] = []
		let totalMeters = 0
		let totalMinutes = 0
		for (let i = 0; i + 1 < clean.length; i++) {
			const meters = straightMeters(clean[i], clean[i + 1])
			const minutes = estimateFallbackMinutes(meters, mode)
			totalMeters += meters
			totalMinutes += minutes
			legs.push({ from: clean[i], to: clean[i + 1], meters, minutes, fallback: true })
		}
		return {
			mode,
			points: clean,
			meters: totalMeters,
			minutes: totalMinutes,
			legs,
			partialFallback: true
		}
	}

	const mergedPoints: Point[] = []
	const legs: RouteLeg[] = []
	const transitParts: string[] = []
	let totalMeters = 0
	let totalMinutes = 0
	let partialFallback = false
	let lastError: unknown = null
	let anySucceeded = false

	for (let i = 0; i + 1 < clean.length; i++) {
		const from = clean[i]
		const to = clean[i + 1]
		const directMeters = straightMeters(from, to)
		// 同址或极近点位（< 30 米）直接本地结算，避免触发腾讯 373 或浪费配额
		if (directMeters < 30) {
			anySucceeded = true
			totalMeters += directMeters
			totalMinutes += 1
			if (mergedPoints.length) mergedPoints.push(to)
			else mergedPoints.push(from, to)
			legs.push({ from, to, meters: directMeters, minutes: 1, fallback: true })
			partialFallback = true
			continue
		}
		if (i > 0) await delay(180)
		try {
			const seg = await directionSegment(from, to, mode)
			anySucceeded = true
			if (mergedPoints.length && seg.points.length) mergedPoints.push(...seg.points.slice(1))
			else mergedPoints.push(...seg.points)
			totalMeters += seg.meters
			totalMinutes += seg.minutes
			if (seg.transitSummary) transitParts.push(seg.transitSummary)
			legs.push({ from, to, meters: seg.meters, minutes: seg.minutes, summary: seg.transitSummary })
		} catch (error) {
			if (serviceUnavailable(error)) throw error
			lastError = error
			partialFallback = true
			const meters = directMeters
			const minutes = estimateFallbackMinutes(meters, mode)
			totalMeters += meters
			totalMinutes += minutes
			if (mergedPoints.length) mergedPoints.push(to)
			else mergedPoints.push(from, to)
			legs.push({ from, to, meters, minutes, fallback: true })
		}
	}

	if (!anySucceeded && lastError) {
		throw lastError
	}

	const plan: RoutePlan = {
		mode,
		points: simplifyPolyline(mergedPoints.length >= 2 ? mergedPoints : clean),
		meters: totalMeters,
		minutes: totalMinutes,
		legs,
		partialFallback,
		transitSummary: transitParts.length ? transitParts.join(' · ') : undefined
	}
	if (partialFallback) return plan
	if (routeCache.size >= 40) {
		const oldest = routeCache.keys().next().value
		if (oldest) routeCache.delete(oldest)
	}
	routeCache.set(key, { at: Date.now(), plan })
	return plan
}

/** 计算单起点到多个目标点的距离（优先腾讯 SDK，超限或失败自动降级直线距离） */
export async function measureDistances(
	from: Point,
	targets: Point[],
	mode: 'walking' | 'driving' | 'straight' = 'straight'
): Promise<number[]> {
	if (!validPoint(from) || !targets.length) return []
	const fallback = () => targets.map(t => (validPoint(t) ? straightMeters(from, t) : 0))
	if (!isQQMapSupported || mode === 'straight') return fallback()
	try {
		const sdk = getSdk()
		return await new Promise<number[]>((resolve, reject) => {
			sdk.calculateDistance({
				mode,
				from: { latitude: from.latitude, longitude: from.longitude },
				to: targets.map(t => ({ latitude: t.latitude, longitude: t.longitude })),
				success(res) {
					const elements = res.result?.elements || []
					if (elements.length !== targets.length) {
						resolve(fallback())
						return
					}
					resolve(elements.map((el, i) => Number.isFinite(el.distance) ? Math.round(el.distance) : straightMeters(from, targets[i])))
				},
				fail(err) {
					reject(toQQMapError(err))
				}
			})
		})
	} catch {
		return fallback()
	}
}
