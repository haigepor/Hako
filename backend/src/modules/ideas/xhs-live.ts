import { z } from 'zod'
import { config } from '../../config.ts'
import { publicLookup } from '../public-cache.ts'
import { noteId } from './source.ts'

export class XhsLiveError extends Error {
	readonly code: string
	constructor(code: string) {
		super(code)
		this.name = 'XhsLiveError'
		this.code = code
	}
}

export type LiveAuthor = { name: string; id: string }
export type LiveSearchItem = {
	id: string
	title: string
	type: string
	author: LiveAuthor
	cover: string | null
	likes: number | null
}
export type LiveNote = {
	id: string
	title: string
	desc: string
	type: string
	author: LiveAuthor
	images: { url: string; width: number; height: number; motionUrl?: string }[]
	stats: { likes: number | null; collects: number | null; comments: number | null; shares: number | null }
	tags: string[]
	publishedAt: number | null
	ipLocation: string | null
	video: LiveVideo | null
}
export type LiveVideoStream = {
	url: string
	width: number | null
	height: number | null
	format: string | null
	codec: string | null
	quality: string | null
	default: boolean
}
export type LiveVideo = {
	duration: number | null
	streams: LiveVideoStream[]
}
export type LiveReply = {
	id: string
	author: LiveAuthor & { avatar?: string }
	content: string
	createdAt: number | null
	likes: number | null
	ipLocation: string | null
	replyTo: string | null
}
export type LiveComment = {
	id: string
	author: LiveReply['author']
	content: string
	createdAt: number | null
	likes: number | null
	ipLocation: string | null
	repliesCount: number
	repliesHasMore: boolean
	repliesCursor: string | null
	replies: LiveReply[]
}
export type LiveCommentPage = { items: LiveComment[]; cursor: string | null; hasMore: boolean }
export type LiveReplyPage = { items: LiveReply[]; cursor: string | null; hasMore: boolean }
export type LiveSuggestItem = { text: string; type: string; searchType: string }
export type LiveTrendingQuery = { title: string; desc: string; searchWord: string; type: string }
export type LiveTrendingAiWord = { title: string; desc: string; searchWord: string; icon: string }
export type LiveTrending = {
	title: string
	queries: LiveTrendingQuery[]
	aiWords: LiveTrendingAiWord[]
}
export type LiveUserCard = {
	id: string
	name: string
	avatar: string
	redId: string
	fans: number | null
	noteCount: number | null
	verified: boolean
	subtitle: string
}
export type LiveUserStats = {
	follows: number | null
	fans: number | null
	likes: number | null
	notes: number | null
}
export type LiveUserProfile = {
	id: string
	name: string
	avatar: string
	desc: string
	redId: string
	gender: number | null
	ipLocation: string | null
	tags: string[]
	stats: LiveUserStats
}
export type LiveRelatedPage = { items: LiveSearchItem[]; keyword: string }
export type XhsLiveOptions = {
	baseUrl?: string
	timeoutMs?: number
	failureThreshold?: number
	cooldownMs?: number
	fetchImpl?: typeof fetch
	now?: () => number
}
export type XhsLive = {
	readonly enabled: boolean
	search(q: string, opts: { limit: number; sort: 'general' | 'latest' }): Promise<LiveSearchItem[]>
	note(id: string): Promise<LiveNote>
	comments(id: string, cursor?: string | null): Promise<LiveCommentPage>
	replies(id: string, rootId: string, cursor?: string | null): Promise<LiveReplyPage>
	suggest(q: string): Promise<{ items: LiveSuggestItem[] }>
	trending(): Promise<LiveTrending>
	searchUsers(q: string, page: number): Promise<{ items: LiveUserCard[]; hasMore: boolean }>
	userInfo(userId: string): Promise<LiveUserProfile>
	userNotes(userId: string, cursor?: string | null): Promise<{ items: LiveSearchItem[]; cursor: string | null; hasMore: boolean }>
	related(noteId: string, limit: number): Promise<LiveRelatedPage>
	circuitOpen(): boolean
}

const tokenTtlMs = 30 * 60 * 1000
const tokenLimit = 500

const author = z.object({
	name: z.string().nullish(),
	id: z.string().nullish()
}).nullish().transform(value => ({ name: value?.name ?? '', id: value?.id ?? '' }))

const textValue = z.string().nullish().transform(value => value ?? '')
const nullableText = z.string().nullish().transform(value => value ?? null)
const nullableNumber = z.number().nullish().transform(value => value ?? null)

// 上游部分媒体仍给出 HTTP 地址；只升级 CDN 协议，保留签名路径和参数。
function secureCdn(url: string) {
	return url.replace(/^http:(?=\/\/(?:[\w-]+\.)*xhscdn\.com\/)/i, 'https:')
}

