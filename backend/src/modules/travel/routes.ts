import { beginCloud, cloudEnabled } from '../cloud-ai.ts'
import type { FastifyInstance } from 'fastify'
import { and, desc, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { familyMembers } from '../../schema.ts'
import { orm } from '../../db.ts'
import { config } from '../../config.ts'
import { BusinessError } from '../../errors.ts'
import { viewerId } from '../auth/http.ts'
import { lockSpace, type Transaction } from '../families/couples.ts'
import { suggestRoute } from '../ai.ts'
import { cancelTrip } from '../notifications/service.ts'
import { ledgerBills } from '../ledger/schema.ts'
import { net, shares } from '../ledger/accounting.ts'
import { comments, marks, mapDrafts, stopNotes, tripCompanions, trips, type Day, type PackingItem, type Place, type Point, type Stop } from './schema.ts'
import { optimize, recommend, road } from './planner.ts'
import { itinerary, wishKey, type Pace } from './itinerary.ts'
import { guideFlow, parseGuideText } from './guide-parser.ts'

type Space = { id: string }
type Item = Space & { tripId: string }
type Draft = { title: string; startDate: string; days: Day[] }
type PlanRequest = { version:number; targets:string[]; count:number; pace:Pace; ai:boolean }
type Mark = { active: boolean } & ({ kind: 'wish'; place: Place } | { kind: 'like' | 'route' | 'share'; target: string })

const object = (properties: Record<string, object>) => ({
	type: 'object', properties, required: Object.keys(properties), additionalProperties: false
})
const uuid = { type: 'string', format: 'uuid', pattern: '^[0-9a-f-]+$' }
const flag = { type: 'boolean' }
const common = { tags: ['双人旅行'], security: [{ bearerAuth: [] }], params: object({ id: uuid }) }
const item = object({ id: uuid, tripId: uuid })
const version = { type: 'integer', minimum: 1, maximum: 2147483647 }
const point = {
	latitude: { type: 'number', minimum: -90, maximum: 90 },
	longitude: { type: 'number', minimum: -180, maximum: 180 }
}
const label = (maxLength: number) => ({ type: 'string', maxLength, pattern: '^(?=.*\\S)[^\\x00-\\x1f\\x7f]+$' })
const place = object({ ...point, name: label(80), address: { type: 'string', maxLength: 200, pattern: '^[^\\x00]*$' } })
type Arrangement = Omit<Stop,'place'>
const arrangement = {
	minutes: { type: 'integer', minimum: 1, maximum: 1440 },
	at: { type: 'string', pattern: '^$|^([01][0-9]|2[0-3]):[0-5][0-9]$' },
	note: { type: 'string', maxLength: 500, pattern: '^[^\\x00]*$' }
}
const stop = object({ place, ...arrangement })
const day = object({
	origin: { ...place, type: ['object', 'null'] }, loop: flag,
	stops: { type: 'array', maxItems: 20, items: stop }
})
const draft = {
	title: label(48), startDate: { type: 'string', format: 'date', pattern: '^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
	days: { type: 'array', minItems: 1, maxItems: 30, items: day }
}
const target = { type: 'string', pattern: '^[a-z0-9-]{1,50}$' }
const packingItem = object({
	id: label(64),
	title: label(60),
	group: { type: 'string', enum: ['证件', '数码', '日化', '衣物', '其他'] },
	owner: { type: 'string', enum: ['me', 'partner', 'both'] },
	checked: flag
})
const companionBody = object({
	packing: { type: 'array', maxItems: 80, items: packingItem },
	visited: { type: 'array', maxItems: 600, uniqueItems: true, items: label(200) },
	budgetCents: { type: 'integer', minimum: 0, maximum: 999999999 },
	version: { type: 'integer', minimum: 0, maximum: 2147483646 }
})
type CompanionDraft = { packing: PackingItem[]; visited: string[]; budgetCents: number; version: number }

function addDaysIso(startDate: string, offset: number) {
	return new Date(Date.parse(startDate + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10)
}

function checkTrip(data: Draft) {
	if (data.days.some(day => day.loop && !day.origin)) throw new BusinessError(400, 'origin_missing')
	return { title: data.title.trim(), startDate: data.startDate, days: data.days }
}

function access<T>(user: string, id: string, mode: 'share' | 'update', run: (tx: Transaction) => Promise<T>) {
	return orm.transaction(async tx => {
		await lockSpace(tx, user, id, mode)
		return run(tx)
	})
}

// 单进程内按个人账号或双人空间限制外部调用，等待外部服务时不持有数据库连接或空间锁。
const usage = new Map<string, number[]>()
function limit(id: string) {
	const now = Date.now()
	const times = (usage.get(id) ?? []).filter(t => now - t < 60000)
	if (times.length >= 8) throw new BusinessError(429, 'travel_limit')
	usage.set(id, [...times, now])
}

export async function stopNoteRoutes(app:FastifyInstance) {
	registerTrips(app, 'personal')
	type Params = { routeKey:string }
	type Note = Arrangement & { station:string; version:number }
	const schema = {
		tags:['双人旅行'], security:[{ bearerAuth:[] }],
		params:object({ routeKey:{ type:'string', pattern:'^(guide-[a-z0-9-]{1,50}|map-[0-9]{1,16}-[0-9]{1,16})$' } })
	}
	const draftVersion = { ...version,minimum:0,maximum:2147483646 }
	const draftFields = { spots:mapDrafts.spots, version:mapDrafts.version }
	const fields = { station:stopNotes.station, minutes:stopNotes.minutes, at:stopNotes.at, note:stopNotes.note, version:stopNotes.version }
	app.get<{ Params:Params }>('/stop-notes/:routeKey', {
		schema:{ ...schema, summary:'本人的路线地点安排' }
	}, async req => {
		const userId = viewerId(req)
		const { routeKey } = req.params
		const items = await orm.select(fields).from(stopNotes).where(and(eq(stopNotes.userId,userId),eq(stopNotes.routeKey,routeKey)))
		if (!routeKey.startsWith('map-')) return { items }
		const [draft] = await orm.select(draftFields).from(mapDrafts).where(and(eq(mapDrafts.userId,userId),eq(mapDrafts.routeKey,routeKey)))
		return { items,draft:draft ?? { spots:[],version:0 } }
	})
	app.post<{ Params:Params; Body:{ spots:number[]; version:number } }>('/map-drafts/:routeKey', {
		schema:{ ...schema, summary:'保存本人在城市地图上的选站顺序',
			params:object({ routeKey:{ type:'string', pattern:'^map-[0-9]{1,16}-[0-9]{1,16}$' } }),
			body:object({
				spots:{ type:'array',uniqueItems:true,maxItems:20,items:{ type:'integer',minimum:1,maximum:Number.MAX_SAFE_INTEGER } },
				version:draftVersion
			})
		}
	}, async (req,reply)=>{
		const userId = viewerId(req)
		const { routeKey } = req.params
		const { spots,version } = req.body
		const [saved] = version === 0
			? await orm.insert(mapDrafts).values({userId,routeKey,spots}).onConflictDoNothing().returning(draftFields)
			: await orm.update(mapDrafts).set({spots,version:version+1}).where(and(
				eq(mapDrafts.userId,userId),eq(mapDrafts.routeKey,routeKey),eq(mapDrafts.version,version)
			)).returning(draftFields)
		if (!saved) throw new BusinessError(409,'map_draft_changed')
		return reply.code(version ? 200 : 201).send(saved)
	})
	app.post<{ Params:Params; Body:Note }>('/stop-notes/:routeKey', {
		schema:{ ...schema, summary:'新增或修改本人的地点安排', body:object({
			...arrangement, station:label(200), version:draftVersion
		}) }
	}, async (req,reply)=>{
		const userId = viewerId(req)
		const {routeKey} = req.params
		const {station,version,minutes,at,note} = req.body
		const values = {minutes,at,note}
		const [saved] = version === 0
			? await orm.insert(stopNotes).values({userId,routeKey,station,...values}).onConflictDoNothing().returning(fields)
			: await orm.update(stopNotes).set({...values,version:version+1,updatedAt:new Date()}).where(and(
				eq(stopNotes.userId,userId),eq(stopNotes.routeKey,routeKey),eq(stopNotes.station,station),eq(stopNotes.version,version)
			)).returning(fields)
		if (!saved) throw new BusinessError(409,'stop_note_changed')
		return reply.code(version ? 200 : 201).send(saved)
	})

	app.post<{ Body: { text: string; city?: string } }>('/parse-guide', {
		schema: {
			tags: ['双人旅行'],
			security: [{ bearerAuth: [] }],
			summary: 'AI 深度解析攻略文本为结构化站点列表',
			body: {
				type: 'object',
				required: ['text'],
				additionalProperties: false,
				properties: {
					text: { type: 'string', minLength: 2, maxLength: 3000 },
					city: { type: 'string', maxLength: 40 }
				}
			}
		}
	}, async req => {
		const userId = viewerId(req)
		limit('guide:' + userId)
		const text = req.body.text.trim()
		const city = req.body.city?.trim() || undefined
		if (!text) return { spots: [], byAi: false }
		// 只有支持云函数的客户端才能消费票据。仅配置 Command Code 时由服务端直接返回解析结果。
		const cloudClient = req.headers['x-hako-ai'] === 'cloudbase'
		const legacy = config.LEDGER_AI_URL && config.LEDGER_AI_KEY
		if (cloudEnabled && (cloudClient || (!config.HAKO_AI_BRIDGE_KEY && !legacy))) {
			return beginCloud(userId, guideFlow(text, city))
		}
		return parseGuideText(text, city)
	})
}

// The route prefix determines the owner; neither owner nor source is accepted in a draft.
type TripScope = { id?:string }
type TripParams = TripScope & { tripId:string }
const tripFields = {
	id:trips.id, spaceId:trips.spaceId, title:trips.title, startDate:trips.startDate,
	days:trips.days, version:trips.version, updatedAt:trips.updatedAt
}

function ownedTrip(user:string, { id,tripId }:TripParams) {
	return and(eq(trips.id,tripId),id ? eq(trips.spaceId,id) : eq(trips.ownerId,user))
}

function withTrips<T>(user:string, { id }:TripScope, mode:'share'|'update', run:(tx:Transaction)=>Promise<T>) {
	return id ? access(user,id,mode,run) : orm.transaction(run)
}

function registerTrips(app:FastifyInstance, scope:'personal'|'shared') {
	const schema = scope === 'shared' ? common : { tags:['个人旅行'], security:common.security }
	const params = scope === 'shared' ? item : object({ tripId:uuid })
	app.get<{ Params:TripScope }>('/trips', {
		schema:{ ...schema, summary:'按最近修改时间列出行程' }
	}, async req=>{
		const user = viewerId(req)
		const { id } = req.params
		if (id) return access(user,id,'share',async tx=>({
			items:await tx.select(tripFields).from(trips).where(eq(trips.spaceId,id)).orderBy(desc(trips.updatedAt))
		}))
		const copy = alias(trips,'shared_copy')
		const active = orm.select({ id:familyMembers.familyId }).from(familyMembers).where(and(
			eq(familyMembers.userId,user),eq(familyMembers.isCouple,true),isNull(familyMembers.endedAt)
		))
		const items = await orm.select({ ...tripFields,sharedId:copy.id }).from(trips)
			.leftJoin(copy,and(eq(copy.sourceTripId,trips.id),inArray(copy.spaceId,active)))
			.where(eq(trips.ownerId,user)).orderBy(desc(trips.updatedAt))
		return { items,roadEnabled:Boolean(config.TENCENT_MAP_KEY) }
	})

	app.post<{ Params:TripScope; Body:Draft }>('/trips', {
		schema:{ ...schema,summary:'新建行程',body:object(draft) }
	}, async (req,reply)=>{
		const user = viewerId(req)
		const owner = req.params.id ? { spaceId:req.params.id } : { ownerId:user }
		const saved = await withTrips(user,req.params,'update',async tx=>{
			const [created] = await tx.insert(trips).values({ ...checkTrip(req.body),...owner }).returning(tripFields)
			return created
		})
		return reply.code(201).send(saved)
	})

	app.post<{ Params: TripParams; Body: Draft & { version: number } }>('/trips/:tripId', {
		schema: { ...schema, summary: '核对版本后更新行程', params, body: object({ ...draft, version }) }
	}, req => withTrips(viewerId(req), req.params, 'update', async tx => {
		const [updated] = await tx.update(trips).set({
			...checkTrip(req.body), version: req.body.version + 1, updatedAt: new Date()
		}).where(and(ownedTrip(viewerId(req),req.params), eq(trips.version, req.body.version))).returning(tripFields)
		if (!updated) throw new BusinessError(409, 'trip_changed')
		if (req.params.id) await cancelTrip(tx, req.params.id, req.params.tripId)
		return updated
	}))

	app.post<{ Params:TripParams; Body:Arrangement & { version:number; day:number; index:number } }>('/trips/:tripId/stop-note', {
		schema:{ ...schema, summary:'更新行程内单站的备注和安排', params, body:object({
			...arrangement, version, day:{ type:'integer',minimum:0,maximum:29 }, index:{ type:'integer',minimum:0,maximum:19 }
		}) }
	}, req => withTrips(viewerId(req),req.params,'update',async tx=>{
		const {version,day,index,minutes,at,note} = req.body
		const match = and(ownedTrip(viewerId(req),req.params),eq(trips.version,version))
		const [trip] = await tx.select().from(trips).where(match)
		if (!trip) throw new BusinessError(409,'trip_changed')
		const current = trip.days[day]?.stops[index]
		if (!current) throw new BusinessError(400,'stop_invalid')
		trip.days[day].stops[index] = { ...current,minutes,at,note }
		const [saved] = await tx.update(trips).set({ days:trip.days,version:version+1,updatedAt:new Date() }).where(match).returning(tripFields)
		if (!saved) throw new BusinessError(409,'trip_changed')
		if (req.params.id) await cancelTrip(tx,req.params.id,req.params.tripId)
		return saved
	}))

	app.post<{ Params: TripParams; Body: { version: number } }>('/trips/:tripId/delete', {
		schema: { ...schema, summary: '删除行程', params, body: object({ version }) }
	}, req => withTrips(viewerId(req), req.params, 'update', async tx => {
		if (req.params.id) await cancelTrip(tx, req.params.id, req.params.tripId)
		const [deleted] = await tx.delete(trips).where(and(ownedTrip(viewerId(req),req.params), eq(trips.version, req.body.version))).returning({ id: trips.id })
		if (!deleted) throw new BusinessError(409, 'trip_changed')
		return { ok: true }
	}))

	app.post<{ Params: TripParams; Body: { version: number; day: number; ai: boolean } }>('/trips/:tripId/suggestion', {
		schema: { ...schema, summary: '预览当天顺序，不写入行程', params,
			body: object({ version, day: { type: 'integer', minimum: 0, maximum: 29 }, ai: flag }) }
	}, async req => {
		const user = viewerId(req)
		const { params, body } = req
		const loadDay = () => withTrips(user, params, 'share', async tx => {
			const [trip] = await tx.select().from(trips).where(ownedTrip(user,params))
			if (!trip || trip.version !== body.version) throw new BusinessError(409, 'trip_changed')
			const day = trip.days[body.day]
			if (!day || day.stops.length < 2) throw new BusinessError(400, 'day_invalid')
			return day
		})
		const day = await loadDay()
		if (!body.ai) return { ...await optimize(day), byAi:false }
		limit(params.id ?? 'user:'+user)
		if (cloudEnabled) {
			if (req.headers['x-hako-ai'] !== 'cloudbase') throw new BusinessError(503,'ai_not_configured')
			async function* preview() {
				const result = yield* recommend(await loadDay())
				await loadDay()
				return result
			}
			return beginCloud(user,preview())
		}
		if (req.headers['x-hako-ai'] === 'cloudbase' || req.headers.referer?.startsWith('https://servicewechat.com/')) {
			return { ...await optimize(day), byAi:false }
		}
		return { ...await optimize(day,suggestRoute), byAi:true }
	})

	app.post<{ Params: TripScope; Body: { points: Point[] } }>('/road', {
		schema: { ...schema, summary: '按排列顺序获取腾讯驾车路线', body: object({
			points: { type: 'array', minItems: 2, maxItems: 22, items: object(point) }
		}) }
	}, async req => {
		if (req.params.id) await access(viewerId(req), req.params.id, 'share', async () => {})
		if (!config.TENCENT_MAP_KEY) throw new BusinessError(503, 'road_unavailable')
		limit(req.params.id ?? 'user:'+viewerId(req))
		return road(req.body.points, config.TENCENT_MAP_KEY)
	})

	const companionFields = {
		packing: tripCompanions.packing,
		visited: tripCompanions.visited,
		budgetCents: tripCompanions.budgetCents,
		version: tripCompanions.version
	}

	app.get<{ Params: TripParams }>('/trips/:tripId/companion', {
		schema: { ...schema, summary: '读取行程行前清单、打卡记录与预算', params }
	}, req => withTrips(viewerId(req), req.params, 'share', async tx => {
		const [trip] = await tx.select({ id: trips.id }).from(trips).where(ownedTrip(viewerId(req), req.params))
		if (!trip) throw new BusinessError(404, 'trip_not_found')
		const [row] = await tx.select(companionFields).from(tripCompanions).where(eq(tripCompanions.tripId, trip.id))
		return row ?? { packing: [], visited: [], budgetCents: 0, version: 0 }
	}))

	app.post<{ Params: TripParams; Body: CompanionDraft }>('/trips/:tripId/companion', {
		schema: { ...schema, summary: '云端同步行程行前清单、打卡记录与预算', params, body: companionBody }
	}, async (req, reply) => {
		const saved = await withTrips(viewerId(req), req.params, 'update', async tx => {
			const [trip] = await tx.select({ id: trips.id }).from(trips).where(ownedTrip(viewerId(req), req.params))
			if (!trip) throw new BusinessError(404, 'trip_not_found')
			const { packing, visited, budgetCents, version: ver } = req.body
			const values = { packing, visited, budgetCents }
			const [row] = ver === 0
				? await tx.insert(tripCompanions).values({ tripId: trip.id, ...values }).onConflictDoNothing().returning(companionFields)
				: await tx.update(tripCompanions)
					.set({ ...values, version: ver + 1, updatedAt: new Date() })
					.where(and(eq(tripCompanions.tripId, trip.id), eq(tripCompanions.version, ver)))
					.returning(companionFields)
			if (!row) throw new BusinessError(409, 'companion_changed')
			return row
		})
		return reply.code(req.body.version ? 200 : 201).send(saved)
	})
}

export async function travelRoutes(app:FastifyInstance) {
	registerTrips(app,'shared')
	app.post<{ Params:Item; Body:{ version:number } }>('/trips/:tripId/share', {
		schema:{ ...common,summary:'将本人的行程复制到当前双人空间',params:item,body:object({ version }) }
	}, async (req,reply)=>{
		const user = viewerId(req)
		const { id,tripId } = req.params
		const result = await access(user,id,'update',async tx=>{
			const [source] = await tx.select(tripFields).from(trips)
				.where(and(eq(trips.id,tripId),eq(trips.ownerId,user))).for('update')
			if (!source) throw new BusinessError(404,'trip_not_found')
			const [existing] = await tx.select(tripFields).from(trips)
				.where(and(eq(trips.spaceId,id),eq(trips.sourceTripId,source.id)))
			if (existing) return { status:200,trip:existing }
			if (source.version !== req.body.version) throw new BusinessError(409,'trip_changed')
			const [copy] = await tx.insert(trips).values({
				spaceId:id,sourceTripId:source.id,title:source.title,startDate:source.startDate,days:source.days
			}).returning(tripFields)
			const [sourceCompanion] = await tx.select().from(tripCompanions).where(eq(tripCompanions.tripId, source.id))
			if (sourceCompanion) {
				await tx.insert(tripCompanions).values({
					tripId: copy.id,
					packing: sourceCompanion.packing,
					visited: sourceCompanion.visited,
					budgetCents: sourceCompanion.budgetCents
				}).onConflictDoNothing()
			}
			return { status:201,trip:copy }
		})
		return reply.code(result.status).send(result.trip)
	})

	app.get<{ Params: Item }>('/trips/:tripId/expenses', {
		schema: { ...common, summary: '按行程日期与标题自动归集双人账本花费', params: item }
	}, req => {
		const user = viewerId(req)
		const { id, tripId } = req.params
		return access(user, id, 'share', async tx => {
			const [trip] = await tx.select(tripFields).from(trips).where(ownedTrip(user, { id, tripId }))
			if (!trip) throw new BusinessError(404, 'trip_not_found')
			const [companion] = await tx.select({ budgetCents: tripCompanions.budgetCents }).from(tripCompanions)
				.where(eq(tripCompanions.tripId, trip.id))
			const startDate = trip.startDate
			const endDate = addDaysIso(startDate, Math.max(0, trip.days.length - 1))
			const allPosted = await tx.select().from(ledgerBills).where(and(
				eq(ledgerBills.spaceId, id),
				eq(ledgerBills.status, 'posted'),
				or(
					and(gte(ledgerBills.spentAt, startDate + 'T00:00'), lte(ledgerBills.spentAt, endDate + 'T23:59')),
					gte(ledgerBills.spentAt, addDaysIso(startDate, -60) + 'T00:00')
				)
			)).orderBy(desc(ledgerBills.spentAt), desc(ledgerBills.updatedAt))
			const titleKey = trip.title.trim().toLowerCase()
			const matched = allPosted.filter(bill => {
				const inRange = bill.spentAt >= startDate + 'T00:00' && bill.spentAt <= endDate + 'T23:59'
				if (inRange) return true
				if (titleKey.length < 2) return false
				return bill.note.toLowerCase().includes(titleKey) || bill.merchant.toLowerCase().includes(titleKey)
			})
			let totalCents = 0
			let mineCents = 0
			let partnerCents = 0
			const categoryTotals = new Map<string, number>()
			const bills = matched.map(row => {
				const amount = net(row)
				totalCents += amount
				if (row.payerId === user) mineCents += amount
				else partnerCents += amount
				for (const share of shares(row)) {
					categoryTotals.set(share.category, (categoryTotals.get(share.category) ?? 0) + share.amountCents)
				}
				return {
					id: row.id,
					spentAt: row.spentAt,
					amountCents: amount,
					category: row.category,
					merchant: row.merchant,
					note: row.note,
					mine: row.payerId === user
				}
			})
			const breakdown = Array.from(categoryTotals, ([category, amountCents]) => ({ category, amountCents }))
				.sort((a, b) => b.amountCents - a.amountCents)
			return {
				startDate,
				endDate,
				budgetCents: companion?.budgetCents ?? 0,
				totalCents,
				mineCents,
				partnerCents,
				count: bills.length,
				breakdown,
				bills: bills.slice(0, 60)
			}
		})
	})

	app.get<{ Params: Space }>('/board', {
		schema: { ...common, summary: '双方意向、地图收藏和笔记互动' }
	}, req => {
		const user = viewerId(req)
		const id = req.params.id
		return access(user, id, 'share', async tx => {
			const rows = await tx.select().from(marks).where(eq(marks.spaceId, id))
			const messages = await tx.select().from(comments).where(eq(comments.spaceId, id)).orderBy(desc(comments.createdAt)).limit(100)
			return {
				roadEnabled: Boolean(config.TENCENT_MAP_KEY),
				marks: rows.map(({ kind, place, target, userId }) => ({ kind, place, target, mine: userId === user })),
				comments: messages.map(({ id, note, content, userId }) => ({ id, note, content, mine: userId === user }))
			}
		})
	})

	app.post<{ Params: Space; Body: Mark }>('/marks', {
		schema: { ...common, summary: '设置本人意向、喜欢、收藏或分享', body: { oneOf: [
			object({ kind: { const: 'wish' }, place, active: flag }),
			object({ kind: { type: 'string', enum: ['like', 'route', 'share'] }, target, active: flag })
		] } }
	}, req => {
		const userId = viewerId(req)
		const spaceId = req.params.id
		const data = req.body
		const place = data.kind === 'wish' ? data.place : null
		const target = data.kind === 'wish'
			? wishKey(data.place)
			: data.target
		return access(userId, spaceId, 'update', async tx => {
			if (data.active) await tx.insert(marks).values({ userId, spaceId, kind: data.kind, place, target }).onConflictDoNothing()
			else await tx.delete(marks).where(and(eq(marks.userId, userId), eq(marks.spaceId, spaceId),
				eq(marks.kind, data.kind), eq(marks.target, target)))
			return { ok: true }
		})
	})

	app.post<{ Params: Space; Body: { note: string; content: string } }>('/comments', {
		schema: { ...common, summary: '在旅行笔记下给另一半留言', body: object({ note: target, content: label(200) }) }
	}, req => {
		const userId = viewerId(req)
		const spaceId = req.params.id
		return access(userId, spaceId, 'update', async tx => {
			await tx.insert(comments).values({ userId, spaceId, note: req.body.note, content: req.body.content.trim() })
			return { ok: true }
		})
	})

	app.post<{ Params: Item; Body: PlanRequest }>('/trips/:tripId/itinerary', {
		schema: { ...common, summary:'从想去清单预览空白日安排', params:item, body:object({
			version, ai:flag, count:{ type:'integer',minimum:1,maximum:30 },
			pace:{ type:'string',enum:['slow','regular','full'] },
			targets:{ type:'array',minItems:1,maxItems:30,uniqueItems:true,items:label(200) }
		}) }
	}, async req => {
		const user = viewerId(req)
		const { params,body } = req
		const load = () => access(user,params.id,'share',async tx => {
			const [trip] = await tx.select().from(trips).where(ownedTrip(user,params))
			if (!trip || trip.version !== body.version) throw new BusinessError(409,'trip_changed')
			const rows = await tx.select({ target:marks.target,place:marks.place }).from(marks)
				.where(and(eq(marks.spaceId,params.id),eq(marks.kind,'wish'),inArray(marks.target,body.targets)))
			const wishes = new Map(rows.map(row => [row.target,row.place]))
			const places = body.targets.map(key => {
				const place = wishes.get(key)
				if (!place) throw new BusinessError(409,'wish_changed')
				return place
			})
			return { days:trip.days,places }
		})
		const { days,places } = await load()
		if (body.ai && places.length > 1 && cloudEnabled && req.headers['x-hako-ai'] === 'cloudbase') {
			limit(params.id)
			async function* preview() {
				const input = await load()
				const result = yield* itinerary(input.days,input.places,body.count,body.pace,true)
				await load()
				return result
			}
			return beginCloud(user,preview())
		}
		const result = await itinerary(days,places,body.count,body.pace,false).next()
		if (!result.done) throw new BusinessError(503,'ai_not_configured')
		return result.value
	})
}
