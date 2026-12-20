import { readFile } from 'node:fs/promises'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import sharp from 'sharp'
import { z } from 'zod'
import { config } from '../../config.ts'
import { orm } from '../../db.ts'
import { BusinessError } from '../../errors.ts'
import { type Auth, viewerId } from '../auth/http.ts'
import { byId, change, filters, offset, parse, scope } from './input.ts'
import { ideas } from './schema.ts'
import { comments, detail, favorite, feed, read, update, visibleId } from './service.ts'
import { fileFor } from './storage.ts'

const route = (summary: string, signedIn = false) => ({
	schema: { summary, tags: ['一起做点什么'], security: signedIn ? [{ bearerAuth: [] }] : [] }
})

async function viewer(auth: Auth | null, req: FastifyRequest) {
	const authorization = req.headers.authorization
	if (!authorization) return null
	const session = await auth?.api.getSession({ headers: { authorization }, query: { disableRefresh: true } })
	if (!session || session.user.banned) throw new BusinessError(401, 'unauthorized')
	return session.user.id
}

export async function ideaRoutes(app: FastifyInstance, { auth }: { auth: Auth | null }) {
	app.addHook('onRequest', async () => {
		if (!config.DATABASE_URL) throw new BusinessError(503, 'database_not_configured')
	})
	app.get('/api/ideas', route('灵感列表、条件筛选与结果数'), async req => {
		const query = parse(filters, req.query)
		return read(await viewer(auth, req), query.spaceId, k => feed(k, query))
	})
	app.get('/api/ideas/:id', route('灵感详情与双人进度'), async req => {
		const { id } = parse(byId, req.params)
		const { spaceId } = parse(scope, req.query)
		return read(await viewer(auth, req), spaceId, k => detail(k, id))
	})
	app.get('/api/ideas/:id/comments', route('原笔记评论与楼内回复'), async req => {
		const { id } = parse(byId, req.params)
		const query = parse(z.strictObject({ offset }), req.query)
		return comments(id, query.offset)
	})
	app.get('/api/ideas/media/:id/:index', route('灵感图集图片'), async (req, reply) => {
		const { id, index } = parse(byId.extend({ index: z.string().regex(/^(?:\d{1,5}|thumb)$/) }), req.params)
		const [item] = await orm.select({ images: ideas.images, kind: ideas.kind }).from(ideas).where(visibleId(id))
		const thumb = index === 'thumb'
		const image = item?.images[thumb ? 0 : Number(index)]
		if (!image) throw new BusinessError(404, 'image_not_found')
		try {
			const data = await readFile(fileFor(item.kind, image.src))
			if (thumb) {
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

export async function privateIdeaRoutes(app: FastifyInstance) {
	app.put('/api/ideas/:id/favorite', route('保存或取消个人收藏', true), async req => {
		const { id } = parse(byId, req.params)
		const { value } = parse(z.strictObject({ value: z.boolean() }), req.body)
		return favorite(viewerId(req), id, value)
	})
	app.post('/api/couples/:spaceId/ideas/:id', route('更新意愿、准备、安排、完成和日常关联', true), async req => {
		const { id, spaceId } = parse(byId.extend({ spaceId: z.uuid() }), req.params)
		return update(viewerId(req), spaceId, id, parse(change, req.body))
	})
}
