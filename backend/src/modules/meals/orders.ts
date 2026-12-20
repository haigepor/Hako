import { isDeepStrictEqual } from 'node:util'
import { and, desc, eq, inArray, lt, ne, or, sql } from 'drizzle-orm'
import { BusinessError } from '../../errors.ts'
import { mealCovers, meals, type Meal, type Submission } from '../../schema.ts'
import type { Kitchen } from '../kitchen/catalog.ts'
import { today } from '../dates/calendar.ts'
import { expectVersion, partner, save, tasteFor } from './menu.ts'
import { progress } from './shopping.ts'
import { queueMenu } from '../notifications/activity.ts'

export type Decision = 'accept' | 'decline' | 'withdraw' | 'propose' | 'agree' | 'keep' | 'complete'
export type OrderFilter = {
	group?: 'pending' | 'active' | 'ended'
	mealDate?: string
	slot?: Meal['slot']
	initiator?: 'me' | 'partner'
	chef?: 'me' | 'partner' | 'together'
	limit?: string
	offset?: string
}

function actions(meal: Meal, viewer: string): Decision[] {
	if (meal.status === 'accepted') {
		const mode = meal.submission?.mode
		const chef = mode === 'self' ? meal.initiatorId : meal.partnerId
		return mode === 'together' || viewer === chef ? ['complete'] : []
	}
	if (meal.status !== 'pending') return []
	if (meal.initiatorId === viewer) return meal.proposedTime ? ['agree','keep','withdraw'] : ['withdraw']
	if (meal.proposedTime) return []
	return meal.submission?.mode === 'together' ? ['accept','decline'] : ['accept','decline','propose']
}

export async function submit(k: Kitchen, meal: Meal, submission: Submission) {
	if (meal.shared) throw new BusinessError(409,'shared_menu')
	if (meal.status !== 'draft') {
		if (meal.initiatorId === k.userId && isDeepStrictEqual(submission, meal.submission)) return meal
		throw new BusinessError(409, 'menu_submitted')
	}
	expectVersion(meal, submission.version)
	if (!meal.items.length) throw new BusinessError(409, 'empty_menu')
	const covers = [...new Set(meal.items.flatMap(item => item.coverImageId ? [item.coverImageId] : []))]
	if (covers.length) await k.tx.insert(mealCovers).values(covers.map(imageId => ({
		spaceId: k.spaceId, mealId: meal.id, imageId
	})))
	const saved = await save(k, {
		...meal, submission, initiatorId: k.userId, partnerId: await partner(k), submittedAt: new Date(),
		status: submission.mode === 'self' ? 'accepted' : 'pending'
	})
	if (saved.status === 'pending') await queueMenu(k.tx, k.spaceId, saved.id, k.userId)
	return saved
}

export async function decide(k: Kitchen, meal: Meal, decision: Decision, time?: string) {
	if (!actions(meal, k.userId).includes(decision)) throw new BusinessError(403, 'action_not_allowed')
	switch (decision) {
		case 'withdraw': meal.status = 'withdrawn'; meal.proposedTime = null; break
		case 'accept': meal.status = 'accepted'; break
		case 'decline': meal.status = 'declined'; break
		case 'complete': meal.status = 'completed'; break
		case 'propose':
			if (!time || time === meal.serveTime) throw new BusinessError(400, 'invalid_time_proposal')
			meal.proposedTime = time
			break
		case 'agree':
			meal.serveTime = meal.proposedTime!
			meal.proposedTime = null
			break
		case 'keep': meal.proposedTime = null; break
	}
	if (decision === 'withdraw' || decision === 'decline') {
		await k.tx.delete(mealCovers).where(eq(mealCovers.mealId, meal.id))
	}
	return save(k, meal)
}

function summary(meal: Meal, viewer: string) {
	const { id, version, mealDate, slot, serveTime, diners, status, initiatorId, partnerId, proposedTime,
		submittedAt, submission, items, groceries } = meal
	const mode = submission?.mode ?? null
	const chef = mode === null ? null : mode === 'together' ? 'together' :
		(mode === 'self' ? initiatorId : partnerId) === viewer ? 'me' : 'partner'
	return {
		id, version, mealDate, slot, serveTime, diners, status, initiatorId, partnerId, mode, chef,
		proposedTime, submittedAt, actions: actions(meal, viewer), dishCount: items.length,
		portions: items.reduce((sum, item) => sum + item.portions, 0), progress: progress(groceries,items)
	}
}

