import { z } from 'zod'
import type { Atlas, AtlasSpot } from './map-types.ts'

const text = z.union([z.string(), z.number()]).transform(value => String(value).trim())
const key = text.pipe(z.string().min(1).max(80))
const coordinate = z.union([z.number(), z.string().trim().regex(/^[+-]?\d+(?:\.\d+)?$/).transform(Number)])
const position = z.object({
	lat_tx: coordinate.pipe(z.number().min(-90).max(90)),
	lng_tx: coordinate.pipe(z.number().min(-180).max(180))
}).refine(point => point.lat_tx !== 0 || point.lng_tx !== 0)
const envelope = z.object({
	id: key, cid: key, title: z.string(), cname: z.string(), status: text,
	newSons: z.array(z.unknown()).default([]), sons: z.array(z.unknown()).default([])
})
const layer = z.object({
	id: key, title: z.string(), status: text.default('1'), cards: z.array(z.unknown())
})
const card = z.object({
	id: text.pipe(z.string().regex(/^[1-9]\d*$/)).transform(Number).pipe(z.number().int().positive()),
	title: z.string(), type: text, pointType: text,
	image: z.unknown().optional(), desc: z.unknown().optional(), intro: z.unknown().optional(),
	hotScore: z.unknown().optional(), tag: z.unknown().optional(), classified_poi_tag: z.unknown().optional(),
	parent_id: text.default('0'), status: text.optional()
})

