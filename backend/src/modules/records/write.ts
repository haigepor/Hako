import { and, eq, inArray, sql } from 'drizzle-orm'
import { BusinessError } from '../../errors.ts'
import { dateRecords } from '../dates/schema.ts'
import { families, images, meals, recordMarks, recordPhotos, recordReplies, records, recordViews, type RecordedDish } from '../../schema.ts'
import { syncSharedCovers } from '../meals/menu.ts'
import { canLinkMeal, type Space, type Story } from './read.ts'

export type Content = { body?: string; imageIds?: string[] }
export type Fields = Content & {
	occurredAt?: string
	location?: string | null
	tags?: string[]
	orderId?: string | null
	orderSelection?: RecordedDish[]
	anniversaryDate?: string | null
	draft?: boolean
}

export function expectVersion(row: Story, version: number) {
	if (row.version !== version) throw new BusinessError(409, 'record_version_conflict')
}

function checkAuthor(k: Space, row: Story) {
	if (row.authorId !== k.userId) throw new BusinessError(403, 'record_author_only')
}

async function attributes(k: Space, input: Fields, previous?: Story) {
	const occurredAt = input.occurredAt ? new Date(input.occurredAt) : previous?.occurredAt ?? new Date()
	if (!Number.isFinite(occurredAt.getTime()) || occurredAt.getTime() > Date.now()) {
		throw new BusinessError(400, 'invalid_record_time')
	}
	const tags = input.tags?.map(tag => tag.trim()) ?? previous?.tags ?? []
	if (new Set(tags).size !== tags.length) throw new BusinessError(400, 'duplicate_tag')
	const location = input.location === undefined ? previous?.location ?? null : input.location?.trim() || null
	const orderId = input.orderId === undefined ? previous?.orderId ?? null : input.orderId
	// Keep the original selection when publishing a draft or editing its text.
	let menuSnapshot = previous?.menuSnapshot ?? null
	if (!orderId) menuSnapshot = null
	else if (orderId !== previous?.orderId) {
		const [order] = await k.tx.select({ eligible: canLinkMeal, shared: meals.shared, items: meals.items }).from(meals)
			.where(and(eq(meals.spaceId, k.spaceId), eq(meals.id, orderId)))
		if (!order) throw new BusinessError(404, 'order_not_found')
		if (!order.eligible) throw new BusinessError(409, 'order_not_completed')
		// A shopping check or a message also increments the menu version, but doesn't change the dishes.
		const expected = input.orderSelection
		if (order.shared && expected && (expected.length !== order.items.length || order.items.some((item, index) => {
			const shown = expected[index]
			return item.dishId !== shown.dishId || item.name !== shown.name ||
				item.portions !== shown.portions || item.coverImageId !== shown.coverImageId
		}))) throw new BusinessError(409, 'menu_selection_changed')
		menuSnapshot = order.shared ? order.items.map(({ dishId, name, portions, coverImageId }) =>
			({ dishId, name, portions, coverImageId })) : null
	}
	const draft = input.draft ?? previous?.draft ?? false
	if (previous && !previous.draft && draft) throw new BusinessError(409, 'already_published')
	const date = occurredAt.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
	const anniversaryDate = input.anniversaryDate === undefined
		? previous?.anniversaryDate === date ? date : null
		: input.anniversaryDate
	if (anniversaryDate) {
		const [family] = await k.tx.select({ start: families.anniversary }).from(families).where(eq(families.id, k.spaceId))
		if (draft || date !== anniversaryDate || !family.start || date < family.start || family.start.slice(5) !== date.slice(5)) {
			throw new BusinessError(400, 'invalid_anniversary_record')
		}
		const [other] = await k.tx.select({ id: records.id }).from(records).where(and(
			eq(records.spaceId, k.spaceId), eq(records.anniversaryDate, date)
		))
		if (other && other.id !== previous?.id) throw new BusinessError(409, 'anniversary_already_linked')
	}
	return { occurredAt, tags, location, orderId, menuSnapshot, draft, anniversaryDate }
}