const searchItem = z.object({
	id: noteId,
	title: z.string(),
	type: z.string(),
	author,
	cover: nullableText.transform(url => url && secureCdn(url)),
	likes: nullableNumber,
	xsecToken: z.string().nullish()
})
type RawSearchItem = z.infer<typeof searchItem>
const searchData = z.object({
	items: z.array(searchItem),
	hasMore: z.boolean().nullish()
})

const liveVideoStream = z.object({
	url: textValue.transform(secureCdn),
	width: nullableNumber,
	height: nullableNumber,
	format: nullableText,
	codec: nullableText,
	quality: nullableText,
	default: z.boolean().nullish().transform(value => value ?? false)
})
const liveVideo = z.object({
	duration: nullableNumber,
	streams: z.array(liveVideoStream).nullish().transform(value => value ?? [])
}).nullish().transform(value => value ?? null)

const noteImage = z.object({
	url: z.string().transform(secureCdn),
	motionUrl: z.string().max(4096).transform(secureCdn)
		.pipe(z.string().regex(/^https:\/\/sns-video(?:-[a-z0-9]+)*\.xhscdn\.com\/[^\s\\]+$/i))
		.optional().catch(undefined),
	width: z.number().nullish().transform(value => value ?? 0),
	height: z.number().nullish().transform(value => value ?? 0)
})
const noteStats = z.object({
	likes: nullableNumber,
	collects: nullableNumber,
	comments: nullableNumber,
	shares: nullableNumber
}).nullish().transform(value => ({
	likes: value?.likes ?? null,
	collects: value?.collects ?? null,
	comments: value?.comments ?? null,
	shares: value?.shares ?? null
}))
const noteData = z.object({
	note: z.object({
		id: noteId,
		title: z.string(),
		desc: z.string(),
		type: z.string(),
		author,
		images: z.array(noteImage),
		stats: noteStats,
		tags: z.array(z.string()).nullish().transform(value => value ?? []),
		publishedAt: nullableNumber,
		ipLocation: nullableText,
		video: liveVideo
	})
})

const commentAuthor = z.object({
	name: textValue, id: textValue, avatar: textValue
}).nullish().transform(value => {
	const profile = { name: value?.name ?? '', id: value?.id ?? '' }
	const avatar = secureCdn(value?.avatar ?? '')
	return /^https:\/\/(?:[\w-]+\.)*xhscdn\.com\/\S+$/i.test(avatar) ? { ...profile, avatar } : profile
})
const liveReply = z.object({
	id: z.string(),
	author: commentAuthor,
	content: z.string(),
	createdAt: nullableNumber,
	likes: nullableNumber,
	ipLocation: nullableText,
	replyTo: nullableText
})
const liveComment = z.object({
	id: z.string(),
	author: commentAuthor,
	content: z.string(),
	createdAt: nullableNumber,
	likes: nullableNumber,
	ipLocation: nullableText,
	repliesCount: z.number().nullish().transform(value => value ?? 0),
	repliesHasMore: z.boolean().nullish().transform(value => value ?? false),
	repliesCursor: nullableText,
	replies: z.array(liveReply).nullish().transform(value => value ?? [])
})
const commentPageData = z.object({
	comments: z.array(liveComment),
	cursor: nullableText,
	hasMore: z.boolean()
}).transform(data => ({
	items: data.comments,
	cursor: data.hasMore ? data.cursor : null,
	hasMore: data.hasMore
}))
const replyPageData = z.object({
	replies: z.array(liveReply),
	cursor: nullableText,
	hasMore: z.boolean()
}).transform(data => ({
	items: data.replies,
	cursor: data.hasMore ? data.cursor : null,
	hasMore: data.hasMore
}))

const suggestItem = z.object({
	text: textValue,
	type: textValue,
	searchType: textValue
})
const suggestData = z.object({
	items: z.array(suggestItem).nullish().transform(value => value ?? [])
})

const trendingQuery = z.object({
	title: textValue,
	desc: textValue,
	searchWord: textValue,
	type: textValue
})
const trendingAiWord = z.object({
	title: textValue,
	desc: textValue,
	searchWord: textValue,
	icon: textValue
})
const trendingData = z.object({
	title: textValue,
	queries: z.array(trendingQuery).nullish().transform(value => value ?? []),
	aiWords: z.array(trendingAiWord).nullish().transform(value => value ?? [])
})

