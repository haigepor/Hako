import { ApiError, apiOrigin, request } from './request'
import { bool, invalid, list, num, object, str } from './validation'

export type Source = 'live' | 'archive'
export type Sort = 'general' | 'latest'
const base = '/ideas/xhs'
const count = (v: unknown) => v === null ? null : num(v)
const text = (v: unknown) => v === null ? null : str(v)
const hex = (v: unknown) => /^[a-f0-9]{24}$/.test(str(v)) ? str(v) : invalid()
const kind = (v: unknown): 'normal' | 'video' => v === 'normal' || v === 'video' ? v : invalid()

function read<T>(path: string, parse: (row: Record<string, unknown>) => T) {
	return request(`${base}${path}`, raw => {
		const row = object(raw)
		const source: Source = row.source === 'live' || row.source === 'archive' ? row.source : invalid()
		return { source, ...parse(row) }
	}, { auth: 'public' })
}

function media(v: unknown) {
	const path = str(v)
	if (/^\/api\/ideas\/xhs\/media\/[0-9a-f]{24}\/(?:thumb|\d{1,2})$/.test(path)) return path
	return /^https:\/\/[^/\s]+\/\S+$/i.test(path) ? path : invalid()
}
export function mediaUrl(path: string) {
	if (path.startsWith('/api/')) return apiOrigin + path
	if (!/^https:\/\/(?:(?:[\w-]+\.)*xhscdn\.com|ci\.xiaohongshu\.com)\//i.test(path)) return path
	return apiOrigin + '/api/ideas/xhs/preview?url=' + encodeURIComponent(path)
}
export function downloadPath(url: string) {
	return apiOrigin + '/api/ideas/xhs/download?url=' + encodeURIComponent(url)
}
export function noWaterImage(url: string) {
	return request(`/ideas/xhs/no-water-image?url=${encodeURIComponent(url)}`, raw => {
		const jpeg = str(object(raw).url)
		return jpeg.startsWith('https://ci.xiaohongshu.com/') ? jpeg : invalid()
	}, { auth: 'public' })
}

function author(raw: unknown) {
	const a = object(raw)
	return { id: a.id ? hex(a.id) : '', name: str(a.name ?? '') }
}
function archive(row: Record<string, unknown>) {
	return row.archiveId === undefined ? undefined : str(row.archiveId)
}
function card(raw: unknown) {
	const v = object(raw)
	return {
		id: hex(v.id), title: str(v.title), type: kind(v.type), author: author(v.author),
		cover: v.cover ? media(v.cover) : null, likes: count(v.likes), archiveId: archive(v),
		tags: v.tags === undefined ? [] : list(v.tags, str)
	}
}
export type LiveCard = ReturnType<typeof card>

export function search(q: string, sort: Sort = 'general', limit = 20) {
	return read('/search?q=' + encodeURIComponent(q) + '&sort=' + sort + '&limit=' + limit, v => {
		const query = str(v.query)
		const items = list(v.items, card)
		// 只有实时搜索能判定没有匹配项。空回退不能作为成功结果缓存两分钟。
		if (v.source === 'archive' && !items.length) {
			throw new ApiError(503, 'xhs_unavailable', '实时笔记暂不可用')
		}
		return { query, items }
	})
}
export function suggest(q: string) {
	return read('/search/suggest?q=' + encodeURIComponent(q), v => ({
		query: str(v.query), items: list(v.items, raw => {
			const item = object(raw)
			return { text: str(item.text), type: str(item.type), searchType: str(item.searchType) }
		})
	}))
}
function word(raw: unknown) {
	const v = object(raw)
	return { title: str(v.title), desc: str(v.desc), searchWord: str(v.searchWord) }
}
export function trending() {
	return read('/trending', v => ({
		title: str(v.title),
		queries: list(v.queries, item => ({ ...word(item), type: str(object(item).type) })),
		aiWords: list(v.aiWords, item => ({ ...word(item), icon: str(object(item).icon) }))
	}))
}

function identity(v: Record<string, unknown>) {
	return { id: hex(v.id), name: str(v.name), avatar: str(v.avatar), redId: str(v.redId) }
}
export function usersSearch(q: string, page = 1) {
	return read('/users/search?q=' + encodeURIComponent(q) + '&page=' + page, row => ({
		page: num(row.page), query: str(row.query), hasMore: bool(row.hasMore),
		items: list(row.items, raw => {
			const v = object(raw)
			return { ...identity(v), fans: count(v.fans), noteCount: count(v.noteCount),
				verified: bool(v.verified), subtitle: str(v.subtitle) }
		})
	}))
}
export type UserCard = Awaited<ReturnType<typeof usersSearch>>['items'][number]
export function userInfo(id: string) {
	return read('/users/' + hex(id), row => {
		const v = object(row.user)
		const s = v.stats === null ? null : object(v.stats)
		return { user: {
			...identity(v), desc: str(v.desc), gender: count(v.gender), ipLocation: text(v.ipLocation),
			tags: list(v.tags, str), stats: s && {
				fans: count(s.fans), follows: count(s.follows), likes: count(s.likes), notes: count(s.notes)
			}
		} }
	})
}
export type Profile = Awaited<ReturnType<typeof userInfo>>['user']

function video(raw: unknown) {
	const v = object(raw)
	return { duration: count(v.duration), streams: list(v.streams, item => {
		const stream = object(item)
		return {
			url: media(stream.url), width: count(stream.width), height: count(stream.height),
			format: text(stream.format), codec: text(stream.codec), quality: text(stream.quality), default: bool(stream.default)
		}
	}) }
}
function readNote(id: string) {
	return read('/notes/' + hex(id), row => {
		const v = object(row.note)
		const s = v.stats === null ? null : object(v.stats)
		return { note: {
			id: hex(v.id), type: kind(v.type), author: author(v.author), title: str(v.title), desc: str(v.desc),
			images: list(v.images, raw => {
				const image = object(raw)
				return {
					url: media(image.url), width: count(image.width), height: count(image.height),
					motionUrl: image.motionUrl ? media(image.motionUrl) : undefined
				}
			}),
			stats: s && { likes: count(s.likes), collects: count(s.collects), comments: count(s.comments), shares: count(s.shares) },
			tags: list(v.tags, str), publishedAt: typeof v.publishedAt === 'string' ? v.publishedAt : count(v.publishedAt),
			ipLocation: text(v.ipLocation), video: v.video === null ? null : video(v.video), archiveId: archive(v)
		} }
	})
}
// 博主列表打开后，服务重启可能丢失获取详情所需的短期上下文。仅在 404 时重读原页一次。
const authorPages = new Map<string, { userId: string; cursor: string | null }>()
export async function note(id: string) {
	try {
		return await readNote(id)
	} catch (error) {
		const origin = authorPages.get(id)
		if (!origin || !(error instanceof ApiError) || error.code !== 'xhs_note_not_found') throw error
		const result = await userNotes(origin.userId, origin.cursor)
		if (result.source === 'archive') throw new ApiError(503, 'xhs_unavailable', '实时笔记暂时连不上')
		if (!result.items.some(item => item.id === id)) throw error
		return readNote(id)
	}
}
export type Note = Awaited<ReturnType<typeof note>>['note']
export function related(id: string, limit = 6) {
	return read('/notes/' + hex(id) + '/related?limit=' + limit,
		v => ({ keyword: str(v.keyword), items: list(v.items, card) }))
}
function page<T>(path: string, cursor: string | null, parse: (raw: unknown) => T) {
	return read(path + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''), v => ({
		items: list(v.items, parse), cursor: text(v.cursor), hasMore: bool(v.hasMore)
	}))
}
export async function userNotes(id: string, cursor: string | null = null) {
	const result = await page('/users/' + hex(id) + '/notes', cursor, card)
	const origin = { userId: id, cursor }
	for (const item of result.items) {
		authorPages.delete(item.id)
		authorPages.set(item.id, origin)
	}
	for (const key of authorPages.keys()) {
		if (authorPages.size <= 500) break
		authorPages.delete(key)
	}
	return result
}
function message(v: Record<string, unknown>) {
	const avatar = object(v.author).avatar
	return {
		id: str(v.id), author: { ...author(v.author), avatar: avatar ? media(avatar) : '' },
		content: str(v.content), createdAt: count(v.createdAt),
		likes: count(v.likes), ipLocation: text(v.ipLocation)
	}
}
function reply(raw: unknown) {
	const v = object(raw)
	return { ...message(v), replyTo: text(v.replyTo) }
}
export function comments(id: string, cursor: string | null = null) {
	return page('/notes/' + hex(id) + '/comments', cursor, raw => {
		const v = object(raw)
		return {
			...message(v), replies: list(v.replies, reply), repliesCount: num(v.repliesCount),
			repliesHasMore: bool(v.repliesHasMore), repliesCursor: text(v.repliesCursor)
		}
	})
}
export function replies(id: string, rootId: string, cursor: string | null = null) {
	return page('/notes/' + hex(id) + '/comments/' + encodeURIComponent(rootId) + '/replies', cursor, reply)
}
export type Comment = Awaited<ReturnType<typeof comments>>['items'][number]
export type Reply = ReturnType<typeof reply>
