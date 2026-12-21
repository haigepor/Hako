import { and, eq, exists, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import { orm } from '../../db.ts'
import { accounts, families, familyMembers, images, profiles, users } from '../../schema.ts'
import { mealUpdates, recordUpdates } from '../updates.ts'
import { imageUrl } from '../images/keys.ts'
import { ImageError } from '../images/process.ts'
import { BusinessError } from '../../errors.ts'

export type ProfilePatch = {
	nickname?: string
	avatarImageId?: string | null
	avatarUrl?: string | null
	birthday?: string | null
	bio?: string | null
}

export async function readProfile(userId: string, source: Pick<typeof orm, 'select'> = orm) {
	const identities = (provider: 'credential' | 'wechat-mini') => source.select({ provider: accounts.providerId }).from(accounts)
		.where(and(eq(accounts.userId, userId), eq(accounts.providerId, provider),
			provider === 'credential' ? isNotNull(accounts.password) : undefined))
	const [profile] = await source.select({
		userId: users.id, nickname: users.name, avatarUrl: users.image, bio: profiles.bio, birthday: profiles.birthday,
		username: users.username, role: users.role, email: users.email, emailVerified: users.emailVerified,
		hasPassword: exists(identities('credential')), wechatBound: exists(identities('wechat-mini'))
	}).from(users).leftJoin(profiles, eq(profiles.userId, users.id)).where(eq(users.id, userId))
	if (!profile) return null
	return { ...profile, email: profile.email.endsWith('@wechat.invalid') ? null : profile.email }
}

export async function updateProfile(userId: string, patch: ProfilePatch) {
	let changedSpace: string | undefined
	const result = await orm.transaction(async tx => {
		if (patch.avatarImageId !== undefined && patch.avatarUrl !== undefined) throw new ImageError(400, 'ambiguous_avatar')
		let avatar = patch.avatarUrl
		if (patch.avatarImageId === null) avatar = null
		if (typeof patch.avatarImageId === 'string' || typeof avatar === 'string') {
			const id = patch.avatarImageId ?? avatar?.match(/\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.webp$/)?.[1]
			if (!id) throw new ImageError(400, 'invalid_avatar')
			const [image] = await tx.select().from(images).where(and(
				eq(images.id, id), eq(images.userId, userId), eq(images.purpose, 'avatar'), eq(images.state, 'ready')
			)).for('update')
			if (!image) throw new ImageError(404, 'image_not_found')
			const url = imageUrl(image, 'main')
			if (avatar && avatar !== url) throw new ImageError(400, 'invalid_avatar')
			avatar = url
		}
		const nickname = patch.nickname?.trim()
		if (nickname !== undefined || avatar !== undefined) {
			const [owner] = await tx.select({ image: users.image, name: users.name }).from(users).where(eq(users.id, userId)).for('update')
			if (owner && ((avatar !== undefined && owner.image !== avatar) || (nickname !== undefined && owner.name !== nickname))) {
				const active = tx.select({ id: familyMembers.familyId }).from(familyMembers).where(and(
					eq(familyMembers.userId, userId), eq(familyMembers.isCouple, true), isNull(familyMembers.endedAt)
				))
				// 头像和昵称共用一次通知，不改变菜单编辑版本。
				const [space] = await tx.update(families).set({
					recordRevision: sql`${families.recordRevision} + 1`,
					mealRevision: sql`${families.mealRevision} + 1`
				}).where(and(inArray(families.id, active), isNull(families.archivedAt))).returning({ id: families.id })
				changedSpace = space?.id
			}
			await tx.update(users).set({
				name: nickname, image: avatar, updatedAt: new Date()
			}).where(eq(users.id, userId))
		}
		if (patch.bio !== undefined || patch.birthday !== undefined) {
			if (patch.birthday && patch.birthday > new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })) {
				throw new BusinessError(400, 'future_birthday')
			}
			const bio = patch.bio === undefined ? undefined : patch.bio?.trim() || null
			const fields = { bio, birthday: patch.birthday }
			await tx.insert(profiles).values({ userId, ...fields }).onConflictDoUpdate({
				target: profiles.userId, set: { ...fields, updatedAt: new Date() }
			})
		}
		return readProfile(userId, tx)
	})
	if (changedSpace) {
		recordUpdates.notify(changedSpace)
		mealUpdates.notify(changedSpace)
	}
	return result
}
