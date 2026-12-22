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