async function saveView({ tx, spaceId, userId }: Space, row: Story, input: Content) {
	const own = and(eq(recordViews.recordId, row.id), eq(recordViews.userId, userId))
	const [view] = await tx.select().from(recordViews).where(own)
	const body = input.body?.trim() ?? view?.body ?? ''
	const links = and(eq(recordPhotos.recordId, row.id), eq(recordPhotos.userId, userId))
	const before = await tx.select({ id: recordPhotos.imageId, position: recordPhotos.position })
		.from(recordPhotos).where(links).orderBy(recordPhotos.position)
	// Withdrawn files leave gaps in a private draft. Restore contiguous album positions
	// even when the author publishes without submitting a new media list.
	let ids = input.imageIds
	if (!ids && before.some((photo, i) => photo.position !== i)) ids = before.map(photo => photo.id)
	if (!row.draft && !body && !(ids ?? before).length) throw new BusinessError(400, 'record_content_required')

	// Use the same resource locks as explicit deletion and the orphan sweeper.
	if (ids?.length) {
		const rows = await tx.select().from(images).where(and(
			eq(images.spaceId, spaceId), eq(images.purpose, 'record'),
			eq(images.visibility, 'private'), inArray(images.id, ids)
		)).orderBy(images.id).for('update')
		// A published reference grants reuse. Never credit the same file to both views in one story.
		const refs = await tx.select({ imageId: recordPhotos.imageId, recordId: records.id, userId: recordPhotos.userId })
			.from(recordPhotos).innerJoin(records, eq(recordPhotos.recordId, records.id))
			.where(and(eq(records.spaceId, spaceId), eq(records.draft, false), inArray(recordPhotos.imageId, ids)))
		const shared = new Set(refs.map(r => r.imageId))
		if (refs.some(r => r.recordId === row.id && r.userId !== userId) ||
			rows.some(r => r.userId !== userId && !shared.has(r.id))) throw new BusinessError(404, 'image_not_found')
		if (rows.length !== ids.length || rows.some(r => ['deleted','deleting','purging'].includes(r.state))) {
			throw new BusinessError(404, 'image_not_found')
		}
		if (rows.some(r => r.state !== 'ready')) throw new BusinessError(409, 'image_not_ready')
	}
	await tx.insert(recordViews).values({ recordId: row.id, userId, body }).onConflictDoUpdate({
		target: [recordViews.recordId, recordViews.userId], set: { body, updatedAt: new Date() }
	})
	if (!ids) return
	const detached = before.filter(photo => !ids.includes(photo.id)).map(photo => photo.id)
	await tx.delete(recordPhotos).where(links)
	if (ids.length) await tx.insert(recordPhotos).values(ids.map((imageId, position) => ({
		spaceId, recordId: row.id, userId, imageId, position
	})))
	if (detached.length) await touchImages(tx, detached)
}

async function touchImages(tx: Space['tx'], ids: string[]) {
	await tx.update(images).set({ updatedAt: new Date() }).where(inArray(images.id, ids))
	// A partner's unpublished draft must not resurrect a withdrawn photo.
	const expired = await tx.delete(recordPhotos).where(and(inArray(recordPhotos.imageId, ids), sql`
		exists (select 1 from records r where r.id=record_photos.record_id and r.draft)
		and exists (select 1 from images i where i.id=record_photos.image_id and i.user_id<>record_photos.user_id)
		and not exists (select 1 from record_photos p join records r on r.id=p.record_id
			where p.image_id=record_photos.image_id and not r.draft)`)).returning({ id: recordPhotos.recordId })
	if (expired.length) await tx.update(records).set({ version: sql`${records.version}+1`, updatedAt: new Date() })
		.where(inArray(records.id, expired.map(r => r.id)))
}

