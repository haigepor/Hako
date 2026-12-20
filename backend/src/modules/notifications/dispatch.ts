import { and, eq, gt, isNull, lt, lte, sql } from 'drizzle-orm'
import { z } from 'zod'
import { config } from '../../config.ts'
import { orm } from '../../db.ts'
import { families, familyMembers, users } from '../../schema.ts'
import { coupleDates } from '../dates/schema.ts'
import { trips } from '../travel/schema.ts'
import { dateReminders as jobs, type Reminder } from './schema.ts'
import { templates, recipient, tripInfo } from './service.ts'
import { activityContent } from './activity.ts'

let cached: { value: string; expires: number } | undefined
async function post(path: string, body: object) {
	const response = await fetch('https://api.weixin.qq.com/cgi-bin/' + path, {
		method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body),
		signal:AbortSignal.timeout(5500), redirect:'error'
	})
	if (!response.ok) throw new Error('wechat_unavailable')
	return response.json()
}

async function accessToken() {
	if (cached && cached.expires > Date.now()) return cached.value
	const data = z.object({ access_token:z.string().min(1), expires_in:z.number().positive() }).parse(await post('stable_token', {
		grant_type:'client_credential', appid:config.WECHAT_APP_ID, secret:config.WECHAT_APP_SECRET, force_refresh:false
	}))
	cached = { value:data.access_token, expires:Date.now() + (data.expires_in - 120) * 1000 }
	return cached.value
}

export function fieldData(fields: string[], values: string[]) {
	return Object.fromEntries(fields.map((key,i) => {
		const value = values[i].replace(/[\r\n\t]/g,' ').trim()
		const limit = key.startsWith('thing') ? 20 : key.startsWith('name') ? 10 : key.startsWith('phrase') ? 5 : 32
		return [key,{ value:[...value].slice(0,limit).join('') }]
	}))
}

export async function subscriptionPayload(job: Reminder) {
	const { kind, dateId, userId, spaceId, templateId, eventDate } = job
	return orm.transaction(async tx => {
		// A WeChat rebind replaces the account and cancels outstanding jobs together.
		// Read the locked account before checking whether this job survived.
		const touser = await recipient(tx,userId)
		if (!touser) return null
		const [active] = await tx.select({ id: jobs.id }).from(jobs)
			.innerJoin(familyMembers, and(eq(familyMembers.familyId,jobs.spaceId),eq(familyMembers.userId,jobs.userId)))
			.innerJoin(families,eq(families.id,jobs.spaceId)).innerJoin(users,eq(users.id,jobs.userId))
			.where(and(eq(jobs.id,job.id),eq(jobs.userId,userId),eq(jobs.spaceId,spaceId),
				sql`${jobs.status} in ('pending','sending')`,isNull(families.archivedAt),
				isNull(familyMembers.endedAt),sql`${users.banned} is not true`))
		if (!active) return null
		const payload = { touser, template_id:templateId, lang:'zh_CN', miniprogram_state:config.WECHAT_RELEASE }
		if (kind === 'menu' || kind === 'message') {
			const template = templates[kind]
			if (!template || template.template !== templateId) return null
			const result = await activityContent(tx,job)
			return result && { ...payload,page:result.page,data:fieldData(template.fields,result.values) }
		}
		if (kind === 'trip') {
			const template = templates.trip
			if (!template || template.template !== templateId) return null
			const [trip] = await tx.select().from(trips).where(and(eq(trips.spaceId,spaceId),eq(trips.id,dateId)))
			const info = trip && tripInfo(trip)
			if (!info || info.date !== eventDate) return null
			return { ...payload, page:'subpackages/travel/index?tripId=' + dateId,
				data:fieldData(template.fields,[trip.title,eventDate,info.from,info.to]) }
		}
		const [date] = await tx.select().from(coupleDates).where(and(eq(coupleDates.spaceId,spaceId),eq(coupleDates.id,dateId)))
		if (!date || date.archived || !date.enabled) return null
		const template = templates[date.kind === 'anniversary' ? 'date' : date.kind]
		if (!template || template.template !== templateId) return null
		const time = new Date(job.dueAt.getTime()+28800000).toISOString().slice(0,16).replace('T',' ')
		const values = date.kind === 'birthday'
			? [date.title.replace(/的?生日$/,'') || '寿星',date.startDate,eventDate,'别忘了送上生日祝福']
			: date.kind === 'countdown'
				? [date.title,date.location?.name || '未设置地点',eventDate,'提醒：' + time]
				: [date.title,eventDate,'纪念日',time,'你设置的纪念日提醒']
		return { ...payload, page:'subpackages/dates/index?dateId=' + encodeURIComponent(dateId) + '&spaceId=' + spaceId,
			data:fieldData(template.fields,values) }
	})
}

async function deliver(job: Reminder) {
	let token: string
	try {
		token = await accessToken()
	} catch {
		return 'token_unavailable'
	}
	const body = await subscriptionPayload(job).catch(() => undefined)
	if (body === undefined) return 'payload_unavailable'
	if (!body) return 'cancelled'
	try {
		const result = z.object({ errcode:z.number() }).parse(await post(
			'message/subscribe/send?access_token=' + encodeURIComponent(token), body))
		if ([40001,40014,42001].includes(result.errcode)) cached = undefined
		return result.errcode === 0 ? null : String(result.errcode)
	} catch {
		// A lost response may already have consumed an authorization. Never blindly send again.
		return 'unconfirmed'
	}
}

// Only preparation failures can be retried. Preserve dueAt for the template and expiry check.
export function deliveryOutcome(previous: string | null, errorCode: string | null): Pick<Reminder,'status'|'errorCode'> {
	if ((errorCode === 'token_unavailable' || errorCode === 'payload_unavailable') && previous !== 'retry_2') {
		return { status:'pending',errorCode:previous === 'retry_1' ? 'retry_2' : 'retry_1' }
	}
	return { status:errorCode ? 'failed' : 'sent',errorCode }
}

export async function dispatch() {
	const earliest = new Date(Date.now() - 30 * 60000)
	await orm.update(jobs).set({ status:'failed', errorCode:'expired' })
		.where(and(sql`${jobs.status} in ('pending','sending')`,lte(jobs.dueAt,earliest)))
	for (let i=0; i<10; i++) {
		const job = await orm.transaction(async tx => {
			const [row] = await tx.select().from(jobs).where(and(eq(jobs.status,'pending'),
				gt(jobs.dueAt,earliest),lt(jobs.dueAt,new Date()))).orderBy(jobs.dueAt).limit(1).for('update',{skipLocked:true})
			if (row) await tx.update(jobs).set({ status:'sending' }).where(eq(jobs.id,row.id))
			return row
		})
		if (!job) break
		const outcome = deliveryOutcome(job.errorCode,await deliver(job))
		await orm.update(jobs).set(outcome).where(and(eq(jobs.id,job.id),eq(jobs.status,'sending')))
		if (outcome.status === 'pending') break // Retry on the next dispatcher tick.
	}
}
