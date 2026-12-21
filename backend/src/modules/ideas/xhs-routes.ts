import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import sharp from 'sharp'
import { z } from 'zod'
import { config } from '../../config.ts'
import { db } from '../../db.ts'
import { review } from './storage.ts'
import { BusinessError } from '../../errors.ts'
import { parse } from './input.ts'
import { imagePath, localDirectory, noteId } from './source.ts'
import { archiveComments, archiveNote, archiveRelated, archiveReplies, archiveSearch } from './xhs-fallback.ts'
import { noWatermarkImage, xhsLive, XhsLiveError } from './xhs-live.ts'

const route = (summary: string) => ({
	schema: { summary, tags: ['一起做点什么'], security: [] }
})

const number = (min: number, max: number) => z.string().regex(/^\d{1,16}$/).transform(Number)
	.pipe(z.number().int().min(min).max(max))
const searchQuery = z.object({
	q: z.string().trim().min(1).max(80),
	limit: number(1, 20).default(12),
	sort: z.enum(['general', 'latest']).default('general')
})
const idParams = z.object({ id: noteId })
const mediaParams = z.object({ id: noteId, index: z.string().regex(/^(?:\d{1,2}|thumb)$/) })
const cursorQuery = z.object({ cursor: z.string().trim().max(200).optional() })
const replyParams = z.object({
	id: noteId,
	rootId: z.string().regex(/^(?:[0-9a-f]{24}|archive-\d{1,5})$/)
})
const keywordQuery = z.object({ q: z.string().trim().min(1).max(80) })
const usersSearchQuery = z.object({
	q: z.string().trim().min(1).max(80),
	page: number(1, 20).default(1)
})
const userParams = z.object({ userId: noteId })
const relatedQuery = z.object({ limit: number(1, 12).default(6) })
const noWaterQuery = z.object({ url: z.string().min(10).max(2000) })
const downloadQuery = z.object({
	url: z.string().max(4096).regex(/^https:\/\/[^\s\\]+$/i).pipe(z.url()).transform(value => new URL(value))
		.refine(url => !url.username && !url.password && !url.port &&
			(url.hostname === 'ci.xiaohongshu.com' || url.hostname === 'xhscdn.com' || url.hostname.endsWith('.xhscdn.com')))
})
const maxBytes = 256 * 1024 * 1024
const rangePattern = /^bytes=\d{1,12}-\d{0,12}$/
const proxyLimits = new Map<string, number[]>()
const downloadError = () => new BusinessError(502, 'xhs_download_failed')

function checkProxyRate(ip: string) {
	const now = Date.now()
	const windowStart = now - 60_000
	if (proxyLimits.size > 1000) {
		for (const [key, times] of proxyLimits) {
			if (!times.length || times[times.length - 1] < windowStart) proxyLimits.delete(key)
		}
	}
	const recent = (proxyLimits.get(ip) ?? []).filter(t => t >= windowStart)
	if (recent.length >= 120) throw new BusinessError(429, 'rate_limited')
	recent.push(now)
	proxyLimits.set(ip, recent)
}

// 部分视频 CDN 将 MP4 标为通用二进制。播放器可能从任意偏移起播，单独校验同一资源的文件头。
async function isMp4(url: URL, total: string | null) {
	if (!/^sns-video(?:-[a-z0-9]+)*\.xhscdn\.com$/.test(url.hostname) || !total) return false
	const probe = await fetch(url, {
		headers: { Range: 'bytes=0-15', 'Accept-Encoding': 'identity' },
		redirect: 'manual', signal: AbortSignal.timeout(5000)
	})
	if (probe.status !== 206 || probe.headers.get('content-range') !== 'bytes 0-15/' + total ||
		probe.headers.get('content-length') !== '16') {
		await probe.body?.cancel()
		return false
	}
	const head = Buffer.from(await probe.arrayBuffer())
	return head.length === 16 && head.readUInt32BE(0) >= 16 && head.readUInt32BE(0) <= Number(total) &&
		/^ftyp(?:iso[m2-9]|mp4[12]|avc1)$/.test(head.toString('latin1', 4, 12))
}

async function* limitedMedia(body: NonNullable<Response['body']>) {
	let bytes = 0
	try {
		for await (const chunk of body) {
			bytes += chunk.byteLength
			if (bytes > maxBytes) throw downloadError()
			yield chunk
		}
	} catch {
		throw downloadError()
	}
}