export async function createRecord(k: Space, input: Fields & { clientId: string }) {
	const { tx, spaceId, userId } = k
	const [prior] = await tx.select().from(records).where(and(
		eq(records.spaceId, spaceId), eq(records.authorId, userId), eq(records.clientId, input.clientId)
	))
	if (prior) return { row: prior, created: false }
	const fields = await attributes(k, input)
	const [row] = await tx.insert(records).values({ spaceId, authorId: userId, clientId: input.clientId, ...fields }).returning()
	await saveView(k, row, input)
	k.changed = !row.draft
	return { row, created: true }
}

async function update(k: Space, row: Story, changes: Partial<typeof records.$inferInsert> = {}) {
	if (changes.occurredAt) {
		const day = changes.occurredAt.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
		await k.tx.delete(dateRecords).where(and(eq(dateRecords.recordId, row.id), sql`${dateRecords.day} <> ${day}::date`))
	}
	const [next] = await k.tx.update(records).set({ ...changes, version: row.version + 1, updatedAt: new Date() })
		.where(and(eq(records.spaceId, k.spaceId), eq(records.id, row.id))).returning()
	k.changed = !next.draft
	return next
}

async function releaseSnapshot(k: Space, row: Story) {
	if (!row.orderId || !row.menuSnapshot) return
	const [menu] = await k.tx.select({ id: meals.id, items: meals.items }).from(meals)
		.where(and(eq(meals.spaceId, k.spaceId), eq(meals.id, row.orderId)))
	if (menu) await syncSharedCovers(k, menu)
}

export async function editRecord(k: Space, row: Story, fields: Fields) {
	checkAuthor(k, row)
	const next = await update(k, row, await attributes(k, fields, row))
	if (row.orderId !== next.orderId) await releaseSnapshot(k, row)
	await saveView(k, next, fields)
	return next
}

async function release(k: Space, recordId: string, userId?: string) {
	const photos = await k.tx.delete(recordPhotos).where(
		and(eq(recordPhotos.recordId, recordId), userId ? eq(recordPhotos.userId, userId) : undefined)
	).returning({ id: recordPhotos.imageId })
	if (photos.length) await touchImages(k.tx, photos.map(p => p.id))
}

export async function editPerspective(k: Space, row: Story, content: Content | null) {
	if (row.authorId === k.userId) throw new BusinessError(403, 'partner_only')
	if (content) {
		await saveView(k, row, content)
	} else {
		await release(k, row.id, k.userId)
		const removed = await k.tx.delete(recordViews).where(and(
			eq(recordViews.recordId, row.id), eq(recordViews.userId, k.userId)
		)).returning({ id: recordViews.recordId })
		if (!removed.length) throw new BusinessError(404, 'perspective_not_found')
	}
	return update(k, row)
}

export async function removeRecord(k: Space, row: Story) {
	checkAuthor(k, row)
	k.changed = !row.draft
	await release(k, row.id)
	await k.tx.delete(records).where(and(eq(records.spaceId, k.spaceId), eq(records.id, row.id)))
	await releaseSnapshot(k, row)
	return { deleted: true }
}

export async function mark(k: Space, row: Story, change: { liked?: boolean; favorite?: boolean }) {
	const [saved] = await k.tx.insert(recordMarks).values({ recordId: row.id, userId: k.userId, ...change })
		.onConflictDoUpdate({ target: [recordMarks.recordId, recordMarks.userId], set: change }).returning()
	k.changed = change.liked !== undefined
	return { liked: saved.liked, favorite: saved.favorite }
}

export async function reply(k: Space, row: Story, input: { clientId: string; body: string }) {
	const [prior] = await k.tx.select().from(recordReplies).where(and(eq(recordReplies.recordId, row.id),
		eq(recordReplies.userId, k.userId), eq(recordReplies.clientId, input.clientId)))
	if (prior) return { id: prior.id, version: row.version }
	const [created] = await k.tx.insert(recordReplies).values({
		recordId: row.id, userId: k.userId, clientId: input.clientId, body: input.body.trim()
	}).returning()
	k.changed = true
	return { id: created.id, version: row.version }
}
