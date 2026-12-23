import { and, eq, exists, isNull, or, sql } from 'drizzle-orm'
import { orm } from '../../db.ts'
import { logger } from '../../logger.ts'
import { dishImages, families, familyMembers, images, mealCovers, recordMirrors, recordPhotos, records, users } from '../../schema.ts'
import { targetForUpload, tieredEnabled } from './r2.ts'
import { lockSpace } from '../families/couples.ts'
import { ledgerBills, ledgerPhotos } from '../ledger/schema.ts'
import { coupleDates } from '../dates/schema.ts'
import { processVideo } from './video.ts'
import { isVideo, metadata, type Image } from './keys.ts'
import { ImageError, processImage } from './process.ts'
import { downloadOriginal, readOriginal, uploadForm, writeVariant } from './storage.ts'

export type Upload = Pick<Image, 'purpose' | 'mime' | 'bytes'> & { visibility?: Image['visibility']; spaceId?: string }

export function owned(userId: string, id: string) {
	return and(eq(images.id, id), eq(images.userId, userId))
}

// Drafts and unattached files are visible only to their uploader.
export function readable(userId: string, id: string, allowShared = false) {
	const member = orm.select({ id: families.id }).from(families)
		.innerJoin(familyMembers, eq(familyMembers.familyId, families.id))
		.where(and(eq(families.id, images.spaceId), eq(families.isCouple, true), isNull(families.archivedAt),
			eq(familyMembers.userId, userId), isNull(familyMembers.endedAt)))
	const attached = orm.select({ id: dishImages.imageId }).from(dishImages).where(eq(dishImages.imageId, images.id))
	const historical = orm.select({ id: mealCovers.imageId }).from(mealCovers).where(eq(mealCovers.imageId, images.id))
	const receipt = orm.select({ id: ledgerPhotos.imageId }).from(ledgerPhotos)
		.innerJoin(ledgerBills, eq(ledgerBills.id, ledgerPhotos.billId))
		.where(and(eq(ledgerPhotos.imageId, images.id), eq(ledgerBills.status, 'posted')))
	const cover = orm.select({ id: coupleDates.id }).from(coupleDates).where(eq(coupleDates.coverImageId, images.id))
	const published = orm.select({ id: recordPhotos.imageId }).from(recordPhotos)
		.innerJoin(records, eq(records.id, recordPhotos.recordId))
		.where(and(eq(recordPhotos.imageId, images.id), eq(records.draft, false)))
	return and(eq(images.id, id), or(isNull(images.spaceId), exists(member)),
		or(eq(images.userId, userId), allowShared ? and(eq(images.state, 'ready'),
			or(exists(attached), exists(historical), exists(published), exists(receipt), exists(cover))) : undefined))
}

export async function findImage(userId: string, id: string, allowShared = false) {
	const [image] = await orm.select().from(images).where(readable(userId, id, allowShared))
	if (!image || image.state === 'deleted') throw new ImageError(404, 'image_not_found')
	return image
}

