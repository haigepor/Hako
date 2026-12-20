import type { FastifyInstance } from 'fastify'
import { and, desc, eq, like } from 'drizzle-orm'
import { orm } from '../db.ts'
import { viewerId } from './auth/http.ts'
import { lockSpace } from './families/couples.ts'
import { dateList } from './dates/service.ts'
import { ledgerBills as bills } from './ledger/schema.ts'
import { net } from './ledger/accounting.ts'
import { trips } from './travel/schema.ts'

export async function toolboxRoutes(app: FastifyInstance) {
	app.get<{ Params: { id: string } }>('/api/couples/:id/toolbox', {
		schema: { tags:['百宝箱'],summary:'本月实付与下一个重要日子',security:[{bearerAuth:[]}],
			params:{type:'object',required:['id'],properties:{id:{type:'string',format:'uuid'}}} }
	}, async req => {
		const userId = viewerId(req)
		const spaceId = req.params.id
		return orm.transaction(async tx => {
			await lockSpace(tx,userId,spaceId,'share')
			const { today,items } = await dateList({tx,userId,spaceId})
			const first = items[0]
			const [trip] = await tx.select({ id: trips.id, title: trips.title }).from(trips)
				.where(eq(trips.spaceId,spaceId)).orderBy(desc(trips.updatedAt)).limit(1)
			const rows = await tx.select({ amountCents:bills.amountCents, refunds:bills.refunds }).from(bills)
				.where(and(eq(bills.spaceId,spaceId),eq(bills.status,'posted'),like(bills.spentAt,today.slice(0,7)+'-%')))
			return {
				trip:trip ?? null,
				netCents:rows.reduce((sum,row) => sum + net(row),0),
				next:first ? { title:first.title,days:first.days } : null
			}
		})
	})
}
