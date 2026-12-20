import type { FastifyInstance } from 'fastify'
import { and, eq } from 'drizzle-orm'
import { families, type Meal, type Submission } from '../../schema.ts'
import { BusinessError } from '../../errors.ts'
import { viewerId } from '../auth/http.ts'
import { inKitchen, type Kitchen } from '../kitchen/catalog.ts'
import {
	editDish, expectVersion, load, openMenu, repeatOrder, schedule, selectDish, setMessage, shop,
	type Schedule, type Selection, type Slot, type TasteChange
} from './menu.ts'
import { decide, history, orders, present, submit, type Decision, type OrderFilter } from './orders.ts'
import { remaining, type ShoppingChange } from './shopping.ts'
import { waitForMeals } from './updates.ts'
import { dateReminders as reminders } from '../notifications/schema.ts'
import { templates } from '../notifications/service.ts'

type Space = { id: string }
type Plan = Space & { mealId: string }
type Item = Plan & { dishId: string }
type Version = { version: number }
const common = { tags: ['点菜与订单'], security: [{ bearerAuth: [] }] }
const uuid = { type: 'string', format: 'uuid', pattern: '^[0-9a-f-]+$' }
const mealDate = { type: 'string', format: 'date', pattern: '^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$' }
const serveTime = { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' }
const version = { type: 'integer', minimum: 1, maximum: 2147483647 }
const number = { type: 'integer', minimum: 1, maximum: 99 }
const choices = (...values: string[]) => ({ type: 'string', enum: values })
const slot = choices('breakfast','lunch','dinner','supper')
const text = (maxLength: number, required = false) => ({
	type: 'string', maxLength, pattern: required ? '^(?=.*\\S)[^\\x00-\\x1f\\x7f]+$' : '^[^\\x00]*$'
})
function object(properties: Record<string, object>, required = Object.keys(properties)) {
	return { type: 'object', additionalProperties: false, properties, required }
}
const space = object({ id: uuid })
const plan = object({ id: uuid, mealId: uuid })
const item = object({ id: uuid, mealId: uuid, dishId: uuid })
const edits = (fields: Record<string, object>) => ({ ...object({ version, ...fields }, ['version']), minProperties: 2 })
const ingredient = object({
	name: text(24, true), unit: text(8, true), amount: { type: 'number', exclusiveMinimum: 0, maximum: 1000000 },
	icon: { type: 'string', pattern: '^[a-z]{1,24}$' }
}, ['name','amount','unit'])
const shopping = { oneOf: [
	object({ version, action: choices('add'), ingredient, merge: { type: 'boolean' } }, ['version','action','ingredient']),
	object({ version, action: choices('edit'), id: uuid, ingredient }),
	object({ version, action: choices('remove','restore'), id: uuid }),
	object({ version, action: choices('check'), id: uuid, bought: { type: 'boolean' },
		expectedAmount: { type:'number', exclusiveMinimum:0 } }, ['version','action','id','bought'])
] }
const submission = { oneOf: [
	object({ version, mode: choices('self'), privateNote: text(100) }, ['version','mode']),
	object({ version, mode: choices('partner'), message: text(100) }, ['version','mode']),
	object({ version, mode: choices('together'), message: text(100),
		tasks: object({ initiator: text(40, true), partner: text(40, true) }) }, ['version','mode','tasks'])
] }
const decision = { oneOf: [
	object({ version, action: choices('accept','decline','withdraw','agree','keep','complete') }),
	object({ version, action: choices('propose'), time: serveTime })
] }
const taste = {
	remember: { type:'boolean' }, note:text(40),
	tags: { type:'array', maxItems:8, uniqueItems:true, items:text(12,true) }
}
const pagination = {
	limit: { type: 'string', pattern: '^([1-9]|[1-4][0-9]|50)$' },
	offset: { type: 'string', pattern: '^[0-9]{1,7}$' }
}
const filter = object({
	mealDate, slot, group: choices('pending','active','ended'), initiator: choices('me','partner'),
	chef: choices('me','partner','together'), ...pagination
}, [])

async function presentMenu(k: Kitchen, meal: Meal) {
	const result = present(meal, k.userId)
	const template = templates.menu?.template
	if (meal.shared || meal.status !== 'draft' || !template) return { ...result, subscribed: false }
	const [subscription] = await k.tx.select({ id: reminders.id }).from(reminders).where(and(
		eq(reminders.spaceId, k.spaceId), eq(reminders.userId, k.userId), eq(reminders.kind, 'menu'),
		eq(reminders.dateId, meal.id), eq(reminders.status, 'waiting'), eq(reminders.templateId, template)
	))
	return { ...result, subscribed: !!subscription }
}

function update(userId: string, params: Plan, expected: number | undefined, task: (k: Kitchen, meal: Meal) => Promise<Meal>) {
	return inKitchen(userId, params.id, 'update', async k => {
		const meal = await load(k, params.mealId)
		if (expected !== undefined) expectVersion(meal, expected)
		return presentMenu(k, await task(k, meal))
	})
}

export async function mealRoutes(app: FastifyInstance) {
	app.get<{ Params: Space; Querystring: { after?: string } }>('/meal-sync', {
		schema: {
			...common, params: space, summary: '读取或等待空间菜单和订单变更',
			querystring: object({ after: { type: 'string', pattern: '^[0-9]{1,10}$' } }, [])
		}
	}, async (req, reply) => {
		const id = req.params.id
		const read = () => inKitchen(viewerId(req), id, 'share', async ({ tx }) => {
			const [space] = await tx.select({ revision: families.mealRevision }).from(families).where(eq(families.id, id))
			return space.revision
		})
		const after = req.query.after
		const revision = after === undefined ? await read() : await waitForMeals(id, Number(after), reply.raw, read)
		return { revision }
	})

	app.post<{ Params: Space; Body: Slot & { shared?:true } }>('/menus', {
		schema: { ...common, params: space, summary: '打开当日共享菜单或原有餐次草稿',
			body: object({ mealDate, slot, shared:{ const:true } },['mealDate','slot']) }
	}, req => inKitchen(viewerId(req), req.params.id, 'update', async k => presentMenu(k, await openMenu(k, req.body))))

	app.get<{ Params: Space; Querystring: Pick<OrderFilter,'offset'|'limit'> }>('/menus/history', {
		schema: { ...common, params: space, summary: '过去的共享菜单和原有订单', querystring:object(pagination,[]) }
	}, req => inKitchen(viewerId(req), req.params.id, 'share', k => history(k,req.query)))

	app.post<{ Params: Plan; Body: Version & { message:string } }>('/menus/:mealId/message', {
		schema: { ...common, params: plan, summary: '更新共享菜单留言', body:object({ version,message:text(100) }) }
	}, req => update(viewerId(req),req.params,req.body.version,(k,meal) => setMessage(k,meal,req.body.message)))

	app.get<{ Params: Plan }>('/menus/:mealId', {
		schema: { ...common, params: plan, summary: '读取菜单及采购进度，已提交时返回订单' }
	}, req => inKitchen(viewerId(req), req.params.id, 'share', async k => presentMenu(k, await load(k, req.params.mealId))))

	app.patch<{ Params: Plan; Body: Version & Schedule }>('/menus/:mealId', {
		schema: { ...common, params: plan, summary: '调整日期、餐次、开饭时间或人数', body: edits({ mealDate, slot, serveTime, diners: number }) }
	}, req => {
		const { version, ...fields } = req.body
		return update(viewerId(req), req.params, version, (k, meal) => schedule(k, meal, fields))
	})

	app.put<{ Params: Item; Body: TasteChange }>('/menus/:mealId/items/:dishId', {
		schema: { ...common, params: item, summary: '我也想吃，不累加份数', body: object(taste,[]) }
	}, req => update(viewerId(req), req.params, undefined, (k, meal) => selectDish(k, meal, req.params.dishId,req.body)))

	app.route<{ Params: Item; Body: Version & Selection }>({
		method: ['PATCH','POST'], url: '/menus/:mealId/items/:dishId',
		schema: {
			...common, params: item, summary: '调整想吃的人、份数和本次口味',
			body: edits({ portions: number, person: choices('me','partner','both'), ...taste })
		},
		handler: req => update(viewerId(req), req.params, req.body.version, (k, meal) => editDish(k, meal, req.params.dishId, req.body))
	})

	app.delete<{ Params: Item; Querystring: { version: string } }>('/menus/:mealId/items/:dishId', {
		schema: { ...common, params: item, summary: '共享菜单仅取消本人选择，旧草稿移除整道菜',
			querystring: object({ version: { type: 'string', pattern: '^[1-9][0-9]{0,9}$' } }) }
	}, req => update(viewerId(req), req.params, Number(req.query.version), (k, meal) => editDish(k, meal, req.params.dishId, null)))

	app.post<{ Params: Plan; Body: Version & ShoppingChange }>('/menus/:mealId/groceries', {
		schema: { ...common, params: plan, summary: '增改食材、勾选、移除或撤销', body: shopping }
	}, req => update(viewerId(req), req.params, undefined, (k, meal) => shop(k, meal, req.body)))

	app.get<{ Params: Plan; Querystring: { view?: string } }>('/menus/:mealId/groceries', {
		schema: { ...common, params: plan, summary: '生成不含备注的采购清单', querystring: object({ view: choices('all','pending') }, []) }
	}, req => inKitchen(viewerId(req), req.params.id, 'share', async k => {
		const meal = await load(k, req.params.mealId)
		const rows = meal.groceries.filter(r => !r.removed && (req.query.view !== 'pending' || !r.bought))
		return { version: meal.version, total: rows.length, items: rows.map(row => ({
			name:row.name,amount:req.query.view === 'pending' ? remaining(row) : row.amount,unit:row.unit
		})) }
	}))

	app.post<{ Params: Plan; Body: Version & { orderId: string } }>('/menus/:mealId/repeat', {
		schema: { ...common, params: plan, summary: '将历史菜单按当前配方重新点到空菜单', body: object({ version, orderId: uuid }) }
	}, req => update(viewerId(req), req.params, req.body.version, (k, meal) => repeatOrder(k, meal, req.body.orderId)))

	app.post<{ Params: Plan; Body: Submission }>('/menus/:mealId/submit', {
		schema: { ...common, params: plan, summary: '保存个人计划、请对方掌勺或邀请一起做', body: submission }
	}, req => update(viewerId(req), req.params, undefined, (k, meal) => submit(k, meal, req.body)))

	app.get<{ Params: Space; Querystring: OrderFilter }>('/orders', {
		schema: { ...common, params: space, summary: '按日期、餐次、发起人、主厨和状态查询订单', querystring: filter }
	}, req => inKitchen(viewerId(req), req.params.id, 'share', k => orders(k, req.query)))

	app.get<{ Params: Plan }>('/orders/:mealId', {
		schema: { ...common, params: plan, summary: '读取订单及本人可执行的操作' }
	}, req => inKitchen(viewerId(req), req.params.id, 'share', async k => {
		const meal = await load(k, req.params.mealId)
		if (!meal.submission) throw new BusinessError(404, 'order_not_found')
		return present(meal, k.userId)
	}))

	app.post<{ Params: Plan; Body: Version & { action: Decision; time?: string } }>('/orders/:mealId/actions', {
		schema: { ...common, params: plan, summary: '接单、协商开饭时间、撤回、婉拒或完成', body: decision }
	}, req => update(viewerId(req), req.params, req.body.version, (k, meal) => decide(k, meal, req.body.action, req.body.time)))
}
