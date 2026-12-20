import { beginCloud, type Flow } from '../cloud-ai.ts'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { BusinessError } from '../../errors.ts'
import { viewerId } from '../auth/http.ts'
import { category, cents, item, label, minute, month, net, now, refund } from './accounting.ts'
import { ledgerBills, ledgerBudgets, ledgerCategories, ledgerMessages } from './schema.ts'
import { queueMessage } from '../notifications/activity.ts'
import { access, checkPayer, create, duplicate, find, listMonth, preferences, previous,
	receipt, remove, revise, version, type Space } from './book.ts'
import { compareReadings, recognize, recognitionMode } from './recognition.ts'
import { commandEnabled } from '../command-code.ts'
import { transcribe, voiceBatch, voiceRequest } from './voice.ts'

const uuid = z.uuid()
const fields = {
	amountCents: cents.positive(), spentAt: minute, payerId: label(128).min(1), note: label(100),
	merchant: label(80).default(''), category: label(6).min(1), items: z.array(item).max(100).default([]),
	imageIds: z.array(uuid).max(3).refine(ids => new Set(ids).size === ids.length).default([])
}
const scan = z.strictObject({
	imageId: uuid, payerId: fields.payerId, batchId: uuid, clientId: uuid,
	keepPhoto: z.boolean(), auto: z.boolean(), retry: z.strictObject({ id: uuid, version }).optional()
})
const idVersion = z.strictObject({ id: uuid,version })

function parse<T>(schema: z.ZodType<T>, value: unknown) {
	const result = schema.safeParse(value)
	if (!result.success) throw new BusinessError(400,'invalid_request')
	return result.data
}
function scope<T>(req: FastifyRequest, mode: 'share' | 'update', work: (k: Space) => Promise<T>) {
	const { id } = parse(z.object({ id: uuid }), req.params)
	return access(viewerId(req), id, mode, work)
}
const route = (summary: string) => ({ schema: { summary, tags: ['双人账本'], security: [{ bearerAuth: [] }] } })

async function validate(k: Space, data: z.infer<z.ZodObject<typeof fields>>) {
	checkPayer(k,data.payerId)
	const { categories } = await preferences(k)
	const valid = new Set(categories.map(c => c.name))
	if (!valid.has(data.category) || data.items.some(row => !valid.has(row.category))) {
		throw new BusinessError(400,'invalid_category')
	}
	if (data.spentAt > now()) throw new BusinessError(400,'future_expense')
}

let active = 0
async function scanReceipt(req: FastifyRequest) {
	const input = parse(scan,req.body)
	const user = viewerId(req)
	const { id } = parse(z.object({ id:uuid }),req.params)
	const mode = recognitionMode(req.headers)
	if (!mode) throw new BusinessError(503,'recognition_disabled')
	const task = scanTask(user,id,input,mode === 'cloud')
	if (mode === 'cloud') {
		const existing = await access(user,id,'share',async k => {
			checkPayer(k,input.payerId)
			const bill = !input.retry && await previous(k,input.clientId)
			if (bill) return bill
			await receipt(k,input.imageId)
		})
		if (existing) return existing
		return beginCloud(user,task)
	}
	const response = await task.next()
	if (!response.done) throw new BusinessError(503,'recognition_disabled')
	return response.value
}

