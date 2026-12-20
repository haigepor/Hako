import { and, desc, eq, exists, inArray, ne, or, sql } from 'drizzle-orm'
import { BusinessError } from '../../errors.ts'
import { families, images, meals, recordMarks, recordPhotos, recordReplies, records, recordViews, users, type RecordedDish } from '../../schema.ts'
import type { Transaction } from '../families/couples.ts'
import { metadata } from '../images/keys.ts'

export type Space = { tx: Transaction; spaceId: string; userId: string; changed?: boolean }
export type Story = typeof records.$inferSelect
export type Page = { offset?: string; limit?: string }
export type OrderPage = Page & { slot?: typeof meals.$inferSelect.slot; orderId?: string }
export type Filters = Page & {
	month?: string; date?: string; q?: string; tag?: string; orderId?: string
	from?: string; to?: string; dishId?: string; withOrder?: 'true'
	person?: 'me' | 'partner'; favorite?: 'true'; withPhotos?: 'true'; media?: 'image' | 'video' | 'text'
}

const day = sql`(${records.occurredAt} AT TIME ZONE 'Asia/Shanghai')::date`
export const canLinkMeal = sql<boolean>`(${meals.mealDate} <= (now() AT TIME ZONE 'Asia/Shanghai')::date
	and jsonb_array_length(${meals.items}) > 0
	and (${meals.status} = 'completed' or (${meals.shared} and ${meals.status} = 'draft')))`
const person = { userId: users.id, nickname: users.name, avatarUrl: users.image }
const orderSummary = {
	id: meals.id, mealDate: meals.mealDate, slot: meals.slot, serveTime: meals.serveTime, items: meals.items,
	coverIds: sql<string[]>`array(select mc.image_id from meal_covers mc where mc.meal_id=${meals.id})`
}
const count = { total: sql<number>`count(*)::int` }

export async function load(k: Space, id: string, allowDraft = false) {
	const [row] = await k.tx.select().from(records).where(and(
		eq(records.id, id), eq(records.spaceId, k.spaceId),
		or(eq(records.draft, false), allowDraft ? eq(records.authorId, k.userId) : undefined)
	))
	if (!row) throw new BusinessError(404, 'record_not_found')
	return row
}

function mealsForDish(spaceId: string, dishId: string) {
	const needle = JSON.stringify([{ dishId }])
	// A plan alone is not a meal. Count each menu once, even with two published stories.
	return and(eq(meals.spaceId, spaceId), or(
		and(eq(meals.status, 'completed'), sql`${meals.items} @> ${needle}::jsonb`),
		sql`exists (select 1 from records r where r.order_id=${meals.id} and not r.draft
			and r.menu_snapshot @> ${needle}::jsonb)`
	))
}

function where(k: Space, filter: Filters, album = false) {
	const { tx, spaceId, userId } = k
	if (filter.from && filter.to && filter.from > filter.to) throw new BusinessError(400, 'invalid_date_range')
	const owner = album ? images.userId : records.authorId
	const term = filter.q?.trim()
	const favorite = tx.select({ id: recordMarks.recordId }).from(recordMarks).where(and(
		eq(recordMarks.recordId, records.id), eq(recordMarks.userId, userId), eq(recordMarks.favorite, true)
	))
	const media = filter.media ?? (filter.withPhotos ? 'image' : undefined)
	const kind = media === 'video' ? sql`${images.mime} like 'video/%'` : sql`${images.mime} like 'image/%'`
	const hasMedia = tx.select({ id: recordPhotos.imageId }).from(recordPhotos)
		.innerJoin(images, eq(images.id, recordPhotos.imageId)).where(and(eq(recordPhotos.recordId, records.id),
			media === 'text' ? undefined : kind))
	const start = filter.month ? filter.month + '-01' : null
	return and(eq(records.spaceId, spaceId), eq(records.draft, false),
		filter.dishId ? sql`exists (select 1 from meals m where m.id=${records.orderId}
			and coalesce(${records.menuSnapshot}, m.items) @> ${JSON.stringify([{ dishId: filter.dishId }])}::jsonb)` : undefined,
		filter.withOrder ? sql`${records.orderId} is not null` : undefined,
		filter.from ? sql`${records.occurredAt} >= (${filter.from}::date::timestamp AT TIME ZONE 'Asia/Shanghai')` : undefined,
		filter.to ? sql`${records.occurredAt} < ((${filter.to}::date + 1)::timestamp AT TIME ZONE 'Asia/Shanghai')` : undefined,
		filter.orderId ? eq(records.orderId, filter.orderId) : undefined,
		filter.person ? filter.person === 'me' ? eq(owner, userId) : ne(owner, userId) : undefined,
		filter.favorite ? exists(favorite) : undefined,
		media === 'text' ? sql`not exists ${hasMedia}` : media ? (album ? kind : exists(hasMedia)) : undefined,
		filter.date ? sql`${day} = ${filter.date}::date` : undefined,
		start ? sql`${records.occurredAt} >= (${start}::date::timestamp AT TIME ZONE 'Asia/Shanghai')
			and ${records.occurredAt} < ((${start}::date + interval '1 month') AT TIME ZONE 'Asia/Shanghai')` : undefined,
		filter.tag ? sql`${records.tags} ? ${filter.tag.trim()}` : undefined,
		term ? sql`(strpos(lower(${records.location}), lower(${term})) > 0
			or exists (select from record_views v where v.record_id=${records.id} and strpos(lower(v.body), lower(${term})) > 0)
			or exists (select from jsonb_array_elements_text(${records.tags}) t where strpos(lower(t),lower(${term})) > 0)
			or exists (select from meals m, jsonb_array_elements(coalesce(${records.menuSnapshot}, m.items)) item where m.id=${records.orderId}
				and strpos(lower(item->>'name'),lower(${term})) > 0))` : undefined)
}

