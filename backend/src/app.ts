import Fastify, { LogController } from 'fastify'
import { createReadStream, existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { imageDir } from './modules/recipes/assets.ts'
import { randomUUID } from 'node:crypto'
import { config } from './config.ts'
import { db } from './db.ts'
import { logger } from './logger.ts'
import { registerDocs } from './docs.ts'
import { authRoutes } from './modules/auth/http.ts'
import { allowedAuthPaths, createAuth } from './modules/auth/routes.ts'
import { closeRedis } from './modules/public-cache.ts'
import { privateRoutes } from './modules/private.ts'
import { cloudRoutes } from './modules/cloud-ai.ts'
import { ideaRoutes } from './modules/ideas/routes.ts'
import { xhsRoutes } from './modules/ideas/xhs-routes.ts'
import { BusinessError } from './errors.ts'

export async function buildApp() {
	const app = Fastify({
		loggerInstance: logger, logController: new LogController({ disableRequestLogging: true }),
		ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
		requestTimeout: 60000, genReqId: () => randomUUID(), exposeHeadRoutes: false
	})
	app.addHook('onClose', async () => {
		closeRedis()
		await db.end()
	})
	app.addHook('onRequest', async (request, reply) => {
		reply.header('cache-control', 'no-store').header('x-request-id', request.id)
	})
	app.addHook('onResponse', async (request, reply) => {
		const path = request.url.split('?')[0]
		const route = path.startsWith('/api/auth/') && allowedAuthPaths.has(path.slice('/api/auth'.length))
			? path : request.routeOptions.url ?? 'unknown'
		const status = reply.statusCode
		request.log[status >= 500 ? 'error' : 'info']({
			method: request.method, route, status, durationMs: Math.round(reply.elapsedTime)
		}, 'Request completed')
	})
	app.setErrorHandler((err, request, reply) => {
		if (err instanceof BusinessError) return reply.code(err.statusCode).send({ error: err.message, requestId: request.id })
		const status = err instanceof Error && 'statusCode' in err && typeof err.statusCode === 'number'
			&& err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500
		if (status === 500) request.log.error({ err }, 'Request failed')
		return reply.code(status).send({ error: status === 500 ? 'internal_error' : 'invalid_request', requestId: request.id })
	})
	app.setNotFoundHandler((request, reply) => {
		if (request.url.split('?')[0] === '/api/health') {
			return reply.code(405).header('allow', 'GET').send({ error: 'method_not_allowed' })
		}
		return reply.code(404).send({ error: 'not_found' })
	})

	const auth = config.DATABASE_URL && config.BETTER_AUTH_SECRET ? createAuth(config.BETTER_AUTH_SECRET) : null
	if (config.API_DOCS) await registerDocs(app, auth)
	await app.register(authRoutes, { auth })
	// 三组路由依赖同一个可选的地点数据源。未安装时不注册，安装不全时让启动报错。
	const travel = new URL('./modules/travel/public-routes.ts', import.meta.url)
	if (existsSync(travel)) {
		const { publicTravelRoutes } = await import(travel.href)
		const { searchRoutes } = await import(new URL('./modules/search/routes.ts', import.meta.url).href)
		const { discoverRoutes } = await import(new URL('./modules/discover/routes.ts', import.meta.url).href)
		await app.register(publicTravelRoutes)
		await app.register(searchRoutes)
		await app.register(discoverRoutes, { auth })
	}
	await app.register(ideaRoutes, { auth })
	await app.register(xhsRoutes)
	// 微信小程序通过网络加载完整字体，不挤占主包。跨域只开放此公开字体。
	app.get('/api/fonts/MiSans-Regular.woff', async (_, reply) => {
		const url = new URL('./assets/MiSans-Regular.woff', import.meta.url)
		const { size } = await stat(url).catch((err: NodeJS.ErrnoException) => {
			if (err.code === 'ENOENT') throw new BusinessError(404, 'font_not_installed')
			throw err
		})
		return reply.type('font/woff').header('access-control-allow-origin', '*')
			.header('cache-control', 'public, max-age=2592000')
			.header('content-length', size).send(createReadStream(url))
	})
	// 只提供开放数据包中的 WebP；家庭图库仍从私有鉴权路由读取。
	app.get<{ Params: { file: string } }>('/api/recipe-images/:file', async (req, reply) => {
		const { file } = req.params
		if (!/^(?:ai-generated|overview|steps)_[a-z0-9_-]{1,100}\.webp$/.test(file)) throw new BusinessError(404, 'not_found')
		const url = new URL(file, imageDir)
		const info = await stat(url).catch(() => null)
		if (!info?.isFile()) throw new BusinessError(404, 'not_found')
		return reply.type('image/webp').header('cache-control', 'public, max-age=86400')
			.header('content-length', info.size).send(createReadStream(url))
	})
	await app.register(privateRoutes, { auth })
	if (auth) await app.register(cloudRoutes)
	app.get('/api/health', { schema: { summary: '进程存活检查', tags: ['运行状态'] } }, async () => ({ status: 'ok' }))
	app.get('/api/ready', { schema: { summary: '认证与业务数据库就绪检查', tags: ['运行状态'] } }, async (request, reply) => {
		if (!auth) return reply.code(503).send({ error: 'auth_not_configured' })
		try {
			await db.query(`SELECT 1 FROM "user", account, session, verification, "rateLimit", mail_limits LIMIT 0;
				SELECT bio, families.name, family_members.role, images.state FROM user_profiles, families, family_members, images LIMIT 0;
				SELECT anniversary, archived_at, family_members.is_couple, ended_at, partner_alias, notify_menu, share_taste,
					code_digest, hits FROM families, family_members, family_invitations, invitation_limits LIMIT 0;
				SELECT birthday, tastes, custom_tags, avoid, preference FROM user_profiles, taste_preferences LIMIT 0;
				SELECT dishes.version, dish_categories.name, dish_favorites.user_id, dish_images.position, images.space_id
					FROM dishes, dish_categories, dish_favorites, dish_images, images LIMIT 0;
				SELECT families.meal_revision, meals.slot, meals.items, meals.submission, meals.groceries,
					meals.shared, meals.message FROM families, meals LIMIT 0;
				SELECT dish_id, user_id, tags, note FROM dish_tastes LIMIT 0;
				SELECT records.occurred_at, records.version, records.menu_snapshot, record_views.body, record_photos.image_id,
					record_replies.client_id, record_marks.favorite
					FROM records, record_views, record_photos, record_replies, record_marks LIMIT 0;
				SELECT destination, verified_at, checksum, tiered, release_started_at, oss_released_at FROM record_mirrors LIMIT 0;
				SELECT images.duration_ms, families.record_revision, records.anniversary_date, record_labels.kind,
					meal_covers.image_id FROM images, families, records, record_labels, meal_covers LIMIT 0;
				SELECT client_id, content FROM user_feedback LIMIT 0;
				SELECT client_id FROM ledger_messages LIMIT 0;
				SELECT note_id, user_id, kind, created_at, preview FROM discover_note_reactions LIMIT 0;
				SELECT ideas.status, idea_threads.replies, idea_favorites.user_id, idea_progress.version, idea_completions.record_id
					FROM ideas, idea_threads, idea_favorites, idea_progress, idea_completions LIMIT 0;
				SELECT user_id, route_key, spots, version FROM travel_map_drafts LIMIT 0;
				SELECT user_id, route_key, station, minutes, at_time, note, version FROM travel_stop_notes LIMIT 0;
				SELECT trip_id, packing, visited, budget_cents, version FROM trip_companions LIMIT 0;
				SELECT ledger_bills.amount_cents, ledger_bills.voice, trips.days, trips.owner_id, trips.source_trip_id, couple_dates.start_date, reminders.due_at
					FROM ledger_bills, trips, couple_dates, reminders LIMIT 0`)
			return { status: 'ready' }
		} catch (err) {
			request.log.error({ err }, 'Database not ready')
			return reply.code(503).send({ error: 'database_unavailable' })
		}
	})
	return app
}