const userCard = z.object({
	id: textValue,
	name: textValue,
	avatar: textValue.transform(secureCdn),
	redId: textValue,
	fans: nullableNumber,
	noteCount: nullableNumber,
	verified: z.boolean().nullish().transform(value => value ?? false),
	subtitle: textValue
})
const userSearchData = z.object({
	items: z.array(userCard).nullish().transform(value => value ?? []),
	hasMore: z.boolean().nullish().transform(value => value ?? false)
})
const userStats = z.object({
	follows: nullableNumber,
	fans: nullableNumber,
	likes: nullableNumber,
	notes: nullableNumber
}).nullish().transform(value => ({
	follows: value?.follows ?? null,
	fans: value?.fans ?? null,
	likes: value?.likes ?? null,
	notes: value?.notes ?? null
}))
const userProfile = z.object({
	id: textValue,
	name: textValue,
	avatar: textValue.transform(secureCdn),
	desc: textValue,
	redId: textValue,
	gender: nullableNumber,
	ipLocation: nullableText,
	tags: z.array(z.string()).nullish().transform(value => value ?? []),
	stats: userStats
})
const userInfoData = z.object({ user: userProfile })
const userNotesData = z.object({
	items: z.array(searchItem).nullish().transform(value => value ?? []),
	cursor: nullableText,
	hasMore: z.boolean().nullish().transform(value => value ?? false)
}).transform(data => ({
	items: data.items,
	cursor: data.hasMore ? data.cursor : null,
	hasMore: data.hasMore
}))
const relatedData = z.object({
	keyword: textValue,
	items: z.array(searchItem).nullish().transform(value => value ?? [])
})

const successEnvelope = z.object({ ok: z.literal(true), data: z.unknown() })
const failureEnvelope = z.object({
	ok: z.literal(false),
	error: z.object({ code: z.string().min(1) })
})