async function* scanTask(user:string,id:string,input:z.infer<typeof scan>,cloud:boolean): Flow<unknown> {
	const prepare = async (k: Space) => {
		checkPayer(k,input.payerId)
		const bill = await previous(k,input.clientId)
		if (input.retry && (bill?.id !== input.retry.id || bill.version !== input.retry.version ||
			bill.status === 'posted' || bill.imageIds[0] !== input.imageId || bill.batchId !== input.batchId)) {
			throw new BusinessError(409,'bill_changed')
		}
		if (!input.retry && bill) return { existing: bill }
		const image = await receipt(k,input.imageId)
		return { image, bill, categories: (await preferences(k)).categories }
	}
	const source = await access(user,id,'share',prepare)
	if (source.existing) return source.existing
	if (!cloud && active >= 4) throw new BusinessError(429,'recognition_busy')
	if (!cloud) active++
	let result
	try {
		result = yield* recognize(source.image, source.categories,cloud)
	} catch {
		throw new BusinessError(502,'receipt_unavailable')
	} finally {
		if (!cloud) active--
	}
	// Recheck membership, idempotency and both partners' spending after the network call.
	return access(user,id,'update',async k => {
		const current = await prepare(k)
		if (current.existing) return current.existing
		const prior = current.bill
		if (prior && (!result || prior.amountCents && !result.amountCents ||
			!result.reliable && !result.candidates.length && !result.items.length)) return prior
		const found = result && prior ? compareReadings(result,prior) : result
		if (found?.reliable && [found.category,...found.items.map(item => item.category)]
			.some(name => !current.categories.some(category => category.name === name))) {
			throw new BusinessError(409,'categories_changed')
		}
		const duplicateId = found ? await duplicate(k,found,[input.imageId]) : null
		const status = duplicateId ? 'duplicate' : found?.reliable && input.auto && !prior?.duplicateId ? 'posted' :
			found?.candidates.length ? 'review' : 'failed'
		const data = {
			clientId: input.clientId, batchId: input.batchId, payerId: input.payerId, keepPhoto: input.keepPhoto,
			imageIds: input.keepPhoto || status !== 'posted' ? [input.imageId] : [],
			merchant: found?.merchant ?? '', note: prior?.note ?? '', spentAt: found?.spentAt ?? now(),
			amountCents: found?.amountCents ?? 0, category: found?.category ?? '其他',
			items: found?.items ?? [], candidates: found?.candidates ?? [], duplicateId,
			reason: duplicateId ? '疑似重复' : found?.reason || (found ? '' : '未能识别，请重试或手动补录')
		}
		if (current.bill) return revise(k,current.bill,{ ...data,status })
		return create(k,{ ...data,status })
	})
}

async function thread(k: Space, req: FastifyRequest) {
	const { bill } = parse(z.object({ bill: uuid }),req.params)
	const row = await find(k,bill)
	if (row.status !== 'posted') throw new BusinessError(404,'bill_not_found')
	const { tx,spaceId,userId } = k
	if (req.method === 'POST') {
		const data = parse(z.strictObject({ content: label(300).min(1),clientId: uuid }),req.body)
		const [created] = await tx.insert(ledgerMessages)
			.values({ ...data,spaceId,billId: bill,authorId: userId })
			.onConflictDoNothing({ target: [ledgerMessages.billId,ledgerMessages.authorId,ledgerMessages.clientId] })
			.returning({ id: ledgerMessages.id })
		// Never send a bill amount, merchant, attachment or free-form message to the lock screen.
		if (created) await queueMessage(tx,spaceId,bill,userId)
	}
	return tx.select({
		id: ledgerMessages.id,authorId: ledgerMessages.authorId,content: ledgerMessages.content,createdAt: ledgerMessages.createdAt
	}).from(ledgerMessages).where(and(eq(ledgerMessages.spaceId,spaceId),eq(ledgerMessages.billId,bill)))
		.orderBy(ledgerMessages.createdAt,ledgerMessages.id)
}

