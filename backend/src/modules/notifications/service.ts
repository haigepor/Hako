import { randomUUID } from 'node:crypto'
import { and, eq, sql } from 'drizzle-orm'
import { config } from '../../config.ts'
import { BusinessError } from '../../errors.ts'
import { accounts } from '../../schema.ts'
import type { Transaction } from '../families/couples.ts'
import { trips } from '../travel/schema.ts'
import { dateReminders as jobs, type Reminder } from './schema.ts'

// These six public template IDs belong to this Mini Program only. Fields are in template display order.
const c = config
export const catalog = {
	message: { template:'JN7UZlRAEIvxr69v95vIylGuyeux1IdlNgJDcFN3nZY', fields:['name2','thing3','thing5','time4'] },
	countdown: { template:'3mWbGLHn_6dfJQ_6p2NaLBrrLh9yeWectLTjbCpkqX8', fields:['thing1','thing4','time3','thing5'] },
	birthday: { template:'drP3e49gjezKMgpdMug8nVvfC69Wt9e1QvbjNdbsqo8', fields:['name1','date2','time5','thing3'] },
	menu: { template:'l_6TaYxueXKABEvX3svPzSmLZoE5G5HQ67XU3fGVPK0', fields:['thing1','thing6','thing5','phrase3','thing4'] },
	trip: { template:'3sFr7gDQEP9_9ZapUStIZDaxZ55raTsYCe00VzbbKSc', fields:['thing2','date3','thing23','thing24'] },
	date: { template:'2CSoJwMYrcr4SueFCthlvyEYfkLknJAmuxBn8aIgrJs', fields:['thing1','time2','thing6','time7','thing3'] }
}
export const templates: Partial<typeof catalog> = c.WECHAT_APP_ID === 'wx353638c04f6581c9' && c.WECHAT_APP_SECRET ? catalog : {}

export async function recipient(tx: Transaction, userId: string) {
	const [account] = await tx.select({ id: accounts.accountId }).from(accounts).where(and(
		eq(accounts.providerId,'wechat-mini'), eq(accounts.userId, userId),
		sql`split_part(${accounts.accountId}, ':', 1) = ${c.WECHAT_APP_ID}`
	)).for('share')
	return account?.id.split(':')[1]
}

type Schedule = Pick<Reminder,'spaceId'|'userId'|'dateId'|'eventDate'> & { dueAt: Date | null }

function subject(space: string, kind: Reminder['kind'], id: string) {
	return and(eq(jobs.spaceId, space), eq(jobs.kind, kind), eq(jobs.dateId, id))
}
export async function cancelDate(tx: Transaction, space: string, id: string) {
	await tx.delete(jobs).where(subject(space, 'date', id))
}
export async function cancelTrip(tx: Transaction, space: string, id: string) {
	await tx.delete(jobs).where(subject(space, 'trip', id))
}
async function schedule(tx: Transaction, kind: Reminder['kind'], input: Schedule, template: keyof typeof templates) {
	const { userId, spaceId, dateId, eventDate, dueAt } = input
	if (!dueAt) {
		await tx.delete(jobs).where(and(subject(spaceId,kind,dateId),eq(jobs.userId,userId)))
		return
	}
	const templateId = templates[template]?.template
	if (!templateId) throw new BusinessError(503,'reminder_not_configured')
	if (!await recipient(tx,userId)) throw new BusinessError(409,'wechat_not_bound')
	// A new id prevents completion of an older in-flight delivery from updating its replacement.
	const values = { id: randomUUID(), dueAt, eventDate, templateId }
	await tx.insert(jobs).values({ spaceId, userId, dateId, kind, ...values }).onConflictDoUpdate({
		target: [jobs.spaceId,jobs.userId,jobs.kind,jobs.dateId],
		set: { ...values, status: 'pending', errorCode: null }
	})
}

export function scheduleDate(tx: Transaction, input: Schedule & {title: string; kind:'anniversary'|'birthday'|'countdown'}) {
	return schedule(tx,'date',input,input.kind === 'anniversary' ? 'date' : input.kind)
}

export function tripInfo(trip: typeof trips.$inferSelect) {
	const [day] = trip.days
	const from = day.origin?.name || day.stops[0]?.place.name
	const to = day.stops.at(-1)?.place.name
	if (!from || !to || (!day.origin && day.stops.length < 2)) return null
	return { from, to, date: trip.startDate }
}

export async function tripReminder(tx: Transaction, userId: string, spaceId: string, tripId: string,
	change?: { version: number; enabled: boolean }) {
	const [trip] = await tx.select().from(trips).where(and(eq(trips.spaceId,spaceId),eq(trips.id,tripId)))
	if (!trip) throw new BusinessError(404,'trip_not_found')
	const info = tripInfo(trip)
	const dueAt = new Date(trip.startDate + 'T20:00:00+08:00')
	dueAt.setUTCDate(dueAt.getUTCDate() - 1)
	const available = Boolean(info && dueAt.getTime() > Date.now())
	if (change) {
		if (change.version !== trip.version) throw new BusinessError(409,'trip_version_conflict')
		if (change.enabled && !available) throw new BusinessError(400,'invalid_departure')
		await schedule(tx,'trip',{ userId,spaceId,dateId:tripId,eventDate:trip.startDate,dueAt:change.enabled ? dueAt : null },'trip')
	}
	const [job] = await tx.select({status:jobs.status}).from(jobs)
		.where(and(subject(spaceId,'trip',tripId),eq(jobs.userId,userId)))
	return { available, enabled: job?.status === 'pending', template: templates.trip?.template ?? null }
}