export function createXhsLive(options: XhsLiveOptions = {}): XhsLive {
	const baseUrl = (options.baseUrl ?? '').trim().replace(/\/+$/, '')
	const timeoutMs = options.timeoutMs ?? 8000
	const failureThreshold = Math.max(1, options.failureThreshold ?? 3)
	const cooldownMs = options.cooldownMs ?? 30000
	const fetchImpl = options.fetchImpl ?? fetch
	const clock = options.now ?? Date.now
	const enabled = baseUrl.length > 0
	const tokens = new Map<string, { token: string; expires: number }>()
	let failures = 0
	let openedAt: number | null = null

	function circuitOpen() {
		return openedAt !== null && clock() - openedAt < cooldownMs
	}

	function ready() {
		if (!enabled) throw new XhsLiveError('live_not_configured')
		if (openedAt !== null && clock() - openedAt < cooldownMs) throw new XhsLiveError('circuit_open')
	}

	function fail(error: XhsLiveError): never {
		failures++
		if (failures >= failureThreshold) openedAt = clock()
		throw error
	}

	function succeed() {
		failures = 0
		openedAt = null
	}

	async function request<T>(path: string, params: URLSearchParams, schema: z.ZodType<T>): Promise<T> {
		ready()
		const query = params.toString()
		const url = baseUrl + '/' + path + (query ? '?' + query : '')
		let response: Response
		try {
			response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) })
		} catch (err) {
			const name = typeof err === 'object' && err !== null && 'name' in err ? String(err.name) : ''
			return fail(new XhsLiveError(name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'unreachable'))
		}
		if (response.status !== 200) {
			let code: string | undefined
			try {
				const parsed = failureEnvelope.safeParse(await response.json())
				if (parsed.success) code = parsed.data.error.code
			} catch {
				// 非 JSON 错误体没有可用的错误码，按状态码归类。
			}
			return fail(new XhsLiveError(code ?? 'http_' + response.status))
		}
		let payload: unknown
		try {
			payload = await response.json()
		} catch {
			return fail(new XhsLiveError('invalid_response'))
		}
		const envelope = successEnvelope.safeParse(payload)
		if (!envelope.success) {
			const failed = failureEnvelope.safeParse(payload)
			return fail(new XhsLiveError(failed.success ? failed.data.error.code : 'invalid_response'))
		}
		const parsed = schema.safeParse(envelope.data.data)
		if (!parsed.success) return fail(new XhsLiveError('invalid_response'))
		succeed()
		return parsed.data
	}

	function remember(id: string, token: string) {
		const at = clock()
		for (const [key, entry] of tokens) {
			if (entry.expires <= at) tokens.delete(key)
		}
		// 重新插入最近使用的 ID，满额时按插入顺序淘汰最旧的一条。
		tokens.delete(id)
		tokens.set(id, { token, expires: at + tokenTtlMs })
		while (tokens.size > tokenLimit) {
			const oldest = tokens.keys().next()
			if (oldest.done) break
			tokens.delete(oldest.value)
		}
	}

	function lookupToken(id: string) {
		const entry = tokens.get(id)
		if (!entry) return null
		if (entry.expires <= clock()) {
			tokens.delete(id)
			return null
		}
		return entry.token
	}

	function takeItems(raw: RawSearchItem[]) {
		const items: LiveSearchItem[] = []
		for (const item of raw) {
			if (item.xsecToken) remember(item.id, item.xsecToken)
			items.push({ id: item.id, title: item.title, type: item.type, author: item.author, cover: item.cover, likes: item.likes })
		}
		return items
	}

	// 搜索结果关联当前进程的详情令牌，只合并同时发出的相同搜索。
	const searches = new Map<string, Promise<LiveSearchItem[]>>()
	async function search(q: string, opts: { limit: number; sort: 'general' | 'latest' }): Promise<LiveSearchItem[]> {
		const params = new URLSearchParams({ q, limit: String(opts.limit), sort: opts.sort })
		const key = params.toString()
		const pending = searches.get(key)
		if (pending) return pending
		const job = request('search', params, searchData).then(data => takeItems(data.items))
			.finally(() => searches.delete(key))
		searches.set(key, job)
		return job
	}

	async function note(id: string): Promise<LiveNote> {
		const params = new URLSearchParams({ id })
		const token = lookupToken(id)
		if (token) params.set('token', token)
		const data = await request('note', params, noteData)
		return data.note
	}

	async function comments(id: string, cursor?: string | null): Promise<LiveCommentPage> {
		const params = new URLSearchParams({ noteId: id })
		const token = lookupToken(id)
		if (token) params.set('token', token)
		if (cursor) params.set('cursor', cursor)
		return request('comments', params, commentPageData)
	}

	async function replies(id: string, rootId: string, cursor?: string | null): Promise<LiveReplyPage> {
		const params = new URLSearchParams({ noteId: id, rootId })
		const token = lookupToken(id)
		if (token) params.set('token', token)
		if (cursor) params.set('cursor', cursor)
		return request('replies', params, replyPageData)
	}

	const suggestions = publicLookup('suggest', suggestData, 60000, data => !!data.items.length)
	async function suggest(q: string): Promise<{ items: LiveSuggestItem[] }> {
		if (!enabled) throw new XhsLiveError('live_not_configured')
		return suggestions([baseUrl, q], () => request('suggest', new URLSearchParams({ q }), suggestData))
	}

	async function trending(): Promise<LiveTrending> {
		return request('trending', new URLSearchParams(), trendingData)
	}

	async function searchUsers(q: string, page: number): Promise<{ items: LiveUserCard[]; hasMore: boolean }> {
		const data = await request('user/search', new URLSearchParams({ q, page: String(page) }), userSearchData)
		return { items: data.items, hasMore: data.hasMore }
	}

	async function userInfo(userId: string): Promise<LiveUserProfile> {
		const data = await request('user/info', new URLSearchParams({ userId }), userInfoData)
		return data.user
	}

	async function userNotes(userId: string, cursor?: string | null): Promise<{ items: LiveSearchItem[]; cursor: string | null; hasMore: boolean }> {
		const params = new URLSearchParams({ userId })
		if (cursor) params.set('cursor', cursor)
		const data = await request('user/notes', params, userNotesData)
		return { items: takeItems(data.items), cursor: data.cursor, hasMore: data.hasMore }
	}

	async function related(noteId: string, limit: number): Promise<LiveRelatedPage> {
		const params = new URLSearchParams({ noteId })
		const token = lookupToken(noteId)
		if (token) params.set('token', token)
		params.set('limit', String(limit))
		const data = await request('related', params, relatedData)
		return { keyword: data.keyword, items: takeItems(data.items) }
	}

	return { enabled, search, note, comments, replies, suggest, trending, searchUsers, userInfo, userNotes, related, circuitOpen }
}

function cutToken(value: string) {
	return value.split('!')[0].split('?')[0]
}

export function noWatermarkImage(input: string): string | null {
	let url: URL
	try {
		url = new URL(input)
	} catch {
		return null
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
	const host = url.hostname.toLowerCase()
	if (host !== 'xhscdn.com' && !host.endsWith('.xhscdn.com')) return null
	if (url.pathname === '' || url.pathname === '/') return null
	const marker = url.pathname.match(/\/(notes_pre_post\/|note_pre_post_uhdr\/)/)?.[1]
	let token: string
	if (marker) {
		const rest = cutToken(url.pathname.slice(url.pathname.indexOf(marker) + marker.length))
		if (!rest) return null
		token = marker + rest
	} else if (input.includes('spectrum')) {
		token = cutToken(input.split('/').slice(-2).join('/'))
	} else if (input.includes('.jpg')) {
		token = cutToken(input.split('/').slice(-3).join('/'))
	} else {
		token = cutToken(input.split('/').slice(-1).join('/'))
	}
	if (!token) return null
	return 'https://ci.xiaohongshu.com/' + token + '?imageView2/format/jpeg'
}

export const xhsLive = createXhsLive({
	baseUrl: config.HAKO_XHS_SPIDER_URL,
	timeoutMs: config.HAKO_XHS_SPIDER_TIMEOUT_MS
})
