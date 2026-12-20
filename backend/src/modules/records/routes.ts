import type { FastifyInstance, FastifyRequest } from 'fastify'
import { eq, sql } from 'drizzle-orm'
import { families } from '../../schema.ts'
import { recordUpdates } from '../updates.ts'
import { labels, changeLabel, suggestions } from './discovery.ts'
import { orm } from '../../db.ts'
import { viewerId } from '../auth/http.ts'
import { lockSpace } from '../families/couples.ts'
import { album, calendar, linkableMenus, detail, load, replies, timeline, type Filters, type Page, type OrderPage, type Space } from './read.ts'
import { createRecord, editPerspective, editRecord, expectVersion, mark, removeRecord, reply, type Content, type Fields } from './write.ts'
import { linkDateRecord } from '../dates/service.ts'

type Root = { id: string }
type Item = Root & { recordId: string }
type Version = { version: number }
type Created = { clientId: string }
const common = { tags: ['双人回忆'], security: [{ bearerAuth: [] }] }
const uuid = { type: 'string', format: 'uuid', pattern: '^[0-9a-f-]+$' }
const version = { type: 'integer', minimum: 1, maximum: 2147483647 }
const flag = { type: 'boolean' }
const text = (maxLength: number, required = false) => ({
	type: 'string', maxLength, pattern: required ? '^(?=[\\s\\S]*\\S)[^\\x00]+$' : '^[^\\x00]*$'
})
function object(properties: Record<string, object>, required = Object.keys(properties)) {
	return { type: 'object', properties, required, additionalProperties: false }
}
const root = object({ id: uuid })
const item = object({ id: uuid, recordId: uuid })
const page = {
	limit: { type: 'string', pattern: '^([1-9]|[1-4][0-9]|50)$' }, offset: { type: 'string', pattern: '^[0-9]{1,7}$' }
}
const date = { type: 'string', format: 'date', pattern: '^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$' }
const month = { type: 'string', pattern: '^(?!0000)[0-9]{4}-(0[1-9]|1[0-2])$' }
const filter = object({
	...page, date, month, from: date, to: date, dishId: uuid, withOrder: { const: 'true' }, q: text(80, true), tag: text(16, true), orderId: uuid,
	media: { type: 'string', enum: ['image','video','text'] },
	person: { type: 'string', enum: ['me','partner'] }, favorite: { const: 'true' }, withPhotos: { const: 'true' }
}, [])
const content = { body: text(2000), imageIds: { type: 'array', maxItems: 9, uniqueItems: true, items: uuid } }
const fields = {
	...content, draft: flag, anniversaryDate: { ...date, type: ['string','null'] },
	occurredAt: { type: 'string', format: 'date-time', pattern: '^(?!0000).+(Z|[+-][0-9]{2}:[0-9]{2})$' },
	location: { ...text(80), type: ['string','null'] }, orderId: { ...uuid, type: ['string','null'] },
	orderSelection: { type: 'array', minItems: 1, maxItems: 30, items: object({
		dishId: uuid, name: text(25, true), portions: { type: 'integer', minimum: 1, maximum: 99 },
		coverImageId: { ...uuid, type: ['string','null'] }
	}) },
	tags: { type: 'array', uniqueItems: true, maxItems: 10, items: text(16, true) }
}
const deleteQuery = object({ version: { type: 'string', pattern: '^[1-9][0-9]{0,9}$' }, confirm: { const: 'true' } })

async function access<T>(request: FastifyRequest<{ Params: Root }>, mode: 'share' | 'update', work: (k: Space) => Promise<T>) {
	const userId = viewerId(request)
	const spaceId = request.params.id
	let changed = false
	const answer = await orm.transaction(async tx => {
		await lockSpace(tx, userId, spaceId, mode)
		const k: Space = { tx, spaceId, userId }
		const value = await work(k)
		if (k.changed) {
			await tx.update(families).set({ recordRevision: sql`${families.recordRevision} + 1` }).where(eq(families.id, spaceId))
			changed = true
		}
		return value
	})
	if (changed) recordUpdates.notify(spaceId)
	return answer
}