type OrderCard = Pick<typeof meals.$inferSelect, 'id' | 'mealDate' | 'slot' | 'serveTime'> & {
	items: RecordedDish[]
	coverIds: string[]
}

function orderCard(order: OrderCard) {
	const { items, coverIds, ...fields } = order
	const dishes = items.map(({ dishId, name, portions, coverImageId }) => {
		const id = coverImageId && coverIds.includes(coverImageId) ? coverImageId : null
		return { dishId, name, portions, coverImageId: id, thumbnailUrl: id ? '/api/images/' + id + '/content/thumbnail' : null }
	})
	return { ...fields, dishes }
}

// Batch by the page of parent IDs: a second perspective or several photos
// must never increase the number of stories on a day.
async function hydrate(k: Space, rows: Story[]) {
	if (!rows.length) return []
	const ids = rows.map(row => row.id)
	const views = await k.tx.select({ view: recordViews, author: person }).from(recordViews)
		.innerJoin(users, eq(users.id, recordViews.userId)).where(inArray(recordViews.recordId, ids))
	const photos = await k.tx.select({ link: recordPhotos, photo: images }).from(recordPhotos)
		.innerJoin(images, eq(images.id, recordPhotos.imageId)).where(inArray(recordPhotos.recordId, ids)).orderBy(recordPhotos.position)
	const menuIds = rows.flatMap(row => row.orderId ? [row.orderId] : [])
	const orders = menuIds.length ? await k.tx.select(orderSummary).from(meals)
		.where(and(inArray(meals.id, menuIds), eq(meals.spaceId, k.spaceId))) : []
	const marks = await k.tx.select().from(recordMarks).where(inArray(recordMarks.recordId, ids))
	const replies = await k.tx.select({ recordId: recordReplies.recordId, ...count }).from(recordReplies)
		.where(inArray(recordReplies.recordId, ids)).groupBy(recordReplies.recordId)
	return rows.map(row => {
		const linked = orders.find(o => o.id === row.orderId)
		const own = marks.find(m => m.recordId === row.id && m.userId === k.userId)
		const parts = views.filter(part => part.view.recordId === row.id)
			.sort((a, b) => Number(b.view.userId === row.authorId) - Number(a.view.userId === row.authorId))
		return {
			id: row.id, version: row.version, draft: row.draft, occurredAt: row.occurredAt,
			anniversaryDate: row.anniversaryDate, location: row.location, tags: row.tags, createdAt: row.createdAt, updatedAt: row.updatedAt,
			order: linked ? orderCard({ ...linked, items: row.menuSnapshot ?? linked.items }) : null, mine: row.authorId === k.userId,
			liked: own?.liked ?? false, favorite: own?.favorite ?? false,
			likeCount: marks.filter(m => m.recordId === row.id && m.liked).length,
			replyCount: replies.find(r => r.recordId === row.id)?.total ?? 0,
			views: parts.map(({ author, view }) => ({
				author, body: view.body, mine: view.userId === k.userId, createdAt: view.createdAt, updatedAt: view.updatedAt,
				photos: photos.filter(p => p.link.recordId === row.id && p.link.userId === view.userId).map(p => metadata(p.photo))
			}))
		}
	})
}

