import { useSpace } from '@/stores/space'
import { apiOrigin, request } from './request'
import { bool, invalid, list, num, object, str } from './validation'

export type Filter = {
	q?: string
	category?: string
	minutes?: number
	budget?: number
	place?: string
	weather?: string
	season?: string
	preparation?: string
	mood?: string
	energy?: string
	state?: 'mine' | 'partner' | 'both' | 'done' | 'favorite' | 'planned'
	kind?: 'original' | 'note'
	seed?: number
	offset?: number
	limit?: number
}

export type Change =
	| { action: 'want'; value: boolean }
	| { action: 'check'; index: number; value: boolean }
	| { action: 'plan'; plan: Plan | null }
	| { action: 'complete' }
	| { action: 'link'; completionId: string; recordId: string | null }

function picture(raw: unknown) {
	const v = object(raw)
	const src = str(v.src)
	const width = num(v.width)
	const height = num(v.height)
	if (!src.startsWith('/api/ideas/media/') || width <= 0 || height <= 0) return invalid()
	return { src: apiOrigin + src, width, height }
}
export type Picture = ReturnType<typeof picture>

function state(v: Record<string, unknown>) {
	return {
		favorite: bool(v.favorite), mine: bool(v.mine), partner: bool(v.partner),
		done: num(v.done), planned: bool(v.planned)
	}
}
export type State = ReturnType<typeof state>

function optionalNumber(v: unknown) {
	return v === null ? null : num(v)
}

function card(raw: unknown) {
	const v = object(raw)
	const kind: 'original' | 'note' = v.kind === 'original' || v.kind === 'note' ? v.kind : invalid()
	return {
		...state(v), id: str(v.id), kind, title: str(v.title), category: str(v.category),
		tags: list(v.tags, str), durationMax: optionalNumber(v.durationMax), cover: picture(v.cover)
	}
}
export type Card = ReturnType<typeof card>

function plan(raw: unknown) {
	const v = object(raw)
	return { date: str(v.date), time: str(v.time), place: str(v.place), note: str(v.note) }
}
export type Plan = ReturnType<typeof plan>

function parseDetail(raw: unknown) {
	const v = object(raw)
	return {
		...card(v),
		heading: v.heading === undefined ? '' : str(v.heading),
		sticker: v.sticker === undefined ? '' : str(v.sticker),
		images: list(v.images, picture), body: str(v.body), summary: str(v.summary),
		budgetMinCents: optionalNumber(v.budgetMinCents), budgetMaxCents: optionalNumber(v.budgetMaxCents),
		difficulty: str(v.difficulty), items: list(v.items, str), steps: list(v.steps, str),
		tip: str(v.tip), photoTip: str(v.photoTip), modules: list(v.modules, str), checked: list(v.checked, num),
		plan: v.plan === null ? null : plan(v.plan), version: num(v.version),
		history: list(v.history, item => {
			const row = object(item)
			return { id: str(row.id), at: str(row.at), recordId: row.recordId === null ? null : str(row.recordId) }
		}),
		related: list(v.related, card), sourceUrl: str(v.sourceUrl),
		commentCount: num(v.commentCount), reportedComments: num(v.reportedComments),
		rainAlternative: v.rainAlternative === null ? null : str(v.rainAlternative)
	}
}
export type Detail = ReturnType<typeof parseDetail>

function read<T>(path: `/ideas${string}`, parse: (raw: unknown) => T, filter: Filter = {}) {
	const space = useSpace()
	const signedIn = space.signedIn && !space.demo
	const params = { ...filter, spaceId: signedIn ? space.pair?.id : undefined }
	const query = Object.entries(params).filter(([, v]) => v !== undefined)
		.map(([k, v]) => k + '=' + encodeURIComponent(String(v))).join('&')
	return request(query ? `${path}?${query}` : path, parse, signedIn ? {} : { auth: 'public' })
}

export function feed(filter: Filter) {
	return read('/ideas', raw => {
		const v = object(raw)
		return { items: list(v.items, card), total: num(v.total), next: optionalNumber(v.next) }
	}, filter)
}

export function detail(id: string) {
	return read(`/ideas/${encodeURIComponent(id)}`, parseDetail)
}

export function comments(id: string, offset: number) {
	return request(`/ideas/${encodeURIComponent(id)}/comments?offset=${offset}`, raw => {
		const v = object(raw)
		const items = list(v.items, item => {
			const row = object(item)
			return { text: str(row.text), replies: list(row.replies, str) }
		})
		return { items, next: optionalNumber(v.next) }
	}, { auth: 'public' })
}

export function favorite(id: string, value: boolean) {
	return request(`/ideas/${encodeURIComponent(id)}/favorite`,
		raw => ({ favorite: bool(object(raw).favorite) }), { method: 'PUT', data: { value } })
}

export function change(id: string, spaceId: string, version: number, change: Change) {
	return request(`/couples/${encodeURIComponent(spaceId)}/ideas/${encodeURIComponent(id)}`, parseDetail,
		{ method: 'POST', data: { version, ...change } })
}
