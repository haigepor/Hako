import { createHmac, randomInt } from 'node:crypto'
import { and, eq, gt, inArray, isNull, lte, ne, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { config } from '../../config.ts'
import { orm } from '../../db.ts'
import { categories, families, familyMembers as members, invitationLimits, invitations, records, users } from '../../schema.ts'
import { mealUpdates, recordUpdates } from '../updates.ts'
import { invalidateLoveDates } from '../dates/service.ts'
import { dateReminders } from '../notifications/schema.ts'
import { BusinessError } from '../../errors.ts'

export type Transaction = Parameters<Parameters<typeof orm.transaction>[0]>[0]
export type Settings = {
	partnerAlias?: string | null
	notifyMenu?: boolean
	shareTaste?: boolean
}

const today = sql`(now() AT TIME ZONE 'Asia/Shanghai')::date`
const partner = alias(members, 'partner')
const active = and(eq(members.isCouple, true), isNull(members.endedAt))
const visible = and(eq(families.isCouple, true), isNull(families.archivedAt))

// Read both memberships in a single snapshot. Only project the viewer's settings.
export async function readCouple(userId: string, id?: string, source: typeof orm | Transaction = orm) {
	const [space] = await source.select({
		id: families.id, pairedAt: families.createdAt, anniversary: families.anniversary,
		daysTogether: sql<number | null>`${today} - ${families.anniversary} + 1`,
		partner: { userId: users.id, nickname: users.name, avatarUrl: users.image },
		settings: { partnerAlias: members.partnerAlias, notifyMenu: members.notifyMenu, shareTaste: members.shareTaste }
	}).from(families)
		.innerJoin(members, eq(families.id, members.familyId))
		.innerJoin(partner, and(eq(families.id, partner.familyId), ne(partner.userId, members.userId), isNull(partner.endedAt)))
		.innerJoin(users, eq(users.id, partner.userId))
		.where(and(visible, active, eq(members.userId, userId), id ? eq(families.id, id) : undefined))
	if (!space && id) throw new BusinessError(404, 'couple_not_found')
	return space ?? null
}

// Serialize edits and unlink on the requested space, never on a later pairing.
export async function lockSpace(tx: Transaction, userId: string, id: string, mode: 'update' | 'share' = 'update') {
	const [space] = await tx.select({ id: families.id }).from(families)
		.innerJoin(members, eq(members.familyId, families.id))
		.where(and(visible, active, eq(families.id, id), eq(members.userId, userId)))
		.for(mode, { of: families })
	if (!space) throw new BusinessError(404, 'couple_not_found')
}

export function updateSettings(userId: string, id: string, settings: Settings) {
	return orm.transaction(async tx => {
		await lockSpace(tx, userId, id)
		await tx.update(members).set({
			partnerAlias: settings.partnerAlias === null ? null : settings.partnerAlias?.trim(),
			notifyMenu: settings.notifyMenu, shareTaste: settings.shareTaste
		}).where(and(eq(members.familyId, id), eq(members.userId, userId)))
		if (settings.notifyMenu === false) {
			await tx.delete(dateReminders).where(and(
				eq(dateReminders.spaceId, id), eq(dateReminders.userId, userId),
				eq(dateReminders.kind, 'menu'), inArray(dateReminders.status, ['waiting','pending','sending'])
			))
		}
		return readCouple(userId, id, tx)
	})
}

export async function setAnniversary(userId: string, id: string, anniversary: string | null) {
	const result = await orm.transaction(async tx => {
		await lockSpace(tx, userId, id)
		const [updated] = await tx.update(families).set({ anniversary, updatedAt: new Date(), recordRevision: sql`${families.recordRevision} + 1` })
			.where(and(eq(families.id, id), anniversary ? sql`${anniversary}::date <= ${today}` : undefined))
			.returning({ id: families.id })
		if (!updated) throw new BusinessError(400, 'future_anniversary')
		await invalidateLoveDates(tx, id)
		await tx.update(records).set({ anniversaryDate: null, updatedAt: new Date(), version: sql`${records.version}+1` })
			.where(and(eq(records.spaceId, id), sql`${records.anniversaryDate} is not null`,
				anniversary ? sql`(${records.anniversaryDate} < ${anniversary}::date or to_char(${records.anniversaryDate}, 'MM-DD') <> ${anniversary.slice(5)})` : undefined))
		return readCouple(userId, id, tx)
	})
	recordUpdates.notify(id)
	return result
}

export async function unlink(userId: string, id: string) {
	await orm.transaction(async tx => {
		await lockSpace(tx, userId, id)
		const now = new Date()
		await tx.update(families).set({ archivedAt: now, updatedAt: now }).where(eq(families.id, id))
		await tx.update(members).set({ endedAt: now }).where(eq(members.familyId, id))
		await tx.delete(dateReminders).where(eq(dateReminders.spaceId, id))
	})
	mealUpdates.notify(id)
	recordUpdates.notify(id)
	return { unlinked: true }
}

// Count attempts outside the pairing transaction so failed guesses also consume quota.
export async function limitInvitations(userId: string) {
	const untilAt = sql`now() + interval '1 minute'`
	const expired = sql`${invitationLimits.untilAt} <= now()`
	const [row] = await orm.insert(invitationLimits).values({ userId, hits: 1, untilAt })
		.onConflictDoUpdate({
			target: invitationLimits.userId,
			set: {
				hits: sql`CASE WHEN ${expired} THEN 1 ELSE ${invitationLimits.hits} + 1 END`,
				untilAt: sql`CASE WHEN ${expired} THEN ${untilAt} ELSE ${invitationLimits.untilAt} END`
			}
		}).returning({ hits: invitationLimits.hits })
	if (row.hits > 10) throw new BusinessError(429, 'invitation_rate_limited')
}

function digest(code: string) {
	if (!config.BETTER_AUTH_SECRET) throw new Error('Authentication is not configured')
	return createHmac('sha256', config.BETTER_AUTH_SECRET).update('couple-invite:' + code).digest('hex')
}

async function lockUnpaired(tx: Transaction, ids: string[]) {
	// The same lock order handles simultaneous A→B and B→A accepts.
	const locked = await tx.select({ id: users.id, banned: users.banned }).from(users)
		.where(inArray(users.id, ids)).orderBy(users.id).for('update')
	if (locked.length !== ids.length || locked.some(user => user.banned)) {
		throw new BusinessError(404, 'invitation_invalid')
	}
	const [paired] = await tx.select({ id: members.familyId }).from(members)
		.where(and(active, inArray(members.userId, ids))).limit(1)
	if (paired) throw new BusinessError(409, 'already_paired')
}

export async function issueInvitation(userId: string) {
	await orm.delete(invitations).where(lte(invitations.expiresAt, sql`now()`))
	return orm.transaction(async tx => {
		await lockUnpaired(tx, [userId])
		const [previous] = await tx.delete(invitations).where(eq(invitations.inviterId, userId))
			.returning({ digest: invitations.codeDigest })
		for (let attempt = 0; attempt < 8; attempt++) {
			const code = randomInt(1000000).toString().padStart(6, '0')
			const codeDigest = digest(code)
			if (previous?.digest === codeDigest) continue
			const [row] = await tx.insert(invitations).values({ inviterId: userId, codeDigest })
				.onConflictDoNothing().returning({ invitationId: invitations.id, expiresAt: invitations.expiresAt })
			if (row) return { ...row, code }
		}
		throw new BusinessError(503, 'invitation_unavailable')
	})
}

export async function revokeInvitation(userId: string, id: string) {
	const [row] = await orm.delete(invitations)
		.where(and(eq(invitations.inviterId, userId), eq(invitations.id, id)))
		.returning({ id: invitations.id })
	if (!row) throw new BusinessError(404, 'invitation_invalid')
	return { revoked: true }
}

function validCode(code: string) {
	return and(eq(invitations.codeDigest, digest(code)), gt(invitations.expiresAt, sql`clock_timestamp()`))
}

export async function previewInvitation(userId: string, code: string) {
	const [invite] = await orm.select({
		invitationId: invitations.id, expiresAt: invitations.expiresAt, inviterId: users.id,
		nickname: users.name, avatarUrl: users.image
	}).from(invitations).innerJoin(users, eq(invitations.inviterId, users.id))
		.where(and(validCode(code), sql`${users.banned} IS NOT TRUE`))
	if (!invite) throw new BusinessError(404, 'invitation_invalid')
	if (invite.inviterId === userId) throw new BusinessError(409, 'self_invitation')
	const [paired] = await orm.select({ id: members.familyId }).from(members)
		.where(and(active, eq(members.userId, userId)))
	if (paired) throw new BusinessError(409, 'already_paired')
	const { invitationId, expiresAt, nickname, avatarUrl } = invite
	return { invitationId, expiresAt, inviter: { nickname, avatarUrl } }
}

export function acceptInvitation(userId: string, code: string, invitationId: string) {
	return orm.transaction(async tx => {
		const match = and(eq(invitations.id, invitationId), validCode(code))
		const [invite] = await tx.select({ inviter: invitations.inviterId }).from(invitations).where(match)
		if (!invite) throw new BusinessError(404, 'invitation_invalid')
		if (invite.inviter === userId) throw new BusinessError(409, 'self_invitation')
		await lockUnpaired(tx, [userId, invite.inviter])
		// Revalidate the exact previewed invitation after waiting for both user locks.
		const [claimed] = await tx.delete(invitations).where(match).returning({ id: invitations.id })
		if (!claimed) throw new BusinessError(404, 'invitation_invalid')
		await tx.delete(invitations).where(eq(invitations.inviterId, userId))
		const [space] = await tx.insert(families).values({ name: '我们的空间', isCouple: true })
			.returning({ id: families.id })
		await tx.insert(categories).values(['荤菜', '素菜', '汤羹', '主食'].map((name, position) => ({ spaceId: space.id, name, position })))
		await tx.insert(members).values([
			{ familyId: space.id, userId: invite.inviter, role: 'owner', isCouple: true },
			{ familyId: space.id, userId, role: 'member', isCouple: true }
		])
		return readCouple(userId, space.id, tx)
	})
}
