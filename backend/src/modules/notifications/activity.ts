import { and, eq, isNull, ne, sql } from 'drizzle-orm'
import { BusinessError } from '../../errors.ts'
import { familyMembers, meals, users } from '../../schema.ts'
import type { Transaction } from '../families/couples.ts'
import { ledgerBills } from '../ledger/schema.ts'
import { dateReminders as jobs, type Reminder } from './schema.ts'
import { recipient, templates } from './service.ts'

type Activity = 'menu'|'message'

export async function messageSubscription(tx:Transaction, spaceId:string, userId:string, billId:string) {
	const [row] = await tx.select({ status:jobs.status }).from(ledgerBills)
		.leftJoin(jobs,and(eq(jobs.spaceId,spaceId),eq(jobs.userId,userId),eq(jobs.dateId,billId),eq(jobs.kind,'message')))
		.where(and(eq(ledgerBills.id,billId),eq(ledgerBills.spaceId,spaceId),eq(ledgerBills.status,'posted')))
	if (!row) throw new BusinessError(404,'subscription_target_not_found')
	const { status } = row
	if (status === 'pending' || status === 'sending') return { status:'delivering' }
	if (status === 'waiting' || status === 'failed') return { status }
	return { status:'idle' }
}

export async function subscribeActivity(tx:Transaction, spaceId:string, userId:string, kind:Activity, id:string) {
	const templateId = templates[kind]?.template
	if (!templateId) throw new BusinessError(503,'reminder_not_configured')
	if (!await recipient(tx,userId)) throw new BusinessError(409,'wechat_not_bound')
	const [target] = kind === 'menu'
		? await tx.select({ id:meals.id }).from(meals)
			.where(and(eq(meals.id,id),eq(meals.spaceId,spaceId),eq(meals.status,'draft'),eq(meals.shared,false)))
		: await tx.select({ id:ledgerBills.id }).from(ledgerBills)
			.where(and(eq(ledgerBills.id,id),eq(ledgerBills.spaceId,spaceId),eq(ledgerBills.status,'posted')))
	if (!target) throw new BusinessError(404,'subscription_target_not_found')
	if (kind === 'menu') {
		const [member] = await tx.select().from(familyMembers)
			.where(and(eq(familyMembers.familyId,spaceId),eq(familyMembers.userId,userId)))
		if (!member.notifyMenu) throw new BusinessError(409,'menu_notifications_disabled')
	}
	const now = new Date()
	const values = { templateId,status:'waiting' as const,dueAt:now,eventDate:now.toISOString().slice(0,10),errorCode:null }
	const saved = await tx.insert(jobs).values({ spaceId,userId,kind,dateId:id,...values }).onConflictDoUpdate({
		target:[jobs.spaceId,jobs.userId,jobs.kind,jobs.dateId],set:values,
		setWhere:sql`${jobs.status} not in ('pending','sending')`
	}).returning({id:jobs.id})
	if (!saved.length) throw new BusinessError(409,'delivery_in_progress')
	return { subscribed:true }
}

async function queue(tx:Transaction,spaceId:string,id:string,authorId:string,kind:Activity) {
	await tx.update(jobs).set({status:'pending',dueAt:new Date()}).where(and(
		eq(jobs.spaceId,spaceId),eq(jobs.dateId,id),eq(jobs.kind,kind),ne(jobs.userId,authorId),eq(jobs.status,'waiting')
	))
}

export function queueMenu(tx:Transaction,spaceId:string,mealId:string,initiatorId:string) {
	return queue(tx,spaceId,mealId,initiatorId,'menu')
}
export function queueMessage(tx:Transaction,spaceId:string,billId:string,authorId:string) {
	return queue(tx,spaceId,billId,authorId,'message')
}

export async function activityContent(tx:Transaction, job:Reminder) {
	const { userId,spaceId,dateId:id } = job
	const [sender] = await tx.select({name:users.name,id:users.id}).from(familyMembers)
		.innerJoin(users,eq(users.id,familyMembers.userId))
		.where(and(eq(familyMembers.familyId,spaceId),ne(familyMembers.userId,userId),isNull(familyMembers.endedAt)))
	if (!sender) return null
	if (job.kind === 'menu') {
		const [row] = await tx.select({meal:meals}).from(meals)
			.innerJoin(familyMembers, and(eq(familyMembers.familyId,spaceId),eq(familyMembers.userId,userId)))
			.where(and(eq(meals.id,id),eq(meals.spaceId,spaceId),eq(meals.status,'pending'),
				eq(meals.initiatorId,sender.id),eq(familyMembers.notifyMenu,true)))
		if (!row) return null
		const meal = row.meal
		const slot = { breakfast:'早餐',lunch:'午餐',dinner:'晚餐',supper:'夜宵' }[meal.slot]
		return { page:'subpackages/kitchen/menu?mealId='+id,
			values:[slot,sender.name,meal.items.map(item => item.name).join('、'),'待确认',meal.mealDate+' '+meal.serveTime] }
	}
	const [bill] = await tx.select({id:ledgerBills.id}).from(ledgerBills)
		.where(and(eq(ledgerBills.id,id),eq(ledgerBills.spaceId,spaceId),eq(ledgerBills.status,'posted')))
	if (!bill) return null
	const time = new Date(job.dueAt.getTime()+28800000).toISOString().slice(0,16).replace('T',' ')
	return { page:'subpackages/ledger/index?billId='+id,
		values:[sender.name,'对方在账单下留了言','打开双人账本查看',time] }
}
