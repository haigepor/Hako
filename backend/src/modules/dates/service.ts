import { randomUUID } from 'node:crypto'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { BusinessError } from '../../errors.ts'
import { families, images, records, recordViews } from '../../schema.ts'
import type { Transaction } from '../families/couples.ts'
import { dateReminders } from '../notifications/schema.ts'
import { cancelDate, scheduleDate } from '../notifications/service.ts'
import { trips } from '../travel/schema.ts'
import { occurrence, reminderTime, shift, today } from './calendar.ts'
import { coupleDates as dates, dateRecords as links } from './schema.ts'

type Scope = { tx: Transaction; spaceId: string; userId: string }
type Row = typeof dates.$inferSelect
export type Fields = Pick<Row, 'title' | 'kind' | 'startDate' | 'cadence' | 'cover' | 'coverImageId' | 'pinned' | 'location'>
export type Change = Partial<Fields & Pick<Row, 'enabled' | 'archived' | 'tripId'>> & { version: number }
export type Reminder = { version: number; eventDate: string; advance: number | null; time: string }
const milestones = [520, 1000, 1314]
const automatic = ['love', ...milestones.map(n => 'mile-' + n)]
const match = (space: string, id: string) => and(eq(dates.spaceId, space), eq(dates.id, id))

// Invoked under the family write lock, after updating the shared anniversary.
export async function invalidateLoveDates(tx: Transaction, spaceId: string) {
	const [{ anniversary }] = await tx.select({ anniversary: families.anniversary })
		.from(families).where(eq(families.id, spaceId))
	if (!anniversary) {
		await tx.delete(dates).where(and(eq(dates.spaceId, spaceId), inArray(dates.id, automatic)))
		for (const id of automatic) await cancelDate(tx, spaceId, id)
		return
	}
	for (const [i, id] of automatic.entries()) {
		const n = milestones[i - 1]
		const startDate = n ? shift(anniversary, n - 1) : anniversary
		const changed = await tx.insert(dates).values({
			spaceId, id, startDate, kind: 'anniversary', cadence: n ? 'once' : 'yearly',
			title: n ? '在一起第 ' + n + ' 天' : '恋爱纪念日', cover: n ? 'hearts' : 'calendar',
			enabled: !n || n === milestones[0]
		}).onConflictDoUpdate({
			target: [dates.spaceId, dates.id], set: { startDate, version: sql`${dates.version}+1` },
			setWhere: sql`${dates.startDate} <> ${startDate}::date`
		}).returning({ id: dates.id })
		if (changed.length) await cancelDate(tx, spaceId, id)
	}
}

async function load({ tx, spaceId }: Scope, id: string, version?: number) {
	const [row] = await tx.select().from(dates).where(match(spaceId, id))
	if (!row) throw new BusinessError(404, 'date_not_found')
	if (version !== undefined && version !== row.version) throw new BusinessError(409, 'date_version_conflict')
	return row
}

function display(row: Row, now: string) {
	const { eventDate, days } = occurrence(row.startDate, row.cadence, now)
	const years = Number(eventDate.slice(0,4)) - Number(row.startDate.slice(0,4))
	const title = row.id === 'love' && years > 0 ? '恋爱' + (years === 1 ? '一' : years) + '周年' : row.title
	return { ...row, title, eventDate, days }
}

export async function dateList({ tx, spaceId, userId }: Scope) {
	const now = today()
	const result = await tx.select({
		row: dates, dueAt: dateReminders.dueAt, tripTitle: trips.title, tripStart: trips.startDate
	}).from(dates)
		.leftJoin(dateReminders, and(eq(dateReminders.spaceId, spaceId), eq(dateReminders.dateId, dates.id),
			eq(dateReminders.userId, userId), eq(dateReminders.kind, 'date'), eq(dateReminders.status, 'pending')))
		.leftJoin(trips, and(eq(trips.spaceId, spaceId), eq(trips.id, dates.tripId)))
		.where(eq(dates.spaceId, spaceId)).orderBy(dates.id)
	const all = result.map(({ row, dueAt, tripTitle, tripStart }) =>
		({ ...display(row, now), dueAt, tripTitle, tripStart })).sort((a, b) => a.days - b.days)
	const milestones = all.filter(d => d.id.startsWith('mile-'))
	const next = milestones.find(d => d.enabled && d.days >= 0)
	const visible = all.filter(d => !d.archived && (!d.id.startsWith('mile-') || d === next))
	const items = visible.filter(d => d.days >= 0).sort((a, b) => Number(b.pinned) - Number(a.pinned))
	return { today: now, items, milestones, past: visible.filter(d => d.days < 0).reverse(), archived: all.filter(d => d.archived) }
}