export async function ledgerRoutes(app: FastifyInstance) {
	app.get('/bills/:bill/messages',route('读取双方留言'),req => scope(req,'share',k => thread(k,req)))
	app.post('/bills/:bill/messages',route('发送账单留言'),req => scope(req,'update',k => thread(k,req)))
	app.get('/', { ...route('月账单与待核对记录'), prefixTrailingSlash: 'no-slash' }, req => {
		const q = parse(z.strictObject({ month }),req.query)
		const mode = recognitionMode(req.headers)
		return scope(req,'share', async k => ({
			...await listMonth(k,q.month,Boolean(mode)), voice:mode === 'cloud', recording:mode === 'cloud' && commandEnabled
		}))
	})
	app.get('/bills/:bill',route('账单详情'),req => {
		const { bill } = parse(z.object({ bill: uuid }),req.params)
		return scope(req,'share',k => find(k,bill))
	})
	app.put('/budget',route('调整月预算'),req => scope(req,'update',async k => {
		const data = parse(z.strictObject({ month,cents }),req.body)
		await k.tx.insert(ledgerBudgets).values({ ...data,spaceId: k.spaceId })
			.onConflictDoUpdate({ target: [ledgerBudgets.spaceId,ledgerBudgets.month],set: { cents: data.cents } })
		return data
	}))
	app.put('/categories',route('调整常用分类及新增分类'),req => scope(req,'update',async k => {
		const data = parse(z.strictObject({ version: z.number().int(), categories: z.array(category).max(80) }),req.body)
		const old = await preferences(k)
		if (old.categoryVersion !== data.version) throw new BusinessError(409,'categories_changed')
		const names = new Set(data.categories.map(row => row.name))
		if (old.categories.some(c => !names.has(c.name)) || data.categories.length !== names.size ||
			data.categories.filter(c => c.quick).length > 5) throw new BusinessError(400,'invalid_category')
		const next = { categories: data.categories,version: data.version + 1 }
		await k.tx.insert(ledgerCategories).values({ spaceId: k.spaceId,...next })
			.onConflictDoUpdate({ target: ledgerCategories.spaceId,set: next })
		return next
	}))
	app.post('/bills',route('手动记一笔'),req => scope(req,'update',async k => {
		const data = parse(z.strictObject({ ...fields,clientId: uuid }),req.body)
		const old = await previous(k,data.clientId)
		if (old) return old
		await validate(k,data)
		return create(k,{ ...data,status: 'posted' })
	}))
	app.post('/scan',route('识别图片、核对并查重'),scanReceipt)
	app.post('/transcribe',{ ...route('转写消费录音'), bodyLimit:450000 },async req => {
		const { audio,preview } = parse(z.strictObject({ audio:z.base64().max(440000),preview:z.boolean().default(false) }),req.body)
		const user = await scope(req,'share',async k => k.userId)
		if (recognitionMode(req.headers) !== 'cloud') throw new BusinessError(503,'voice_disabled')
		return transcribe(user,audio,preview)
	})
	app.post('/voice',route('将口述消费拆分成账单'),req => {
		if (recognitionMode(req.headers) !== 'cloud') throw new BusinessError(503,'recognition_disabled')
		const { id } = parse(z.object({ id:uuid }),req.params)
		return voiceBatch(viewerId(req),id,parse(voiceRequest,req.body))
	})
	app.post('/save',route('修改或核对入账'),req => scope(req,'update',async k => {
		const { id,version: v,force,...data } = parse(z.strictObject({
			...fields,...idVersion.shape,force: z.boolean().default(false)
		}),req.body)
		const row = await find(k,id,v)
		await validate(k,data)
		net({ ...row,...data })
		if (row.refunds.some(r => r.spentAt < data.spentAt)) throw new BusinessError(400,'invalid_refund_time')
		if (row.status !== 'posted') {
			const duplicateId = await duplicate(k,data,row.imageIds)
			if (duplicateId && (!force || duplicateId !== row.duplicateId)) {
				return revise(k,row,{ ...data,imageIds: row.imageIds,status: 'duplicate',duplicateId,reason: '疑似重复' })
			}
			if (!row.keepPhoto) data.imageIds = []
		}
		return revise(k,row,{ ...data,status: 'posted',reason: '',duplicateId: null,candidates: [] })
	}))
	app.post('/refund',route('记录到账退款'),req => scope(req,'update',async k => {
		const { id,version: v,...data } = parse(z.strictObject({ ...idVersion.shape,...refund.shape }),req.body)
		const bill = await find(k,id,v)
		if (bill.status !== 'posted' || data.spentAt < bill.spentAt || data.spentAt > now()) {
			throw new BusinessError(400,'invalid_refund_time')
		}
		const refunds = [...bill.refunds,{ ...data,id: crypto.randomUUID(),authorId: k.userId }]
		net({ ...bill,refunds })
		return revise(k,bill,{ refunds })
	}))
	app.post('/undo-refund',route('撤销一条退款'),req => scope(req,'update',async k => {
		const { id,version: v,refundId } = parse(idVersion.extend({ refundId: uuid }),req.body)
		const bill = await find(k,id,v)
		const refunds = bill.refunds.filter(r => r.id !== refundId)
		if (refunds.length === bill.refunds.length) throw new BusinessError(404,'refund_not_found')
		return revise(k,bill,{ refunds })
	}))
	app.post('/remove',route('删除账单或丢弃待处理图片'),req => scope(req,'update',async k => {
		const { id,version: v } = parse(idVersion,req.body)
		return remove(k,await find(k,id,v))
	}))
	app.post('/restore',route('恢复已删账单及其退款'),req => scope(req,'update',async k => {
		const { id,version: v } = parse(idVersion,req.body)
		return revise(k,await find(k,id,v,true),{ status: 'posted',reason: '' })
	}))
	app.post('/undo-batch',route('撤销本批已入账账单'),req => scope(req,'update',async k => {
		const data = parse(z.strictObject({ batchId: uuid, bills: z.array(idVersion).min(1).max(9) }),req.body)
		const rows = await k.tx.select().from(ledgerBills).where(and(eq(ledgerBills.spaceId,k.spaceId),
			eq(ledgerBills.batchId,data.batchId),eq(ledgerBills.authorId,k.userId),eq(ledgerBills.status,'posted')))
		if (rows.length !== data.bills.length || rows.some(row => !data.bills.some(b => b.id === row.id && b.version === row.version))) {
			throw new BusinessError(409,'bill_changed')
		}
		for (const row of rows) await remove(k,row)
		return { count: rows.length }
	}))
}
