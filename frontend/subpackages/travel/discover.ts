import { media, numericId } from './atlas'
import type { Point } from './api'
import { request } from '@/api/request'
import { bool, list, num, object, str } from '@/api/validation'

function region(value: unknown) {
	const r = object(value)
	return { id: numericId(r.id), name: str(r.name), nameEn: str(r.nameEn) }
}
export type Destination = ReturnType<typeof region>

export function destinations(q: string) {
	if (!q) return request('/regions?scope=china', v => list(object(v).hot, region), { auth: 'public' })
	return request(`/regions/search?q=${encodeURIComponent(q)}`, v => list(object(v).items, region), { auth: 'public' })
}

function cityCenters() {
	return request('/regions?scope=china', value => list(object(value).groups, group =>
		list(object(group).regions, item => {
			const raw = object(item)
			return { ...region(item), latitude:num(raw.latitude), longitude:num(raw.longitude), zoom:num(raw.mapZoom) }
		})
	).flat().filter(r=>r.zoom >= 9), { auth:'public' })
}

let centers: Awaited<ReturnType<typeof cityCenters>> | undefined

export async function cityCenter(cityId: string): Promise<Point | undefined> {
	try {
		centers ??= await cityCenters()
		const match = centers.find(city => city.id === cityId)
		return match ? { latitude: match.latitude, longitude: match.longitude } : undefined
	} catch {
		return undefined
	}
}

// 私人行程不含城市 ID。在本地匹配邻近的城市，避免把用户自定义地点、坐标交给公开搜索。
export async function nearbyCity(point:Point) {
	centers ??= await cityCenters()
	const scale = Math.cos(point.latitude*Math.PI/180)
	let nearest:Destination | undefined
	let distance = 60
	for (const city of centers) {
		const km = Math.hypot(city.latitude-point.latitude,(city.longitude-point.longitude)*scale)*111
		if (km < distance) {
			distance = km
			nearest = city
		}
	}
	return nearest
}

function author(value: unknown) {
	const a = object(value)
	return { name: str(a.name), avatar: media(a.avatarUrl) }
}

function note(value: unknown) {
	const n = object(value)
	const stats = object(n.stats)
	return {
		id: numericId(n.id), title: str(n.title), cover: media(n.coverUrl), content: str(n.content),
		cityId: numericId(n.cityId), city: str(n.city), category: str(n.category), author: author(n.author),
		linkedMapId: n.linkedMapId === null ? null : numericId(n.linkedMapId),
		likes: num(stats.likes), collects: num(stats.collects), location: str(object(n.location).name)
	}
}
export type Note = ReturnType<typeof note>

export function discover(cityId: string, q: string, page: number) {
	return request(`/discover?cityId=${numericId(cityId)}&q=${encodeURIComponent(q)}&page=${page}&limit=30`, value => {
		const data = object(value)
		return { items: list(data.items, note), next: data.nextPage === null ? null : num(data.nextPage) }
	}, { auth: 'public' })
}

export function collections(before: string | null) {
	const query = before ? '?before=' + encodeURIComponent(before) : ''
	return request(`/discover/collections${query}`, value => {
		const data = object(value)
		const items = list(data.items, entry => {
			const raw = object(entry)
			const id = numericId(raw.id)
			const date = new Date(str(raw.savedAt))
			const savedDate = [date.getFullYear(), date.getMonth()+1, date.getDate()].join('.')
			if (raw.preview === null) return { id, savedDate, preview: null }
			const p = object(raw.preview)
			const preview = { title: str(p.title), byline: [str(p.city),str(p.author)].filter(Boolean).join(' · '), cover: media(p.coverUrl) }
			return { id, savedDate, preview }
		})
		return { items, next: data.next === null ? null : str(data.next) }
	})
}
export type Collection = Awaited<ReturnType<typeof collections>>['items'][number]

export function getNote(id: string, collected = false) {
	const path = collected ? '/discover/collections' : '/discover'
	return request(`${path}/${numericId(id)}`, value => {
		const item = note(value)
		const images = list(object(value).images, media)
		return { ...item, images }
	}, collected ? {} : { auth: 'public' })
}
export type NoteDetail = Awaited<ReturnType<typeof getNote>>

export function related(id: string) {
	return request(`/discover/${numericId(id)}/related`, v => list(object(v).items, note), { auth: 'public' })
}

function comment(value: unknown) {
	const c = object(value)
	return {
		id: str(c.source) + '-' + str(c.id), content: str(c.content),
		author: author(c.author), replyTo: str(c.replyTo), likes: num(c.likes)
	}
}
export type Comment = ReturnType<typeof comment>

export function comments(id: string, page: number) {
	return request(`/discover/${numericId(id)}/comments?page=${page}`, value => {
		const data = object(value)
		return { total: num(data.total), items: list(data.items, comment) }
	}, { auth: 'public' })
}

export function publish(id: string, content: string) {
	return request(`/discover/${numericId(id)}/comments`, comment, { method: 'POST', data: { content } })
}

function reactions(value: unknown) {
	const r = object(value)
	return { liked: bool(r.liked), collected: bool(r.collected), likes: num(r.likes), collects: num(r.collects) }
}
export type Reactions = ReturnType<typeof reactions>

export function getReactions(id: string, signedIn: boolean) {
	return request(`/discover/${numericId(id)}/reactions`, reactions, signedIn ? {} : { auth: 'public' })
}

export function react(id: string, kind: 'like' | 'collect', active: boolean) {
	const path = `/discover/${numericId(id)}/reactions` as const
	return active ? request(`${path}/${kind}`, reactions, { method: 'DELETE' })
		: request(path, reactions, { method: 'POST', data: { kind } })
}