export async function xhsRoutes(app: FastifyInstance) {
	app.get('/api/ideas/xhs/search', route('小红书实时搜索，失败时回退已入库笔记'), async req => {
		const { q, limit, sort } = parse(searchQuery, req.query)
		try {
			const items = await xhsLive.search(q, { limit, sort })
			return { source: 'live' as const, query: q, items }
		} catch (err) {
			req.log.warn({ code: err instanceof XhsLiveError ? err.code : 'live_error' },
				'xhs live search failed; using archive')
		}
		const items = await archiveSearch(q, limit)
		return { source: 'archive' as const, query: q, items }
	})
	app.get('/api/ideas/xhs/search/suggest', route('小红书搜索联想词，失败时回落空列表'), async req => {
		const { q } = parse(keywordQuery, req.query)
		try {
			const { items } = await xhsLive.suggest(q)
			return { source: 'live' as const, query: q, items }
		} catch (err) {
			req.log.warn({ code: err instanceof XhsLiveError ? err.code : 'live_error' },
				'xhs live suggest failed; using archive')
		}
		return { source: 'archive' as const, query: q, items: [] }
	})
	app.get('/api/ideas/xhs/trending', route('小红书热搜与 AI 词，失败时回落空列表'), async req => {
		try {
			const trending = await xhsLive.trending()
			return { source: 'live' as const, ...trending }
		} catch (err) {
			req.log.warn({ code: err instanceof XhsLiveError ? err.code : 'live_error' },
				'xhs live trending failed; using archive')
		}
		return { source: 'archive' as const, title: '', queries: [], aiWords: [] }
	})
	app.get('/api/ideas/xhs/notes/:id', route('小红书笔记详情，失败时回退已入库笔记'), async req => {
		const { id } = parse(idParams, req.params)
		try {
			const note = await xhsLive.note(id)
			return { source: 'live' as const, note }
		} catch (err) {
			req.log.warn({ code: err instanceof XhsLiveError ? err.code : 'live_error' },
				'xhs live note failed; using archive')
		}
		const note = await archiveNote(id)
		if (!note) throw new BusinessError(404, 'xhs_note_not_found')
		return { source: 'archive' as const, note }
	})
	app.get('/api/ideas/xhs/notes/:id/comments', route('小红书笔记评论，失败时回退已入库评论'), async req => {
		const { id } = parse(idParams, req.params)
		const { cursor } = parse(cursorQuery, req.query)
		try {
			const page = await xhsLive.comments(id, cursor)
			return { source: 'live' as const, ...page }
		} catch (err) {
			req.log.warn({ code: err instanceof XhsLiveError ? err.code : 'live_error' },
				'xhs live comments failed; using archive')
		}
		const page = await archiveComments(id, cursor)
		if (!page) throw new BusinessError(404, 'xhs_note_not_found')
		return { source: 'archive' as const, ...page }
	})
	app.get('/api/ideas/xhs/notes/:id/comments/:rootId/replies', route('小红书评论回复，失败时回退已入库回复'), async req => {
		const { id, rootId } = parse(replyParams, req.params)
		const { cursor } = parse(cursorQuery, req.query)
		if (rootId.startsWith('archive-')) {
			const page = await archiveReplies(id, rootId, cursor)
			if (!page) throw new BusinessError(404, 'xhs_comment_not_found')
			return { source: 'archive' as const, ...page }
		}
		try {
			const page = await xhsLive.replies(id, rootId, cursor)
			return { source: 'live' as const, ...page }
		} catch (err) {
			req.log.warn({ code: err instanceof XhsLiveError ? err.code : 'live_error' },
				'xhs live replies failed; using archive')
		}
		const page = await archiveReplies(id, rootId, cursor)
		if (!page) throw new BusinessError(404, 'xhs_comment_not_found')
		return { source: 'archive' as const, ...page }
	})
	app.get('/api/ideas/xhs/notes/:id/related', route('小红书笔记相关推荐，失败时回退已入库笔记'), async req => {
		const { id } = parse(idParams, req.params)
		const { limit } = parse(relatedQuery, req.query)
		try {
			const related = await xhsLive.related(id, limit)
			return { source: 'live' as const, ...related }
		} catch (err) {
			req.log.warn({ code: err instanceof XhsLiveError ? err.code : 'live_error' },
				'xhs live related failed; using archive')
		}
		const related = await archiveRelated(id, limit)
		if (!related) throw new BusinessError(404, 'xhs_note_not_found')
		return { source: 'archive' as const, ...related }
	})
	app.get('/api/ideas/xhs/users/search', route('小红书用户搜索，失败时回落空列表'), async req => {
		const { q, page } = parse(usersSearchQuery, req.query)
		try {
			const { items, hasMore } = await xhsLive.searchUsers(q, page)
			return { source: 'live' as const, query: q, page, items, hasMore }
		} catch (err) {
			req.log.warn({ code: err instanceof XhsLiveError ? err.code : 'live_error' },
				'xhs live user search failed; using archive')
		}
		return { source: 'archive' as const, query: q, page, items: [], hasMore: false }
	})
	app.get('/api/ideas/xhs/users/:userId', route('小红书用户资料，失败时返回未找到'), async req => {
		const { userId } = parse(userParams, req.params)
		try {
			const user = await xhsLive.userInfo(userId)
			return { source: 'live' as const, user }
		} catch (err) {
			req.log.warn({ code: err instanceof XhsLiveError ? err.code : 'live_error' },
				'xhs live user info failed')
		}
		throw new BusinessError(404, 'xhs_user_not_found')
	})
	app.get('/api/ideas/xhs/users/:userId/notes', route('小红书用户笔记列表，失败时回落空列表'), async req => {
		const { userId } = parse(userParams, req.params)
		const { cursor } = parse(cursorQuery, req.query)
		try {
			const page = await xhsLive.userNotes(userId, cursor)
			return { source: 'live' as const, ...page }
		} catch (err) {
			req.log.warn({ code: err instanceof XhsLiveError ? err.code : 'live_error' },
				'xhs live user notes failed; using archive')
		}
		return { source: 'archive' as const, items: [], cursor: null, hasMore: false }
	})
	app.get('/api/ideas/xhs/no-water-image', route('小红书图片去水印地址推导'), async req => {
		const { url } = parse(noWaterQuery, req.query)
		const result = noWatermarkImage(url)
		if (!result) throw new BusinessError(400, 'invalid_request')
		return { url: result }
	})
	async function proxy(req: FastifyRequest, reply: FastifyReply, inline: boolean) {
		checkProxyRate(req.ip || 'unknown')
		const { url } = parse(downloadQuery, req.query)
		const headers = new Headers({ 'Accept-Encoding': 'identity' })
		if (req.headers.range !== undefined) {
			const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range.trim() : ''
			if (!rangePattern.test(rangeHeader)) throw new BusinessError(400, 'invalid_request')
			headers.set('Range', rangeHeader)
		}
		const response = await fetch(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(120_000) })
			.catch(() => { throw downloadError() })
		const { status, body } = response
		const type = response.headers.get('content-type') || ''
		const mime = type.split(';')[0].trim().toLowerCase()
		const size = response.headers.get('content-length')
		const range = response.headers.get('content-range')
		if (!body || (status !== 200 && status !== 206) || (status === 206 && !range) ||
			!/^(?:(?:image|video)\/[\w.+-]+|application\/octet-stream)$/.test(mime) ||
			(size !== null && !(Number(size) > 0 && Number(size) <= maxBytes))) {
			await body?.cancel().catch(() => {})
			throw downloadError()
		}
		let contentType = type
		if (inline && !/^(?:image\/(?:jpeg|png|webp|gif|avif)|video\/(?:mp4|webm|quicktime))$/.test(mime)) {
			const total = status === 206 ? range?.split('/')[1] ?? null : size
			if (mime !== 'application/octet-stream' || !await isMp4(url, total).catch(() => false)) {
				await body.cancel().catch(() => {})
				throw downloadError()
			}
			contentType = 'video/mp4'
		}
		const video = mime.startsWith('video/') || (mime === 'application/octet-stream' &&
			(url.hostname.startsWith('sns-video') || /\.mp4$/i.test(url.pathname)))
		reply.code(status).type(contentType).header('Cache-Control', 'no-store')
			.header('X-Content-Type-Options', 'nosniff')
			.header('Content-Disposition', inline ? 'inline' : video ? 'attachment; filename="hako.mp4"' : 'attachment; filename="hako.jpg"')
		if (status === 206 || response.headers.get('accept-ranges') === 'bytes') reply.header('Accept-Ranges', 'bytes')
		if (size) reply.header('Content-Length', size)
		if (status === 206 && range) reply.header('Content-Range', range)
		return reply.send(Readable.from(limitedMedia(body), { objectMode: false }))
	}
	app.get('/api/ideas/xhs/download', route('下载小红书图片或视频'), (req, reply) => proxy(req, reply, false))
	app.get('/api/ideas/xhs/preview', route('预览小红书图片或视频'), (req, reply) => proxy(req, reply, true))
	app.get('/api/ideas/xhs/media/:id/:index', route('小红书入库笔记图片'), async (req, reply) => {
		const { id, index } = parse(mediaParams, req.params)
		const mediaDir = config.HAKO_XHS_MEDIA_DIR
		if (!review || !mediaDir || !localDirectory(mediaDir)) {
			throw new BusinessError(404, 'image_not_found')
		}
		const result = await db.query<{ images: unknown }>(
			`SELECT images FROM ideas WHERE id = $1 AND kind = 'note' AND status = 'local_review' LIMIT 1`,
			['xhs-' + id]
		)
		const images = Array.isArray(result.rows[0]?.images) ? result.rows[0].images : []
		const raw = images[index === 'thumb' ? 0 : Number(index)]
		const src = typeof raw === 'object' && raw !== null && 'src' in raw && typeof raw.src === 'string'
			? raw.src : null
		if (!src || !imagePath.test(src)) throw new BusinessError(404, 'image_not_found')
		try {
			const data = await readFile(join(resolve(mediaDir), src))
			if (index === 'thumb') {
				const small = await sharp(data).resize({ width: 480, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer()
				return reply.header('Cache-Control', 'private, max-age=300').type('image/webp').send(small)
			}
			return reply.type('image/webp').send(data)
		} catch (err) {
			if (err instanceof Error && 'code' in err && err.code === 'ENOENT') {
				throw new BusinessError(404, 'image_not_found')
			}
			throw err
		}
	})
}