function stringValue(value: unknown) {
	return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''
}
export function cleanToken(value: unknown, max = 80) {
	const result = stringValue(value).normalize('NFKC').trim()
	return result && result.length <= max && !/[\x00-\x1f\x7f<>]/.test(result) ? result : ''
}
export function cleanName(value: unknown) {
	const name = stringValue(value).normalize('NFKC').trim().replace(/^🚄\s*/, '')
	if (!name || name.length > 80 || !/\p{L}/u.test(name)) return ''
	if (/[\p{C}<>@#|:\/\\→]|www\.|\.(com|cn|net|org)\b|https?|广告|推广|赞助|点击|点我|扫码|二维码|加群|微信|公众号|关注|领取|抢购|下单|折扣|优惠|返现|团购|特价|懒人地图|16番|十六番|16fan/iu.test(name)) return ''
	return name
}
export function safeInt(value: unknown) {
	const raw = stringValue(value).trim()
	return /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : 0
}
export function coordinateOf(value: unknown, limit: number) {
	const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
	return Number.isFinite(n) && Math.abs(n) <= limit && n !== 0 ? n : null
}
export function inferDuration(...texts: unknown[]) {
	const words: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
	function toNumber(value: string) {
		if (/^\d+$/.test(value)) return Number(value)
		if (value === '十') return 10
		if (value.length === 1) return words[value] ?? 0
		if (value.startsWith('十')) return 10 + (words[value[1]] ?? 0)
		if (value.endsWith('十')) return (words[value[0]] ?? 0) * 10
		if (value.includes('十')) {
			const [left, right] = value.split('十')
			return (words[left] ?? 0) * 10 + (words[right] ?? 0)
		}
		return 0
	}
	for (const item of texts) {
		const match = stringValue(item).match(/([一二三四五六七八九十\d]{1,3})\s*[天日]/)
		if (!match) continue
		const n = toNumber(match[1])
		if (n >= 1 && n <= 30) return n
	}
	return 0
}
export function categoryOf(title: string, layerText = '') {
	const name = title.normalize('NFKC').toLowerCase()
	const layers = layerText.normalize('NFKC').toLowerCase()
	if (/美食|小吃|餐厅|夜市|寻味|吃货|吃遍|海鲜/.test(name)) return '美食'
	if (/拍照|机位|摄影|打卡/.test(name)) return '拍照'
	if (/亲子|儿童|乐园|动物园|海洋馆|带娃/.test(name)) return '亲子'
	if (/情侣|约会|浪漫|双人/.test(name)) return '情侣'
	if (/路线|citywalk|漫步|一日游|两日游|三日游|多日游|行程|环湖|环岛/.test(name)) return '路线'
	if (/景点|旅游|旅行|古镇|公园|博物馆|故宫|长城|博物院|寺|塔|山|湖|岛|乐园/.test(name)) return '景点'
	if (/美食|小吃|餐厅|夜市/.test(layers)) return '美食'
	if (/拍照|机位|摄影/.test(layers)) return '拍照'
	if (/路线|行程|漫步|环湖|环岛/.test(layers)) return '路线'
	return '综合'
}
export function parseTipsTitles(value: unknown) {
	const raw = stringValue(value)
	const titles: string[] = []
	for (const match of raw.matchAll(/s:\d+:"title";s:\d+:"([^"]+)"/g)) {
		const title = cleanName(match[1])
		if (title && !titles.includes(title)) titles.push(title)
	}
	return titles.slice(0, 4)
}
function pointOf(raw: Record<string, unknown>) {
	let latitude = coordinateOf(raw.lat_tx, 90)
	let longitude = coordinateOf(raw.lng_tx, 180)
	if (latitude === null || longitude === null) {
		latitude = coordinateOf(raw.lat, 90)
		longitude = coordinateOf(raw.lng, 180)
	}
	return latitude !== null && longitude !== null ? { latitude, longitude } : null
}

export type OfficialNormalized = {
	id: string
	cityId: string
	city: string
	title: string
	center: { latitude: number; longitude: number }
	atlas: Atlas
	photos: Map<number, string>
	layerTitles: string[]
	stats: { likes: number; collects: number; views: number }
	updatedAt: string
	coverSource: string
	summary: string
	category: string
	tags: string[]
	durationDays: number
	layerCount: number
}

export function normalizeOfficialMap(raw: Record<string, unknown>, expectedId: string): OfficialNormalized {
	const parsed = envelope.safeParse(raw)
	if (!parsed.success) throw new Error('official_map_invalid')
	const map = parsed.data
	if (map.id !== expectedId) throw new Error('official_map_id_mismatch')
	const city = cleanName(map.cname)
	const cityId = cleanToken(map.cid, 40)
	const title = cleanName(map.title.split(/[|｜]/, 1)[0])
	if (!city || !title || !/^[1-9]\d*$/.test(cityId)) throw new Error('official_map_meta_invalid')
	const layers = new Map<string, string>()
	const spots = new Map<number, AtlasSpot>()
	const photos = new Map<number, string>()
	const locations = new Map<string, AtlasSpot>()
	const byName = new Map<string, AtlasSpot[]>()
	const layerTitles: string[] = []
	function collect(value: unknown, modern: boolean) {
		const parsedLayer = layer.safeParse(value)
		if (!parsedLayer.success || parsedLayer.data.status !== '1') return
		const group = parsedLayer.data
		const label = cleanName(group.title)
		if (!label || !cleanName('层' + group.id)) return
		layerTitles.push(group.title)
		for (const entry of group.cards) {
			const item = card.safeParse(entry)
			if (!item.success) continue
			const c = item.data
			if (c.parent_id !== '0' || (c.status !== undefined && c.status !== '1')) continue
			// 机位图以 text/5 表示实地点，text/2 是专题入口，不能当成站点。
			const camera = c.type === 'text' && c.pointType === '5'
			const name = cleanName(c.title.replace(/[|｜][￥¥]\d+(?:\.\d+)?\/人$/, '').replace(/🎦$/u, ''))
			// 旧版园区图用 4 标记实地点；photo_small 也可能是攻略封面，只接收与园区同名的点。
			const legacy = !modern && c.pointType === '4'
			if (legacy) {
				const entrance = c.type === 'photo_small' && (name === title || city + name === title)
				if ((!entrance && c.type !== 'text' && c.type !== 'image_small') || name.endsWith('地图')) continue
			} else if (!camera && c.pointType !== '1' && !(modern && c.type === 'text' && c.pointType === '0')) continue
			if (!name || /[+!?,;。…]|第[一二三四五六七八九十\d]+[天日]|攻略|线路图|路线图|当前位置|出发地|目的地|温馨提示|注意事项|住在|距离.{0,12}\d|看升旗|非好汉|^day\s*\d/i.test(name)) continue
			const point = position.safeParse(entry)
			if (!point.success) continue
			const { lat_tx: latitude, lng_tx: longitude } = point.data
			const locationKey = latitude.toFixed(5) + ',' + longitude.toFixed(5)
			const peers = byName.get(name) ?? []
			let spot = locations.get(locationKey) ?? peers.find(({ place }) =>
				Math.abs(place.latitude - latitude) < 0.0004 && Math.abs(place.longitude - longitude) < 0.0004)
			if (!spot) {
				const existing = spots.get(c.id)
				if (existing) spot = existing
				else {
					spot = { id: c.id, place: { name, latitude, longitude, address: '' }, layers: [], tips: [] }
					spots.set(c.id, spot)
					peers.push(spot)
					byName.set(name, peers)
				}
			}
			locations.set(locationKey, spot)
			const tag = camera ? 'photo' : cleanToken(c.tag, 24) || cleanName(c.classified_poi_tag)
			if (tag && !spot.tag) spot.tag = tag
			const heat = safeInt(c.hotScore)
			if (heat > (spot.heat ?? 0)) spot.heat = heat
			const tip = cleanName(c.intro) || cleanName(c.desc)
			if (tip && !spot.tips.includes(tip) && spot.tips.length < 2) spot.tips.push(tip)
			const photo = stringValue(c.image).trim()
			if (c.type === 'image_small' && photo && !photo.includes('/defaultImg/')) {
				photos.set(spot.id, photo)
				spot.hasPhoto = true
			}
			layers.set(group.id, label)
			if (!spot.layers.includes(group.id)) spot.layers.push(group.id)
		}
	}
	for (const group of map.newSons) collect(group, true)
	for (const group of map.sons) collect(group, false)
	if (!spots.size) throw new Error('official_map_no_spots')
	const spotList = [...spots.values()]
	const center = pointOf(raw) ?? {
		latitude: spotList.reduce((sum, spot) => sum + spot.place.latitude, 0) / spotList.length,
		longitude: spotList.reduce((sum, spot) => sum + spot.place.longitude, 0) / spotList.length
	}
	const category = categoryOf(title, layerTitles.join(' '))
	const tags: string[] = []
	for (const item of Array.isArray(raw.inodeList) ? raw.inodeList : []) {
		if (!item || typeof item !== 'object') continue
		const name = cleanName((item as Record<string, unknown>).name)
		if (name && !tags.includes(name)) tags.push(name)
	}
	for (const tip of parseTipsTitles(raw.tips)) if (!tags.includes(tip)) tags.push(tip)
	for (const tag of [category, city]) if (!tags.includes(tag) && tag !== city) tags.push(tag)
	const durationDays = inferDuration(title, ...layerTitles)
	const rawUpdated = Number(stringValue(raw.cacheUpdateAt))
	const updatedAt = Number.isFinite(rawUpdated) && rawUpdated > 946684800
		? new Date(rawUpdated * 1000).toISOString()
		: new Date().toISOString()
	const coverSource = stringValue(raw.avatar).trim()
	return {
		id: expectedId, cityId, city, title, center, photos,
		atlas: { layers: [...layers].map(([id, name]) => ({ id, name })), spots: spotList, days: [], route: [] },
		layerTitles, stats: { likes: safeInt(raw.like), collects: safeInt(raw.collects), views: safeInt(raw.views_count) },
		updatedAt, coverSource,
		summary: `${city}${category}地图，${spotList.length} 个地点${layers.size ? '，' + layers.size + ' 个图层' : ''}${durationDays ? '，建议 ' + durationDays + ' 天' : ''}`,
		category, tags: tags.slice(0, 4), durationDays, layerCount: layers.size
	}
}

export type UserNormalized = {
	detail: {
		id: string
		kind: 'myPlayMap'
		origin: 'user'
		cityId: string
		city: string
		title: string
		center: { latitude: number; longitude: number }
		count: number
		updatedAt: string
		coverUrl: string
		summary: string
		category: string
		tags: string[]
		layerCount: number
		durationDays: number
		featured: boolean
		stats: { views: number; likes: number; collects: number }
		source: { uid: string; status: string; isShare: string; like: string; collects: string; peopleCount: string }
		cards: { id: number; title: string; latitude: number; longitude: number; address: string; type: string }[]
		tipCards: { id: number; title: string; latitude: number; longitude: number }[]
		routes: { id: string; name: string; color: string; cardIds: number[] }[]
		atlas: Atlas
	}
	coverSource: string
}

function addressOf(detailInfo: unknown) {
	const detail = stringValue(detailInfo).trim()
	if (!detail) return ''
	try {
		const parsed = JSON.parse(detail) as { address?: unknown }
		const address = stringValue(parsed.address).normalize('NFKC').trim().replace(/[\x00-\x1f\x7f<>]/g, ' ').replace(/\s+/g, ' ')
		if (!address || address.length > 200 || /https?:|www\.|\.(com|cn|net|org)\b|广告|推广|点击|点我|扫码|二维码|加群|公众号/iu.test(address)) return ''
		return address
	} catch {
		return ''
	}
}

export function normalizeUserMap(raw: Record<string, unknown>, expectedId: string, fallbackCityId = '', fallbackCity = ''): UserNormalized {
	const cityId = cleanToken(raw.cid, 40)
	const city = cleanName(raw.cname)
	const resolvedCityId = /^[1-9]\d*$/.test(cityId) ? cityId : fallbackCityId
	const resolvedCity = city || cleanName(fallbackCity)
	if (!resolvedCityId || !resolvedCity) throw new Error('user_map_city_invalid')
	const title = cleanName(stringValue(raw.title).split(/[|｜]/, 1)[0]) || cleanName(raw.title) || resolvedCity + '用户地图'
	const known = new Set<number>()
	const cards: UserNormalized['detail']['cards'] = []
	const spots: AtlasSpot[] = []
	for (const value of Array.isArray(raw.cards) ? raw.cards : []) {
		if (!value || typeof value !== 'object') continue
		const item = value as Record<string, unknown>
		const cardIdRaw = stringValue(item.id).trim()
		const cardId = /^[1-9]\d*$/.test(cardIdRaw) && Number.isSafeInteger(Number(cardIdRaw)) ? Number(cardIdRaw) : null
		const name = cleanName(item.title)
		const latitude = coordinateOf(item.lat_tx, 90)
		const longitude = coordinateOf(item.lng_tx, 180)
		if (!cardId || !name || known.has(cardId) || latitude === null || longitude === null) continue
		const address = addressOf(item.detailInfo)
		known.add(cardId)
		cards.push({ id: cardId, title: name, latitude, longitude, address, type: cleanToken(item.type, 40) || 'userAdd' })
		spots.push({ id: cardId, place: { name, latitude, longitude, address }, layers: ['cards'], tips: [] })
	}
	if (!spots.length) throw new Error('user_map_no_spots')
	const tipIds = new Set<number>()
	const tipCards: UserNormalized['detail']['tipCards'] = []
	for (const value of Array.isArray(raw.tipCards) ? raw.tipCards : []) {
		if (!value || typeof value !== 'object') continue
		const item = value as Record<string, unknown>
		const tipIdRaw = stringValue(item.id).trim()
		const tipId = /^[1-9]\d*$/.test(tipIdRaw) && Number.isSafeInteger(Number(tipIdRaw)) ? Number(tipIdRaw) : null
		const name = cleanName(item.title)
		const latitude = coordinateOf(item.lat_tx, 90)
		const longitude = coordinateOf(item.lng_tx, 180)
		if (!tipId || !name || tipIds.has(tipId) || latitude === null || longitude === null) continue
		tipIds.add(tipId)
		tipCards.push({ id: tipId, title: name, latitude, longitude })
	}
	const routes: UserNormalized['detail']['routes'] = []
	for (const value of Array.isArray(raw.routes) ? raw.routes : []) {
		if (!value || typeof value !== 'object') continue
		const route = value as Record<string, unknown>
		const rawIds: unknown[] = []
		if (Array.isArray(route.cardIdsJson)) {
			for (const entry of route.cardIdsJson) rawIds.push(entry && typeof entry === 'object' ? (entry as Record<string, unknown>).cardId : entry)
		}
		if (!rawIds.length) rawIds.push(...stringValue(route.cardIds).split(','))
		const cardIds: number[] = []
		for (const rawId of rawIds) {
			const cardId = Number(stringValue(rawId).trim())
			if (Number.isSafeInteger(cardId) && known.has(cardId) && !cardIds.includes(cardId)) cardIds.push(cardId)
		}
		if (!cardIds.length) continue
		routes.push({
			id: cleanToken(route.id, 80) || String(routes.length + 1),
			name: cleanName(route.name) || title,
			color: cleanToken(route.color, 20),
			cardIds
		})
	}
	const route = routes.reduce<number[]>((best, item) => item.cardIds.length > best.length ? item.cardIds : best, [])
	let center = pointOf(raw)
	if (!center) {
		center = {
			latitude: spots.reduce((sum, spot) => sum + spot.place.latitude, 0) / spots.length,
			longitude: spots.reduce((sum, spot) => sum + spot.place.longitude, 0) / spots.length
		}
	}
	const category = categoryOf(title)
	const durationDays = inferDuration(title)
	const sourceRaw = stringValue(raw.aspect)
	const coverSource = stringValue(raw.avatar).trim()
	const like = safeInt(raw.like)
	const collects = safeInt(raw.collects)
	const record = {
		id: expectedId, kind: 'myPlayMap' as const, origin: 'user' as const,
		cityId: resolvedCityId, city: resolvedCity, title, center,
		count: spots.length, updatedAt: stringValue(raw.updated_at),
		coverUrl: coverSource ? '/api/media?url=' + encodeURIComponent(coverSource) : '',
		summary: `${resolvedCity}${category}用户地图，${spots.length} 个地点${durationDays ? '，建议 ' + durationDays + ' 天' : ''}`,
		category, tags: Array.from(new Set(['用户地图', category, resolvedCity])).slice(0, 4),
		layerCount: 1, durationDays, featured: false,
		stats: { views: 0, likes: like, collects },
		source: {
			uid: cleanToken(raw.uid, 40), status: stringValue(raw.status), isShare: stringValue(raw.isShare),
			like: stringValue(raw.like), collects: stringValue(raw.collects), peopleCount: cleanToken(raw.peopleCount, 40)
		},
		cards, tipCards, routes,
		atlas: { layers: [{ id: 'cards', name: '地点' }], spots, days: [] as number[][], route }
	}
	void sourceRaw
	return { detail: record, coverSource }
}
