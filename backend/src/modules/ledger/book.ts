import { and, desc, eq, inArray, like, or } from 'drizzle-orm'
import { z } from 'zod'
import { orm } from '../../db.ts'
import { BusinessError } from '../../errors.ts'
import { images } from '../../schema.ts'
import { lockSpace, readCouple, type Transaction } from '../families/couples.ts'
import { ledgerBills as bills, ledgerBudgets as budgets, ledgerCategories, ledgerPhotos, type Bill } from './schema.ts'
import { initialCategories, net, shares } from './accounting.ts'

export type Space = { tx: Transaction; spaceId: string; userId: string; partnerId: string }
export function access<T>(userId: string, spaceId: string, mode: 'share' | 'update', work: (k: Space) => Promise<T>) {
	return orm.transaction(async tx => {
		await lockSpace(tx, userId, spaceId, mode)
		const pair = await readCouple(userId, spaceId, tx)
		if (!pair) throw new BusinessError(404,'couple_not_found')
		return work({ tx, userId, spaceId, partnerId: pair.partner.userId })
	})
}

export async function preferences(k: Space) {
	const [row] = await k.tx.select().from(ledgerCategories).where(eq(ledgerCategories.spaceId,k.spaceId))
	return { categories: row?.categories ?? initialCategories, categoryVersion: row?.version ?? 0 }
}

export async function listMonth(k: Space, month: string, recognition: boolean) {
	const { tx, userId, partnerId, spaceId } = k
	const [budget] = await tx.select().from(budgets).where(and(eq(budgets.spaceId,spaceId),eq(budgets.month,month)))
	const rows = await tx.select().from(bills).where(and(eq(bills.spaceId,spaceId),or(
		and(eq(bills.status,'posted'),like(bills.spentAt,month + '-%')),
		and(eq(bills.authorId,userId),inArray(bills.status,['failed','review','duplicate']))
	))).orderBy(desc(bills.spentAt),desc(bills.updatedAt))
	const posted = rows.filter(row => row.status === 'posted')
	const totals = new Map<string,number>()
	for (const row of posted) {
		for (const share of shares(row)) {
			totals.set(share.category,(totals.get(share.category) ?? 0) + share.amountCents)
		}
	}
	return {
		...(await preferences(k)), month, userId, partnerId, budgetCents: budget?.cents ?? 0,
		netCents: posted.reduce((sum,row) => sum + net(row),0), bills: posted,
		pending: rows.filter(row => row.status !== 'posted'), recognition,
		breakdown: Array.from(totals, ([category,amountCents]) => ({ category,amountCents }))
			.sort((a,b) => b.amountCents - a.amountCents)
	}
}

export function checkPayer(k: Space, payerId: string) {
	if (![k.userId,k.partnerId].includes(payerId)) throw new BusinessError(400,'invalid_payer')
}

export async function find(k: Space, id: string, version?: number, restore = false) {
	const [row] = await k.tx.select().from(bills).where(and(eq(bills.id,id),eq(bills.spaceId,k.spaceId)))
	const deleted = row?.status === 'deleted'
	if (!row || deleted !== restore || !deleted && row.status !== 'posted' && row.authorId !== k.userId) {
		throw new BusinessError(404,'bill_not_found')
	}
	if (version !== undefined && row.version !== version) throw new BusinessError(409,'bill_changed')
	if (restore && (row.updatedAt.getTime() < Date.now() - 86400000 || row.reason !== 'deleted_posted')) {
		throw new BusinessError(409,'restore_expired')
	}
	return row
}

export async function previous(k: Space, clientId: string) {
	const [row] = await k.tx.select().from(bills).where(and(eq(bills.clientId,clientId),
		eq(bills.spaceId,k.spaceId),eq(bills.authorId,k.userId)))
	if (row?.status === 'deleted') throw new BusinessError(409,'bill_deleted')
	return row
}