// Project the response explicitly: never serialize the stored submission or
// add a private prep note to the order list or the shared grocery list.
export function present(meal: Meal, viewer: string) {
	const { submission, items, groceries } = meal
	const readyAt = Date.parse(meal.mealDate + 'T' + meal.serveTime + ':00+08:00')
	const minutes = items.length ? Math.max(...items.map(i => i.minutes)) + 20 : null
	const start = minutes ? readyAt - minutes * 60000 : null
	return {
		...summary(meal, viewer),
		shared:meal.shared,
		...meal.shared ? { message:meal.message } : {},
		...submission?.mode === 'self' && meal.initiatorId === viewer ? { privateNote: submission.privateNote ?? '' } : {},
		...submission && submission.mode !== 'self' ? { message: submission.message ?? '' } : {},
		...submission?.mode === 'together' ? { tasks: submission.tasks } : {},
		suggestedStart: start === null ? null : new Date(start).toISOString(),
		timeTight: start !== null && start < Date.now(),
		items: items.map(item => {
			const { tastes, ...dish } = item
			const person = item.selectedBy.length === 2 ? 'both' : item.selectedBy[0] === viewer ? 'me' : 'partner'
			if (!meal.shared) return { ...dish,person }
			const other = item.selectedBy.find(id => id !== viewer)
			return { ...dish,person,...tasteFor(item,viewer),...other ? { partnerTaste:tasteFor(item,other) } : {} }
		}),
		missingRecipes: items.filter(item => !item.ingredients.length).map(item => item.name),
		groceries: groceries.filter(row => !row.removed),
		removed: groceries.filter(row => row.removed)
	}
}

export async function history({ tx,spaceId }: Kitchen, query: Pick<OrderFilter,'offset'|'limit'>) {
	const where = and(eq(meals.spaceId,spaceId),or(
		and(eq(meals.shared,true),lt(meals.mealDate,today()),sql`jsonb_array_length(${meals.items}) > 0`),
		inArray(meals.status,['completed','pending','accepted'])
	))
	const [{ total }] = await tx.select({ total:sql<number>`count(*)::int` }).from(meals).where(where)
	const rows = await tx.select({ id:meals.id,mealDate:meals.mealDate,slot:meals.slot,status:meals.status,items:meals.items })
		.from(meals).where(where).orderBy(desc(meals.mealDate),meals.id)
		.limit(Number(query.limit ?? 20)).offset(Number(query.offset ?? 0))
	return {
		total,items:rows.map(({ items,...row }) => ({
			...row,dishes:items.map(({ dishId,name,coverImageId,portions }) => ({ dishId,name,coverImageId,portions }))
		}))
	}
}

export async function orders(k: Kitchen, query: OrderFilter) {
	const { userId, spaceId, tx } = k
	const mode = sql`${meals.submission}->>'mode'`
	const where = and(eq(meals.spaceId, spaceId), ne(meals.status, 'draft'),
		query.group === 'pending' ? eq(meals.status, 'pending') :
			query.group === 'active' ? eq(meals.status, 'accepted') :
				query.group === 'ended' ? inArray(meals.status, ['completed','withdrawn','declined']) : undefined,
		query.mealDate ? eq(meals.mealDate, query.mealDate) : undefined,
		query.slot ? eq(meals.slot, query.slot) : undefined,
		query.initiator ? eq(query.initiator === 'me' ? meals.initiatorId : meals.partnerId, userId) : undefined,
		query.chef === 'together' ? sql`${mode} = 'together'` :
			query.chef ? sql`${mode} <> 'together' AND
				(CASE WHEN ${mode} = 'self' THEN ${meals.initiatorId} ELSE ${meals.partnerId} END)
				${query.chef === 'me' ? sql`=` : sql`<>`} ${userId}` : undefined)
	const [count] = await tx.select({ total: sql<number>`count(*)::int` }).from(meals).where(where)
	const rows = await tx.select().from(meals).where(where).orderBy(desc(meals.submittedAt), meals.id)
		.limit(Number(query.limit ?? 20)).offset(Number(query.offset ?? 0))
	return {
		total: count.total, items: rows.map(row => ({
			...summary(row, userId), dishes: row.items.map(({ dishId, name, coverImageId }) => ({ dishId, name, coverImageId }))
		}))
	}
}
