import { apiOrigin, request } from '@/api/request'
import type { Place, Point } from './api'
import { bool, invalid, list, num, object, str } from '@/api/validation'

export type Spot = {
	id: number; place: Place; layers: string[]; tips: string[]
	tag: string; heat: number; photo: string
}
export type MapSummary = {
	id: string
	cityId: string
	city: string
	title: string
	center: Point
	count: number
	coverUrl: string
	category: string
	origin: 'official' | 'user'
	layerCount: number
	durationDays: number
	likes: number
}
export type Atlas = {
	layers: { id: string; name: string }[]
	spots: Spot[]
	days: number[][]
	/** 按游览顺序连接的参考点，不是道路轨迹。 */
	route: number[]
}

function label(value: unknown) {
	const text = str(value).trim()
	return text || invalid()
}

function point(value: unknown): Point {
	const p = object(value)
	const latitude = num(p.latitude)
	const longitude = num(p.longitude)
	if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) invalid()
	return { latitude, longitude }
}

export function media(value: unknown) {
	const path = str(value)
	if (!path) return ''
	if (!path.startsWith('/api/media?url=')) invalid()
	return apiOrigin + path
}

export function numericId(value: unknown) {
	const id = str(value)
	return /^[1-9]\d{0,15}$/.test(id) ? id : invalid()
}

function summary(value: unknown): MapSummary {
	const m = object(value)
	const count = num(m.count)
	if (!Number.isSafeInteger(count) || count < 0 || (m.origin !== 'official' && m.origin !== 'user')) invalid()
	return {
		id: numericId(m.id), cityId: numericId(m.cityId), city: label(m.city), title: label(m.title),
		center: point(m.center), count, coverUrl: media(m.coverUrl), category: label(m.category), origin: m.origin,
		layerCount: num(m.layerCount), durationDays: num(m.durationDays), likes: num(object(m.stats).likes)
	}
}

export function getCatalog(cityId: string, offset = 0, q = '', category = '', sort = 'recommend') {
	const filters = '&q=' + encodeURIComponent(q) + '&category=' + encodeURIComponent(category) + '&sort=' + encodeURIComponent(sort)
	return request(`/maps/catalog?cityId=${numericId(cityId)}&limit=18&offset=${offset}${filters}`, value => {
		const data = object(value)
		return {
			items: list(data.items, summary), total: num(data.total),
			next: data.nextOffset === null ? null : num(data.nextOffset),
			categories: list(object(data.facets).categories, item => label(object(item).name))
		}
	}, { auth: 'public' })
}

// 仅处理景点照片，笔记媒体代理和插画保持各自的地址。
export function spotThumbnail(url: string) {
	return url.startsWith(apiOrigin + '/api/maps/') && url.includes('&spotId=') ? url + '&size=thumb' : url
}

export function photoUrl(mapId: string, cityId: string, spotId: number, hasPhoto: boolean) {
	if (!hasPhoto) return ''
	return `${apiOrigin}/api/maps/${mapId}/cover?cityId=${cityId}&spotId=${spotId}`
}

export function searchPlaces(cityId: string, query: string, offset: number) {
	const path = `/search/places?cityId=${numericId(cityId)}&q=${encodeURIComponent(query)}&offset=${offset}` as const
	return request(path, value => {
		const data = object(value)
		if (numericId(data.cityId) !== cityId) invalid()
		const maps = new Map(list(data.maps, summary).map(map => [map.id, map]))
		const items = list(data.items, value => {
			const raw = object(value)
			const map = maps.get(numericId(raw.mapId))
			const id = num(raw.spotId)
			if (!map || map.cityId !== cityId || !Number.isSafeInteger(id) || id < 1) return invalid()
			const p = object(raw.place)
			const place = { ...point(p), name: label(p.name), address: str(p.address) }
			const photo = photoUrl(map.id, cityId, id, bool(raw.hasPhoto))
			return { map, id, place, photo, tag: str(raw.tag), rank: num(raw.rank), heat: num(raw.heat) }
		})
		const scanned = num(data.scanned)
		const total = num(data.totalMaps)
		const next = data.nextOffset === null ? null : num(data.nextOffset)
		if (!Number.isSafeInteger(scanned) || scanned < 0 || scanned > total ||
			(next !== null && (next <= offset || next !== scanned || next >= total))) invalid()
		return { items, scanned, total, next, failed: list(data.failed, numericId) }
	}, { auth: 'public' })
}

export type PlaceMatch = Awaited<ReturnType<typeof searchPlaces>>['items'][number]

export function findMap(cityId: string, id: string) {
	const query = cityId ? '?cityId=' + numericId(cityId) : ''
	return request(`/maps${query}`, value =>
		list(value, summary).find(map => map.id === id) ?? invalid(), { auth: 'public' })
}

function parseAtlas(value: unknown, mapId: string, cityId: string): Atlas {
	const data = object(value)
	const layers = list(data.layers, raw => {
		const layer = object(raw)
		return { id: label(layer.id), name: label(layer.name) }
	})
	const known = new Set(layers.map(l => l.id))
	if (!known.size || known.size !== layers.length) invalid()
	const ids = new Set<number>()
	const spots = list(data.spots, raw => {
		const spot = object(raw)
		const id = num(spot.id)
		if (!Number.isSafeInteger(id) || id <= 0 || ids.has(id)) invalid()
		ids.add(id)
		const p = object(spot.place)
		const place = { ...point(p), name: label(p.name), address: str(p.address) }
		const membership = list(spot.layers, label)
		if (!membership.length || membership.some(key => !known.has(key))) invalid()
		const photo = photoUrl(mapId, cityId, id, spot.hasPhoto !== undefined && bool(spot.hasPhoto))
		return {
			id, place, layers: membership, tips: list(spot.tips, label),
			tag: str(spot.tag ?? ''), heat: num(spot.heat ?? 0), photo
		}
	})
	if (!spots.length) invalid()
	function sequence(raw: unknown) {
		const refs = list(raw, num)
		if (refs.some(id => !ids.has(id))) invalid()
		return refs
	}
	const days = list(data.days, sequence)
	if (days.length > 30 || days.some(day => !day.length || day.length > 20)) invalid()
	return { layers, spots, days, route: sequence(data.route) }
}

export function getAtlas(id: string, cityId: string, deferPhotos = false): Promise<Atlas> {
	const path = `/maps/${numericId(id)}` as const
	const query = '?cityId=' + numericId(cityId) + (deferPhotos ? '&photos=defer' : '')
	return request(`${path}${query}`, value => parseAtlas(value, id, cityId), { auth: 'public' })
}

export function getPhotoIndex(mapId: string, cityId: string) {
	return request(`/maps/${numericId(mapId)}/photos?cityId=${numericId(cityId)}`, value => {
		const counts = new Map<number, number>()
		for (const row of list(object(value).items, object)) {
			const id = num(row.id), count = num(row.count)
			if (!Number.isSafeInteger(id) || id < 1 || !Number.isInteger(count) || count < 1 || count > 6) invalid()
			counts.set(id, count)
		}
		return counts
	}, { auth: 'public' })
}
