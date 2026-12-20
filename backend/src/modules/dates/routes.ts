import type { FastifyInstance, FastifyRequest } from 'fastify'
import { orm } from '../../db.ts'
import { viewerId } from '../auth/http.ts'
import { lockSpace, type Transaction } from '../families/couples.ts'
import { cadences, covers, kinds } from './schema.ts'
import { createDate, dateList, deleteDate, editDate, linkedRecords, setReminder, type Change, type Fields, type Reminder } from './service.ts'

type Root = { id: string }
type Item = Root & { dateId: string }
const uuid = { type: 'string', format: 'uuid', pattern: '^[0-9a-f-]+$' }
const day = { type: 'string', format: 'date', pattern: '^(19|20|21)[0-9]{2}-[0-9]{2}-[0-9]{2}$' }
const version = { type: 'integer', minimum: 1, maximum: 2147483647 }
const flag = { type: 'boolean' }
const text = (maxLength: number) => ({ type: 'string', maxLength, pattern: '^(?=.*\\S)[^\\x00-\\x1f]+$' })
function object(properties: Record<string, object>, required = Object.keys(properties)) {
	return { type: 'object', properties, required, additionalProperties: false }
}
const fields = {
	title: text(40), kind: { type: 'string', enum: kinds }, startDate: day,
	cadence: { type: 'string', enum: cadences }, cover: { type: 'string', enum: covers },
	coverImageId: { ...uuid, type: ['string','null'] }, pinned: flag,
	location: { ...object({
		name: text(120), address: { type: 'string', maxLength: 300, pattern: '^[^\\x00]*$' },
		latitude: { type: 'number', minimum: -90, maximum: 90 },
		longitude: { type: 'number', minimum: -180, maximum: 180 }
	}), type: ['object','null'] }
}
const common = { tags: ['纪念日'], security: [{ bearerAuth: [] }], params: object({ id: uuid }) }
const single = { ...common, params: object({ id: uuid, dateId: { type: 'string', maxLength: 36, pattern: '^[a-z0-9-]+$' } }) }

function access<T>(req: FastifyRequest<{ Params: Root }>, work: (scope: { tx: Transaction; userId: string; spaceId: string }) => Promise<T>) {
	const userId = viewerId(req)
	const spaceId = req.params.id
	return orm.transaction(async tx => {
		await lockSpace(tx, userId, spaceId, req.method === 'GET' ? 'share' : 'update')
		return work({ tx, userId, spaceId })
	})
}

export async function dateRoutes(app: FastifyInstance) {
	app.get<{ Params: Root }>('/', {
		prefixTrailingSlash: 'no-slash', schema: { ...common, summary: '纪念日、里程碑及我的待发提醒' }
	}, req => access(req, dateList))

	app.post<{ Params: Root; Body: Fields }>('/', {
		prefixTrailingSlash: 'no-slash', schema: { ...common, summary: '添加日子', body: object(fields) }
	}, async (req, reply) => reply.code(201).send(await access(req, scope => createDate(scope, req.body))))

	app.post<{ Params: Item; Body: Change }>('/:dateId', {
		schema: { ...single, summary: '修改、归档、恢复或关联旅行', body: {
			...object({ ...fields, version, archived: flag, enabled: flag, tripId: { ...uuid, type: ['string','null'] } }, ['version']),
			minProperties: 2
		} }
	}, req => access(req, scope => editDate(scope, req.params.dateId, req.body)))

	app.delete<{ Params: Item; Querystring: { version: string } }>('/:dateId', {
		schema: { ...single, summary: '删除日子，保留旅行和日常',
			querystring: object({ version: { type: 'string', pattern: '^[1-9][0-9]{0,9}$' }, confirm: { const: 'true' } }) }
	}, req => access(req, scope => deleteDate(scope, req.params.dateId, Number(req.query.version))))

	app.put<{ Params: Item; Body: Reminder }>('/:dateId/reminder', {
		schema: { ...single, summary: '设置或取消我的单次微信提醒', body: object({
			version, eventDate: day, advance: { type: ['integer','null'], minimum: 0, maximum: 365 },
			time: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' }
		}) }
	}, req => access(req, scope => setReminder(scope, req.params.dateId, req.body)))

	app.get<{ Params: Item }>('/:dateId/records', {
		schema: { ...single, summary: '查看纪念日关联的日常' }
	}, req => access(req, scope => linkedRecords(scope, req.params.dateId)))
}