export async function recordRoutes(app: FastifyInstance) {
	app.get<{ Params: Root; Querystring: { after?: string } }>('/sync', {
		schema: { ...common, params: root, summary: '等待公开记录变更',
			querystring: object({ after: { type: 'string', pattern: '^[0-9]{1,10}$' } }, []) }
	}, async (req, reply) => {
		const read = () => access(req, 'share', async k => {
			const [row] = await k.tx.select({ revision: families.recordRevision }).from(families).where(eq(families.id, k.spaceId))
			return row.revision
		})
		const after = req.query.after
		const revision = after === undefined ? await read() : await recordUpdates.wait(req.params.id, Number(after), reply.raw, read)
		return { revision }
	})

	app.get<{ Params: Root; Querystring: { q: string } }>('/suggestions', {
		schema: { ...common, params: root, summary: '按正文、地点、标签及菜名联想', querystring: object({ q: text(80, true) }) }
	}, req => access(req, 'share', k => suggestions(k, req.query.q)))

	type Label = Root & { labelId: string }
	for (const kind of ['tag','place'] as const) {
		const path = kind === 'tag' ? '/tags' : '/places'
		const title = kind === 'tag' ? '标签' : '常用地点'
		const params = object({ id: uuid, labelId: uuid })
		const body = object({ name: text(kind === 'tag' ? 16 : 80, true) })
		app.get<{ Params: Root; Querystring: { q?: string } }>(path, {
			schema: { ...common, params: root, summary: '查找' + title, querystring: object({ q: text(80) }, []) }
		}, req => access(req, 'share', k => labels(k, kind, req.query.q)))
		app.post<{ Params: Root; Body: { name: string } }>(path, {
			schema: { ...common, params: root, summary: '新建' + title, body }
		}, async (req, res) => res.code(201).send(await access(req, 'update', k => changeLabel(k, kind, undefined, req.body.name))))
		app.patch<{ Params: Label; Body: { name: string } }>(path + '/:labelId', {
			schema: { ...common, params, summary: '修改' + title, body }
		}, req => access(req, 'update', k => changeLabel(k, kind, req.params.labelId, req.body.name)))
		app.delete<{ Params: Label }>(path + '/:labelId', {
			schema: { ...common, params, summary: '移除' + title }
		}, req => access(req, 'update', k => changeLabel(k, kind, req.params.labelId)))
	}

	app.get<{ Params: Root; Querystring: Filters }>('/', {
		prefixTrailingSlash: 'no-slash', schema: { ...common, params: root, querystring: filter, summary: '时光轴、搜索与筛选' }
	}, req => access(req, 'share', k => timeline(k, req.query, 'timeline')))

	app.get<{ Params: Root; Querystring: Page }>('/drafts', {
		schema: { ...common, params: root, querystring: object(page, []), summary: '我的草稿' }
	}, req => access(req, 'share', k => timeline(k, req.query, 'drafts')))

	app.get<{ Params: Root; Querystring: OrderPage }>('/orders', {
		schema: { ...common, params: root, querystring: object({ ...page, orderId: uuid,
			slot: { type: 'string', enum: ['breakfast','lunch','dinner','supper'] } }, []), summary: '可关联的菜单' }
	}, req => access(req, 'share', k => linkableMenus(k, req.query)))

	app.get<{ Params: Root; Querystring: Filters }>('/album', {
		schema: { ...common, params: root, querystring: filter, summary: '共同相册，按记录和视角定位照片' }
	}, req => access(req, 'share', k => album(k, req.query)))

	app.get<{ Params: Root; Querystring: { month: string } }>('/calendar', {
		schema: { ...common, params: root, querystring: object({ month }), summary: '按北京时间汇总有记录的日期' }
	}, req => access(req, 'share', k => calendar(k, req.query.month)))

	app.get<{ Params: Root; Querystring: Filters }>('/memories', {
		schema: { ...common, params: root, querystring: object({ ...page, date }, []), summary: '往年今日与纪念日' }
	}, req => access(req, 'share', k => timeline(k, req.query, 'memories')))

	app.post<{ Params: Root; Body: Fields & Created & { dateLink?: { dateId: string; day: string } } }>('/', {
		prefixTrailingSlash: 'no-slash',
		schema: { ...common, params: root, body: object({ ...fields, clientId: uuid,
			dateLink: object({ dateId: text(36,true), day: date })
		}, ['clientId']), summary: '发布记录或保存私人草稿' }
	}, async (req, res) => {
		const result = await access(req, 'update', async k => {
			const { row, created } = await createRecord(k, req.body)
			const link = req.body.dateLink
			if (created && link) await linkDateRecord(k.tx, k.spaceId, k.userId, link.dateId, link.day, row.id)
			return { created, story: await detail(k, row) }
		})
		return res.code(result.created ? 201 : 200).send(result.story)
	})

	app.get<{ Params: Item }>('/:recordId', {
		schema: { ...common, params: item, summary: '记录详情，主视角在前' }
	}, req => access(req, 'share', async k => detail(k, await load(k, req.params.recordId, true))))

	app.route<{ Params: Item; Body: Version & Fields }>({
		method: ['PATCH','POST'], url: '/:recordId',
		schema: { ...common, params: item, summary: '作者编辑记录或发布草稿',
			body: { ...object({ version, ...fields }, ['version']), minProperties: 2 } },
		handler: req => access(req, 'update', async k => {
			const row = await load(k, req.params.recordId, true)
			expectVersion(row, req.body.version)
			return detail(k, await editRecord(k, row, req.body))
		})
	})

	app.put<{ Params: Item; Body: Version & Content }>('/:recordId/perspective', {
		schema: { ...common, params: item, summary: '另一半补充或编辑自己的视角',
			body: { ...object({ version, ...content }, ['version']), minProperties: 2 } }
	}, req => access(req, 'update', async k => {
		const row = await load(k, req.params.recordId)
		expectVersion(row, req.body.version)
		return detail(k, await editPerspective(k, row, req.body))
	}))

	app.delete<{ Params: Item; Querystring: { version: string } }>('/:recordId/perspective', {
		schema: { ...common, params: item, querystring: deleteQuery, summary: '移除本人补充的视角' }
	}, req => access(req, 'update', async k => {
		const row = await load(k, req.params.recordId)
		expectVersion(row, Number(req.query.version))
		return detail(k, await editPerspective(k, row, null))
	}))

	app.delete<{ Params: Item; Querystring: { version: string } }>('/:recordId', {
		schema: { ...common, params: item, querystring: deleteQuery, summary: '作者删除整条记录及双方的补充与回应' }
	}, req => access(req, 'update', async k => {
		const row = await load(k, req.params.recordId, true)
		expectVersion(row, Number(req.query.version))
		return removeRecord(k, row)
	}))

	app.put<{ Params: Item; Body: { liked?: boolean; favorite?: boolean } }>('/:recordId/marks', {
		schema: { ...common, params: item, summary: '设置我的喜欢和收藏',
			body: { ...object({ liked: flag, favorite: flag }, []), minProperties: 1 } }
	}, req => access(req, 'update', async k => mark(k, await load(k, req.params.recordId), req.body)))

	app.post<{ Params: Item; Body: Created & { body: string } }>('/:recordId/replies', {
		schema: { ...common, params: item, summary: '回应同一条记录，支持重发', body: object({ clientId: uuid, body: text(500, true) }) }
	}, req => access(req, 'update', async k => reply(k, await load(k, req.params.recordId), req.body)))

	app.get<{ Params: Item; Querystring: Page }>('/:recordId/replies', {
		schema: { ...common, params: item, summary: '按时间查看回应', querystring: object(page, []) }
	}, req => access(req, 'share', async k => {
		const row = await load(k, req.params.recordId)
		return replies(k, row.id, req.query)
	}))
}