export async function authorize(userId: string, input: Upload) {
	if (isVideo(input) && input.purpose !== 'record') throw new ImageError(400, 'video_requires_record')
	if (!isVideo(input) && input.bytes > 16 * 1024 * 1024) throw new ImageError(400, 'image_too_large')
	const visibility = input.visibility ?? (input.purpose === 'avatar' ? 'public' : 'private')
	if (input.purpose === 'avatar' && visibility !== 'public') throw new ImageError(400, 'avatar_requires_public')
	if ((input.purpose === 'receipt' || input.purpose === 'date') && (!input.spaceId || visibility !== 'private')) {
		throw new ImageError(400, 'private_space_required')
	}
	if (input.purpose === 'record' && (!input.spaceId || visibility !== 'private')) {
		throw new ImageError(400, 'record_requires_private_space')
	}
	if (input.spaceId && (visibility !== 'private' || input.purpose === 'avatar')) {
		throw new ImageError(400, 'kitchen_requires_private')
	}
	const image = await orm.transaction(async tx => {
		if (input.spaceId) await lockSpace(tx, userId, input.spaceId, 'share')
		await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update')
		const [usage] = await tx.select({
			video: sql<number>`coalesce(sum(${images.bytes}) filter (where ${images.mime} like 'video/%' and ${images.state} <> 'deleted' and (${images.spaceId} is null or ${families.archivedAt} is null)), 0)`.mapWith(Number),
			hour: sql<number>`count(*) filter (where ${images.createdAt} > now() - interval '1 hour')`.mapWith(Number),
			photos: sql<number>`coalesce(sum(${images.bytes}) filter (where ${images.mime} like 'image/%' and ${images.state} <> 'deleted' and (${images.spaceId} is null or ${families.archivedAt} is null)), 0)`.mapWith(Number)
		}).from(images).leftJoin(families, eq(families.id, images.spaceId)).where(eq(images.userId, userId))
		if (isVideo(input) && usage.video + input.bytes > 512 * 1024 * 1024) throw new ImageError(429, 'video_quota_exceeded')
		if (usage.hour >= 30 || (!isVideo(input) && usage.photos + input.bytes > 200 * 1024 * 1024)) {
			throw new ImageError(429, 'image_quota_exceeded')
		}
		const [row] = await tx.insert(images).values({
			userId, spaceId: input.spaceId, visibility, purpose: input.purpose, bytes: input.bytes, mime: input.mime,
			expiresAt: new Date(Date.now() + (isVideo(input) ? 600000 : 180000))
		}).returning()
		const destination = targetForUpload(row)
		if (destination) await tx.insert(recordMirrors).values({ imageId: row.id, destination, tiered: tieredEnabled })
		return row
	})
	try {
		return await uploadForm(image)
	} catch (err) {
		await orm.delete(images).where(eq(images.id, image.id))
		logger.error({ err }, 'Upload authorization failed')
		throw new ImageError(503, 'upload_unavailable')
	}
}

async function encodeMain(image: Image) {
	if (isVideo(image)) {
		return processVideo(image.bytes, path => downloadOriginal(image, path), path => writeVariant(image, 'main', path))
	}
	const { main, thumb, width, height } = await processImage(image, await readOriginal(image))
	await writeVariant(image, 'main', main)
	return { mainBytes: main.length, thumb, width, height, durationMs: null }
}

async function convert(image: Image) {
	const { id, userId } = image
	try {
		const output = await encodeMain(image)
		await writeVariant(image, 'thumbnail', output.thumb)
		const [ready] = await orm.update(images).set({
			state: 'ready', durationMs: output.durationMs,
			width: output.width, height: output.height,
			mainBytes: output.mainBytes, thumbBytes: output.thumb.length, updatedAt: new Date()
		}).where(and(owned(userId, id), eq(images.state, 'processing'))).returning()
		return metadata(ready)
	} catch (err) {
		await orm.update(images).set({
			state: err instanceof ImageError ? 'deleting' : 'pending', updatedAt: new Date()
		}).where(and(owned(userId, id), eq(images.state, 'processing')))
		if (err instanceof ImageError) throw err
		if (err instanceof Error && 'code' in err && err.code === 'NoSuchKey') throw new ImageError(409, 'original_missing')
		logger.error({ err, imageId: id }, 'Image processing failed')
		throw new ImageError(502, 'storage_error')
	}
}

// One resource at a time on the small ECS. Video clients poll instead of holding
// an HTTP connection throughout transcoding. A repeated confirmation is safe.
let processing = false
let videoJob: Promise<void> | undefined

export async function drainVideo() {
	await videoJob
}

export async function complete(userId: string, id: string) {
	const current = await findImage(userId, id)
	if (current.state === 'ready' || (isVideo(current) && current.state === 'processing')) return metadata(current)
	if (current.state !== 'pending' || processing) throw new ImageError(409, 'image_busy')
	if (current.expiresAt.getTime() + 600000 < Date.now()) throw new ImageError(410, 'upload_expired')
	processing = true
	try {
		const [image] = await orm.update(images).set({ state: 'processing', updatedAt: new Date() })
			.where(and(owned(userId, id), eq(images.state, 'pending'))).returning()
		if (!image) throw new ImageError(409, 'image_busy')
		if (!isVideo(image)) return await convert(image)
		videoJob = convert(image).then(() => {}, error => {
			logger.warn({ imageId: id, reason: error instanceof ImageError ? error.message : 'storage_error' }, 'Video processing failed')
		}).finally(() => {
			processing = false
			videoJob = undefined
		})
		return metadata(image)
	} finally {
		if (!videoJob) processing = false
	}
}