export async function replies(k: Space, id: string, page: Page) {
	return k.tx.select({ id: recordReplies.id, author: person, body: recordReplies.body, createdAt: recordReplies.createdAt })
		.from(recordReplies).innerJoin(users, eq(users.id, recordReplies.userId)).where(eq(recordReplies.recordId, id))
		.orderBy(recordReplies.createdAt, recordReplies.id).limit(Number(page.limit ?? 20)).offset(Number(page.offset ?? 0))
}

export async function detail(k: Space, row: Story) {
	const [story] = await hydrate(k, [row])
	return { ...story, replies: await replies(k, row.id, {}) }
}

export async function timeline(k: Space, filter: Filters, section: 'timeline' | 'drafts' | 'memories') {
	let condition = where(k, filter)
	const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
	const target = filter.date ?? today
	let anniversary = null
	if (section === 'drafts') {
		condition = and(eq(records.spaceId, k.spaceId), eq(records.authorId, k.userId), eq(records.draft, true))
	} else if (section === 'memories') {
		if (target > today) throw new BusinessError(400, 'future_date')
		condition = and(eq(records.spaceId, k.spaceId), eq(records.draft, false),
			sql`to_char(${day}, 'MM-DD') = ${target.slice(5)} and ${day} < ${target}::date`)
		const [family] = await k.tx.select({ start: families.anniversary }).from(families).where(eq(families.id, k.spaceId))
		if (family.start && family.start <= target && family.start.slice(5) === target.slice(5)) {
			const [featured] = await k.tx.select({ id: records.id }).from(records).where(and(
				eq(records.spaceId, k.spaceId), eq(records.draft, false), eq(records.anniversaryDate, target)
			))
			anniversary = { start: family.start, years: Number(target.slice(0, 4)) - Number(family.start.slice(0, 4)),
				recordId: featured?.id ?? null }
		}
	}
	const [stats] = await k.tx.select(count).from(records).where(condition)
	const rows = await k.tx.select().from(records).where(condition)
		.orderBy(desc(section === 'drafts' ? records.updatedAt : records.occurredAt), records.id)
		.limit(Number(filter.limit ?? 20)).offset(Number(filter.offset ?? 0))
	const [history] = filter.dishId
		? await k.tx.select(count).from(meals).where(mealsForDish(k.spaceId, filter.dishId))
		: []
	return { ...stats, items: await hydrate(k, rows), ...history ? { mealCount: history.total } : {}, ...section === 'memories' ? { date: target, anniversary } : {} }
}

export async function calendar(k: Space, month: string) {
	const days = await k.tx.select({ date: sql<string>`${day}::text`, ...count }).from(records)
		.where(where(k, { month })).groupBy(day).orderBy(day)
	return { month, days }
}

export async function album(k: Space, query: Filters) {
	const condition = where(k, query, true)
	const [stats] = await k.tx.select(count).from(recordPhotos).innerJoin(records, eq(records.id, recordPhotos.recordId))
		.innerJoin(images, eq(images.id, recordPhotos.imageId)).where(condition)
	const rows = await k.tx.select({
		recordId: records.id, occurredAt: records.occurredAt, author: person, position: recordPhotos.position,
		main: sql<boolean>`${records.authorId} = ${recordPhotos.userId}`, photo: images, addedAt: recordViews.createdAt,
		favorite: recordMarks.favorite
	}).from(recordPhotos).innerJoin(records, eq(records.id, recordPhotos.recordId))
		.innerJoin(recordViews, and(eq(recordViews.recordId, records.id), eq(recordViews.userId, recordPhotos.userId)))
		.innerJoin(images, eq(images.id, recordPhotos.imageId)).innerJoin(users, eq(users.id, recordPhotos.userId))
		.leftJoin(recordMarks, and(eq(recordMarks.recordId, records.id), eq(recordMarks.userId, k.userId)))
		.where(condition).orderBy(desc(records.occurredAt), records.id, sql`(${records.authorId} = ${recordPhotos.userId}) desc`, recordPhotos.position)
		.limit(Number(query.limit ?? 20)).offset(Number(query.offset ?? 0))
	return { ...stats, items: rows.map(({ photo, favorite, ...item }) => ({ ...item, favorite: favorite ?? false, photo: metadata(photo) })) }
}

export async function linkableMenus(k: Space, page: OrderPage) {
	const rows = await k.tx.select(orderSummary).from(meals).where(and(eq(meals.spaceId, k.spaceId), canLinkMeal,
		page.orderId ? eq(meals.id, page.orderId) : undefined,
		page.slot ? eq(meals.slot, page.slot) : undefined))
		.orderBy(desc(meals.mealDate), desc(meals.serveTime), meals.id)
		.limit(Number(page.limit ?? 20)).offset(Number(page.offset ?? 0))
	return rows.map(orderCard)
}
