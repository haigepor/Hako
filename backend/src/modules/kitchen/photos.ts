import { and, eq, inArray } from 'drizzle-orm'
import { BusinessError } from '../../errors.ts'
import { dishImages, images } from '../../schema.ts'
import type { Transaction } from '../families/couples.ts'
import { metadata } from '../images/keys.ts'

export type Step = { text: string; imageId?: string | null }
type Link = typeof dishImages.$inferInsert

export async function photos(tx: Transaction, dishId: string) {
	return tx.select({ link: dishImages, image: images }).from(dishImages)
		.innerJoin(images, eq(images.id, dishImages.imageId)).where(eq(dishImages.dishId, dishId))
		.orderBy(dishImages.position)
}

export function presentPhotos(rows: Awaited<ReturnType<typeof photos>>, steps: string[]) {
	const gallery = rows.filter(r => r.link.kind === 'cover').map(r => metadata(r.image))
	const byStep = new Map(rows.filter(r => r.link.kind === 'step').map(r => [r.link.position, metadata(r.image)]))
	return { gallery, steps: steps.map((text, i) => ({ text, image: byStep.get(i) ?? null })) }
}

// Lock resources in the same order for attach, replace and detach. A failed save
// rolls back all links; never delete OSS objects inside a recipe transaction.
export async function replacePhotos(tx: Transaction, userId: string, spaceId: string, dishId: string,
	coverImageIds?: string[], steps?: Step[]) {
	if (!coverImageIds && !steps) return
	const before = await tx.select().from(dishImages).where(eq(dishImages.dishId, dishId))
	const next: Link[] = before.filter(r => r.kind === 'cover' ? !coverImageIds : !steps)
	coverImageIds?.forEach((imageId, position) => next.push({ spaceId, dishId, position, kind: 'cover', imageId }))
	steps?.forEach(({ imageId }, position) => {
		if (imageId) next.push({ spaceId, dishId, position, kind: 'step', imageId })
	})
	const wanted = new Set(next.map(r => r.imageId))
	if (wanted.size !== next.length) throw new BusinessError(400, 'duplicate_image')
	const ids = [...new Set([...wanted, ...before.map(r => r.imageId)])]
	if (!ids.length) return
	const locked = await tx.select().from(images).where(and(
		eq(images.spaceId, spaceId), inArray(images.id, ids)
	)).orderBy(images.id).for('update')
	const existing = await tx.select().from(dishImages).where(inArray(dishImages.imageId, ids))
	for (const link of next) {
		const image = locked.find(r => r.id === link.imageId)
		const usedBy = existing.find(r => r.imageId === link.imageId)?.dishId
		if (!image || (image.userId !== userId && usedBy !== dishId)) throw new BusinessError(404, 'image_not_found')
		if (image.state !== 'ready') throw new BusinessError(409, 'image_not_ready')
		if (image.purpose !== link.kind || image.visibility !== 'private') throw new BusinessError(400, 'wrong_image_purpose')
		if (usedBy && usedBy !== dishId) throw new BusinessError(409, 'image_in_use')
	}
	await tx.delete(dishImages).where(eq(dishImages.dishId, dishId))
	if (next.length) await tx.insert(dishImages).values(next)
	const detached = before.filter(r => !wanted.has(r.imageId)).map(r => r.imageId)
	if (detached.length) await tx.update(images).set({ updatedAt: new Date() }).where(inArray(images.id, detached))
}
