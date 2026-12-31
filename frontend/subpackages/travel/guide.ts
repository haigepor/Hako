import { artwork } from '@/utils/artwork'
import type { Place, Day, Stop } from './api'

export function stop(place: Place, minutes = 60): Stop {
	return { place, minutes, at: '', note: '' }
}
export function stay(minutes: number) {
	return minutes % 60 ? minutes + ' 分钟' : minutes / 60 + ' 小时'
}
export function emptyDay(): Day { return { origin: null, loop: false, stops: [] } }
export function art(photo: string) { return artwork + 'travel/' + photo + '.jpg' }
// 机位标题往往比景点名多一段拍摄角度；笔记按主体检索。
export function photoSubject(name: string) {
	return name.split('·')[0].replace(/(拍照|最佳|经典|宝藏|红墙|颠倒世界)?机位$|蓝调时刻$|金光穿洞$|三件套$|的海$/, '').trim() || name
}

export function separation(a: Place,b: Place) {
	const rad = Math.PI / 180
	const h = Math.sin((a.latitude-b.latitude) * rad / 2) ** 2 +
		Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin((a.longitude-b.longitude) * rad / 2) ** 2
	const meters = Math.round(12742000 * Math.asin(Math.min(1,Math.sqrt(h))))
	return meters < 1000 ? meters + ' 米' : (meters/1000).toFixed(1) + ' 公里'
}

export function placeKey(p: Place) {
	return [p.name.trim().toLowerCase(), p.latitude.toFixed(4), p.longitude.toFixed(4)].join(':')
}
export function path(day: Day): Place[] {
	const points = day.stops.map(s => s.place)
	if (day.origin) {
		points.unshift(day.origin)
		if (day.loop && day.stops.length) points.push(day.origin)
	}
	return points
}
export function nextDate(start: string, offset = 0) {
	return new Date(Date.parse(start + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0,10)
}
export function today() {
	const now = new Date()
	return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0,10)
}
export function period(start: string, count: number) {
	if (count === 1) return start
	const end = nextDate(start,count-1)
	return start + ' – ' + (start.slice(0,4) === end.slice(0,4) ? end.slice(5) : end)
}

export type TripPhase = 'ongoing' | 'upcoming' | 'completed'

export interface TripStatus {
	phase: TripPhase
	label: string
	/** 正在进行时为今天所在的 0-based 天索引 */
	activeDayIndex: number | null
	/** 距离出发的天数（upcoming 时 >= 0） */
	daysUntil: number
	/** 排序权重：ongoing(0) < upcoming(1) < completed(2) */
	rank: number
}

function dayNumber(isoDate: string) {
	return Math.floor(Date.parse(isoDate + 'T00:00:00Z') / 86400000)
}

export function tripLifecycle(startDate: string, dayCount: number, nowDate = today()): TripStatus {
	const start = dayNumber(startDate)
	const now = dayNumber(nowDate)
	const safeCount = Math.max(1, dayCount)
	const end = start + safeCount - 1
	if (now < start) {
		const daysUntil = start - now
		return {
			phase: 'upcoming',
			label: daysUntil === 1 ? '明天出发' : `还有 ${daysUntil} 天`,
			activeDayIndex: null,
			daysUntil,
			rank: 1
		}
	}
	if (now <= end) {
		const idx = now - start
		return {
			phase: 'ongoing',
			label: `进行中 · 第 ${idx + 1} 天`,
			activeDayIndex: idx,
			daysUntil: 0,
			rank: 0
		}
	}
	return {
		phase: 'completed',
		label: '已完成',
		activeDayIndex: null,
		daysUntil: start - now,
		rank: 2
	}
}

export function distanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
	const rad = Math.PI / 180
	const h = Math.sin((a.latitude - b.latitude) * rad / 2) ** 2 +
		Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin((a.longitude - b.longitude) * rad / 2) ** 2
	return Math.round(12742000 * Math.asin(Math.min(1, Math.sqrt(h))))
}

/** 将想去清单按锚点距离划分为「附近/同城（默认 80 km 内）」与「其他城市」 */
export function partitionWishes<T extends Place>(
	wishes: T[],
	anchor?: { latitude: number; longitude: number } | null,
	radiusMeters = 80000
): { local: T[]; remote: T[] } {
	if (!anchor || !Number.isFinite(anchor.latitude) || !Number.isFinite(anchor.longitude)) {
		return { local: wishes, remote: [] }
	}
	const local: T[] = []
	const remote: T[] = []
	for (const place of wishes) {
		if (distanceMeters(anchor, place) <= radiusMeters) local.push(place)
		else remote.push(place)
	}
	return { local, remote }
}

export type StopCategory = { label: string; color: string; bg: string }

/** 根据地名与备注推断站点类别，辅助时间轴快速扫读 */
export function inferStopCategory(name: string, note = ''): StopCategory {
	const text = `${name} ${note}`
	if (/酒店|民宿|客栈|青旅|度假村|入住|退房/.test(text)) return { label: '住宿', color: '#2563eb', bg: '#eff6ff' }
	if (/机场|高铁|火车站|客运|码头|地铁|候机|乘车/.test(text)) return { label: '交通', color: '#475569', bg: '#f1f5f9' }
	if (/餐厅|火锅|小吃|美食|饭店|烤鸭|烧烤|茶馆|咖啡|甜品|夜市|糖水|海鲜|早茶|拉面|酒吧|餐吧|点心/.test(text)) {
		return { label: '美食', color: '#d97706', bg: '#fffbeb' }
	}
	if (/博物馆|美术馆|纪念馆|展览|书店|剧院|遗址/.test(text)) return { label: '文化', color: '#7c3aed', bg: '#f5f3ff' }
	if (/拍照|机位|摄影|观景台|日落|打卡/.test(text)) return { label: '拍照', color: '#db2777', bg: '#fdf2f8' }
	if (/商场|奥莱|市集|免税|步行街|购物/.test(text)) return { label: '逛街', color: '#0891b2', bg: '#ecfeff' }
	return { label: '景点', color: '#059669', bg: '#ecfdf5' }
}