export async function duplicate(k: Space, data: Pick<Bill,'spentAt'|'amountCents'|'merchant'|'items'> & { note?:string }, imageIds: string[]) {
	if (imageIds.length) {
		const [linked] = await k.tx.select({ id: bills.id }).from(ledgerPhotos)
			.innerJoin(bills,eq(ledgerPhotos.billId,bills.id))
			.where(and(eq(ledgerPhotos.spaceId,k.spaceId),eq(bills.spaceId,k.spaceId),
				eq(bills.status,'posted'),inArray(ledgerPhotos.imageId,imageIds))).limit(1)
		if (linked) return linked.id
	}
	if (!data.amountCents) return null
	const matches = await k.tx.select().from(bills).where(and(eq(bills.spaceId,k.spaceId),eq(bills.status,'posted'),
		eq(bills.amountCents,data.amountCents),like(bills.spentAt,data.spentAt.slice(0,10) + '%')))
	const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu,'')
	const merchant = normalize(data.merchant)
	const note = normalize(data.note ?? '')
	const basket = (items: Bill['items']) => items.map(line => normalize(line.name) + ':' + line.amountCents).sort()
	const lines = basket(data.items)
	return matches.find(row => row.spentAt === data.spentAt ||
		note && row.voice && note === normalize(row.note) ||
		merchant && merchant === normalize(row.merchant) ||
		lines.length && lines.length === row.items.length && basket(row.items).every((line,i) => line === lines[i]))?.id ?? null
}

export async function receipt(k: Space, imageId: string) {
	const [img] = await k.tx.select().from(images).where(and(eq(images.id,imageId),eq(images.spaceId,k.spaceId),
		eq(images.userId,k.userId),eq(images.purpose,'receipt'),eq(images.visibility,'private'),eq(images.state,'ready')))
	if (!img) throw new BusinessError(400,'invalid_receipt')
	return img
}

async function link(k: Space, bill: Bill, prior: string[]) {
	const ids = bill.status === 'deleted' ? [] : bill.imageIds
	const touched = [...new Set([...prior,...ids])]
	if (!touched.length) return
	const found = await k.tx.select().from(images).where(and(inArray(images.id,touched),
		eq(images.spaceId,k.spaceId),eq(images.purpose,'receipt'),eq(images.visibility,'private'),
		eq(images.state,'ready'))).orderBy(images.id).for('update')
	for (const id of ids) {
		if (!found.some(img => img.id === id && (img.userId === k.userId || prior.includes(id)))) {
			throw new BusinessError(400,'invalid_receipt')
		}
	}
	await k.tx.delete(ledgerPhotos).where(eq(ledgerPhotos.billId,bill.id))
	if (ids.length) await k.tx.insert(ledgerPhotos).values(ids.map(imageId => ({ imageId,billId: bill.id,spaceId: k.spaceId })))
	await k.tx.update(images).set({ updatedAt: new Date() }).where(and(eq(images.spaceId,k.spaceId),inArray(images.id,touched)))
}

export async function create(k: Space, data: Omit<typeof bills.$inferInsert,'spaceId'|'authorId'>) {
	const [saved] = await k.tx.insert(bills).values({ ...data,spaceId: k.spaceId,authorId: k.userId }).returning()
	await link(k,saved,[])
	return saved
}

export async function revise(k: Space, bill: Bill, fields: Partial<Bill>) {
	const [saved] = await k.tx.update(bills).set({ ...fields,version: bill.version + 1,updatedAt: new Date() })
		.where(and(eq(bills.spaceId,k.spaceId),eq(bills.id,bill.id))).returning()
	if (fields.imageIds || fields.status) await link(k,saved,bill.imageIds)
	return saved
}

export function remove(k: Space, bill: Bill) {
	return revise(k,bill,{ status: 'deleted', reason: bill.status === 'posted' ? 'deleted_posted' : 'discarded' })
}

export const version = z.number().int().positive()