async function validate({ tx, spaceId, userId }: Scope, change: Omit<Change, 'version'>, row?: Row) {
	if (change.title !== undefined) change.title = change.title.trim()
	if (change.tripId) {
		const [trip] = await tx.select({ id: trips.id }).from(trips)
			.where(and(eq(trips.spaceId, spaceId), eq(trips.id, change.tripId)))
		if (!trip) throw new BusinessError(404, 'trip_not_found')
	}
	if (change.coverImageId && change.coverImageId !== row?.coverImageId) {
		const [photo] = await tx.select({ id: images.id }).from(images).where(and(
			eq(images.id, change.coverImageId), eq(images.spaceId, spaceId), eq(images.userId, userId),
			eq(images.purpose, 'date'), eq(images.visibility, 'private'), eq(images.state, 'ready')
		)).for('update')
		if (!photo) throw new BusinessError(404, 'image_not_found')
	}
}

export async function createDate(scope: Scope, fields: Fields) {
	await validate(scope, fields)
	const [row] = await scope.tx.insert(dates).values({ ...fields, id: randomUUID(), spaceId: scope.spaceId }).returning()
	return display(row, today())
}

export async function editDate(scope: Scope, id: string, input: Change) {
	const { version, ...change } = input
	const { tx, spaceId } = scope
	const row = await load(scope, id, version)
	if (automatic.includes(id) && ['title','kind','startDate','cadence','archived'].some(field => field in change)) {
		throw new BusinessError(400, 'space_date_readonly')
	}
	if ('enabled' in change && !id.startsWith('mile-')) throw new BusinessError(400, 'not_milestone')
	if (row.archived && change.archived !== false) throw new BusinessError(409, 'date_archived')
	await validate(scope, change, row)
	const [updated] = await tx.update(dates).set({ ...change, version: version + 1 })
		.where(match(spaceId, id)).returning()
	if (updated.archived || !updated.enabled || row.kind !== updated.kind ||
		row.startDate !== updated.startDate || row.cadence !== updated.cadence) {
		await cancelDate(tx, spaceId, id)
	}
	return display(updated, today())
}

export async function deleteDate(scope: Scope, id: string, version: number) {
	await load(scope, id, version)
	if (automatic.includes(id)) throw new BusinessError(400, 'space_date_readonly')
	await cancelDate(scope.tx, scope.spaceId, id)
	await scope.tx.delete(dates).where(match(scope.spaceId, id))
	return { deleted: true }
}

export async function setReminder(scope: Scope, dateId: string, input: Reminder) {
	const row = await load(scope, dateId, input.version)
	const { title, eventDate } = display(row, today())
	if (eventDate !== input.eventDate || row.archived || !row.enabled) throw new BusinessError(409, 'date_version_conflict')
	const dueAt = input.advance === null ? null : reminderTime(eventDate, input.advance, input.time)
	if (dueAt && dueAt.getTime() <= Date.now()) throw new BusinessError(400, 'date_reminder_past')
	const { tx, spaceId, userId } = scope
	await scheduleDate(tx, { spaceId, userId, dateId, title, dueAt, eventDate, kind: row.kind })
	return { dueAt }
}

// Called inside createRecord's transaction, which already holds the active space lock.
export async function linkDateRecord(tx: Transaction, spaceId: string, userId: string, dateId: string, day: string, recordId: string) {
	const row = await load({ tx, spaceId, userId }, dateId)
	const [story] = await tx.select({ occurredAt: records.occurredAt }).from(records).where(and(
		eq(records.id, recordId), eq(records.spaceId, spaceId), eq(records.authorId, userId), eq(records.draft, false)
	))
	if (!story || row.archived || !row.enabled || day !== today() || display(row, day).eventDate !== day ||
		story.occurredAt.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }) !== day) {
		throw new BusinessError(400, 'invalid_date_record')
	}
	await tx.insert(links).values({ spaceId, dateId, day, recordId }).onConflictDoNothing()
}

export async function linkedRecords(scope: Scope, id: string) {
	const row = await load(scope, id)
	const { tx, spaceId } = scope
	const items = await tx.select({ id: records.id, day: links.day, title: recordViews.body })
		.from(links).innerJoin(records, eq(records.id, links.recordId))
		.innerJoin(recordViews, and(eq(recordViews.recordId, records.id), eq(recordViews.userId, records.authorId)))
		.where(and(eq(links.spaceId, spaceId), eq(links.dateId, row.id), eq(records.draft, false),
			sql`${links.day} = (${records.occurredAt} AT TIME ZONE 'Asia/Shanghai')::date`))
		.orderBy(desc(records.occurredAt))
	return { items }
}
