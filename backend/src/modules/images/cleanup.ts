import { and, eq, sql } from 'drizzle-orm'
import { orm } from '../../db.ts'
import { config } from '../../config.ts'
import { logger } from '../../logger.ts'
import { dishImages, images, mealCovers, recordPhotos, users } from '../../schema.ts'
import { imageUrl, type Image } from './keys.ts'
import { ImageError } from './process.ts'
import { owned, readable } from './service.ts'
import { ledgerPhotos } from '../ledger/schema.ts'
import { coupleDates } from '../dates/schema.ts'
import { purge, removeObjects } from './storage.ts'

async function erase(image: Image) {
	const where = eq(images.id, image.id)
	if (image.state !== 'purging') {
		await removeObjects(image)
		if (image.visibility === 'public' && image.mainBytes !== null) {
			await orm.update(images).set({ state: 'purging', updatedAt: new Date() }).where(where)
		}
	}
	let refreshTaskId
	if (image.visibility === 'public' && image.mainBytes !== null) {
		try {
			refreshTaskId = await purge(image)
		} catch (err) {
			logger.error({ err, imageId: image.id }, 'CDN refresh pending')
			await orm.update(images).set({ updatedAt: new Date() }).where(where)
			return { state: 'purging', cache: 'pending' }
		}
	}
	await orm.update(images).set({ state: 'deleted', updatedAt: new Date() }).where(where)
	return { state: 'deleted', cache: refreshTaskId ? 'submitted' : 'not_applicable', refreshTaskId }
}

export async function removeImage(userId: string, id: string, orphan = false) {
	const image = await orm.transaction(async tx => {
		const [row] = await tx.select().from(images).where(orphan ? owned(userId, id) : readable(userId, id)).for('update')
		if (!row || row.state === 'deleted') throw new ImageError(404, 'image_not_found')
		if (row.state !== 'ready' && row.state !== 'pending') throw new ImageError(409, 'image_busy')
		if (orphan && row.state === 'ready' && row.updatedAt.getTime() > Date.now() - 86400000) return
		if (row.spaceId) {
			const links = row.purpose === 'record' ? recordPhotos : row.purpose === 'receipt' ? ledgerPhotos : dishImages
			const [link] = row.purpose === 'date'
				? await tx.select({ id: coupleDates.id }).from(coupleDates).where(eq(coupleDates.coverImageId, id)).limit(1)
				: await tx.select({ id: links.imageId }).from(links).where(eq(links.imageId, id)).limit(1)
			const [cover] = row.purpose === 'cover' ? await tx.select({ id: mealCovers.imageId }).from(mealCovers)
				.where(eq(mealCovers.imageId, id)).limit(1) : []
			if (link || cover) {
				if (orphan) return
				throw new ImageError(409, 'image_in_use')
			}
		} else if (orphan && row.state === 'ready' && row.purpose !== 'avatar') return
		if (row.purpose === 'avatar') {
			const [owner] = await tx.select({ avatar: users.image }).from(users).where(eq(users.id, userId))
			if (owner?.avatar === imageUrl(row, 'main')) {
				if (orphan) return
				throw new ImageError(409, 'avatar_in_use')
			}
		}
		await tx.update(images).set({ state: 'deleting', updatedAt: new Date() }).where(owned(userId, id))
		return row
	})
	if (!image) return
	try {
		return await erase(image)
	} catch (err) {
		logger.error({ err, imageId: id }, 'OSS deletion pending')
		return { state: 'deleting', cache: 'pending' }
	}
}

// PostgreSQL retains unfinished work across process restarts. Never scan entire buckets.
export async function sweep() {
	const avatarPrefix = new URL('/hako/avatars/', config.CDN_ORIGIN).href
	const batch = await orm.select().from(images).where(sql`
		(state='pending' AND expires_at < now() - interval '10 minutes')
		OR (state IN ('processing','deleting','purging') AND updated_at < now() - interval '10 minutes')
		OR (state='deleted' AND updated_at < now() - interval '1 day')
		OR (state='ready' AND space_id IS NOT NULL AND updated_at < now() - interval '1 day'
			AND NOT EXISTS (SELECT 1 FROM dish_images d WHERE d.image_id=images.id)
			AND NOT EXISTS (SELECT 1 FROM meal_covers c WHERE c.image_id=images.id)
			AND NOT EXISTS (SELECT 1 FROM ledger_photos p WHERE p.image_id=images.id)
			AND NOT EXISTS (SELECT 1 FROM couple_dates a WHERE a.cover_image_id=images.id)
			AND NOT EXISTS (SELECT 1 FROM record_photos r WHERE r.image_id=images.id))
		OR (state='ready' AND purpose='avatar' AND updated_at < now() - interval '1 day'
			AND NOT EXISTS (SELECT 1 FROM "user" u WHERE u.id=images.user_id AND u.image = ${avatarPrefix} || images.id::text || '.webp'))
	`).orderBy(images.updatedAt).limit(25)
	for (const row of batch) {
		try {
			if (row.state === 'pending' || row.state === 'ready') {
				await removeImage(row.userId, row.id, true)
				continue
			}
			const match = and(eq(images.id, row.id), eq(images.state, row.state))
			if (row.state === 'deleted') {
				// A still-valid POST policy could recreate a deleted original before expiry.
				if (row.updatedAt < row.expiresAt) await removeObjects(row)
				await orm.delete(images).where(match)
				continue
			}
			const [claim] = await orm.update(images).set({
				state: row.state === 'processing' ? 'deleting' : row.state, updatedAt: new Date()
			}).where(and(match, sql`updated_at < now() - interval '10 minutes'`)).returning()
			if (claim) await erase(claim)
		} catch (err) {
			logger.error({ err, imageId: row.id }, 'Image cleanup failed')
		}
	}
}
