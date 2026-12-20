import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { shift, today } from '../src/modules/dates/calendar.ts'
import { setup } from './setup.ts'

test('双人提醒：六种模板与落地页，跨用户授权、撤销和解除后隔离', async t => {
	const { env, register, call, secret, db } = await setup(t)
	// The API child has no WeChat credentials. Exercise payload generation here without starting delivery.
	process.env.DATABASE_URL = env.DATABASE_URL
	process.env.WECHAT_APP_ID = 'wx353638c04f6581c9'
	process.env.WECHAT_APP_SECRET = secret()
	const { orm, db: pool } = await import('../src/db.ts')
	t.after(() => pool.end())
	const { catalog, scheduleDate, tripReminder } = await import('../src/modules/notifications/service.ts')
	const { subscribeActivity } = await import('../src/modules/notifications/activity.ts')
	const { dateReminders } = await import('../src/modules/notifications/schema.ts')
	const { subscriptionPayload,deliveryOutcome } = await import('../src/modules/notifications/dispatch.ts')
	const first = deliveryOutcome(null,'token_unavailable')
	const second = deliveryOutcome(first.errorCode,'payload_unavailable')
	assert.equal(first.status,'pending')
	assert.equal(second.status,'pending')
	assert.equal(deliveryOutcome(second.errorCode,'token_unavailable').status,'failed')
	assert.equal(deliveryOutcome(first.errorCode,'unconfirmed').status,'failed')
	assert.equal(deliveryOutcome(second.errorCode,null).status,'sent')
	const a = await register('notif_a')
	const b = await register('notif_b')
	const { code, invitationId } = (await call('couples/invitations',201,{},a)).payload
	const spaceId = (await call('couples/invitations/accept',201,{code,invitationId},b)).payload.id
	const root = 'couples/' + spaceId + '/'
	const { userId } = (await call(root + 'ledger?month=' + today().slice(0,7),200,undefined,b)).payload
	const openid = randomUUID()
	await db.query('INSERT INTO account(id,"userId","accountId","providerId","updatedAt") VALUES ($1,$2,$3,$4,now())',
		[randomUUID(),userId,process.env.WECHAT_APP_ID + ':' + openid,'wechat-mini'])
	const eventDate = shift(today(),3)
	const dueAt = new Date(eventDate + 'T09:00:00+08:00')
	const location = { name:'湖边',address:'',latitude:22,longitude:113 }
	for (const kind of ['anniversary','birthday','countdown'] as const) {
		const title = kind === 'birthday' ? '小满的生日' : '去看日出'
		const item = (await call(root+'dates',201,{ title,kind,startDate:eventDate,cadence:'once',
			cover:'gift',coverImageId:null,pinned:false,location },a)).payload
		await orm.transaction(tx => scheduleDate(tx,{spaceId,userId,dateId:item.id,eventDate,dueAt,title,kind}))
	}
	const stop = { place:{ ...location,name:'小山' },minutes:45,at:'',note:'私密行程' }
	const trip = (await call(root+'travel/trips',201,{ title:'看日出',startDate:eventDate,
		days:[{ origin:location,loop:false,stops:[stop] }] },a)).payload
	await orm.transaction(tx => tripReminder(tx,userId,spaceId,trip.id,{ version:1, enabled:true }))
	const bill = (await call(root+'ledger/bills',200,{ clientId:randomUUID(),payerId:userId,category:'饮品',
		amountCents:2800,note:'私密消费',spentAt:today()+'T00:00',imageIds:[] },b)).payload
	const statusPath = root+'subscriptions/message/'+bill.id
	await call(statusPath,401)
	await call(root+'subscriptions/message/'+randomUUID(),404,undefined,b)
	await orm.transaction(tx => subscribeActivity(tx,spaceId,userId,'message',bill.id))
	assert.equal((await call(statusPath,200,undefined,b)).payload.status,'waiting')
	assert.equal((await call(statusPath,200,undefined,a)).payload.status,'idle')
	await call(root+'ledger/bills/'+bill.id+'/messages',200,{ clientId:randomUUID(),content:'私密内容' },a)
	assert.equal((await call(statusPath,200,undefined,b)).payload.status,'delivering')
	const categoryId = (await call(root+'categories',200,undefined,a)).payload[0].id
	const dish = (await call(root+'dishes',201,{ categoryId,name:'小笼包' },a)).payload
	const meal = (await call(root+'menus',200,{mealDate:eventDate,slot:'breakfast'},a)).payload
	const path = root+'menus/'+meal.id
	await orm.transaction(tx => subscribeActivity(tx,spaceId,userId,'menu',meal.id))
	await call(root+'settings',200,{notifyMenu:false},b)
	await assert.rejects(orm.transaction(tx => subscribeActivity(tx,spaceId,userId,'menu',meal.id)),/menu_notifications_disabled/)
	await call(root+'settings',200,{notifyMenu:true},b)
	assert.equal((await orm.select().from(dateReminders)).some(job => job.kind === 'menu'),false)
	await orm.transaction(tx => subscribeActivity(tx,spaceId,userId,'menu',meal.id))
	const { version } = (await call(path+'/items/'+dish.id,200,{},a,'PUT')).payload
	await call(path+'/submit',200,{ version,mode:'partner' },a)
	const jobs = await orm.select().from(dateReminders)
	assert.equal(jobs.length,6)
	const bodies = await Promise.all(jobs.map(subscriptionPayload))
	const fields = {
		message:'name2 thing3 thing5 time4',menu:'thing1 thing6 thing5 phrase3 thing4',
		trip:'thing2 date3 thing23 thing24',date:'thing1 time2 thing6 time7 thing3',
		countdown:'thing1 thing4 time3 thing5',birthday:'name1 date2 time5 thing3'
	}
	for (const [kind,template] of Object.entries(catalog)) {
		const body = bodies.find(row => row?.template_id === template.template)
		assert.ok(body,kind)
		assert.equal(body.touser,openid)
		assert.equal(Object.keys(body.data).join(' '),fields[kind as keyof typeof fields])
		assert.doesNotMatch(JSON.stringify(body.data),/私密/)
		assert.match(body.page,/^subpackages\/(dates\/index\?date|kitchen\/menu\?meal|travel\/index\?trip|ledger\/index\?bill)Id=.+/)
		if (['date','countdown','birthday'].includes(kind)) assert.ok(body.page.endsWith('&spaceId='+spaceId))
		if (kind === 'countdown') assert.equal(body.data.thing5.value,'提醒：'+eventDate+' 09:00')
	}
	assert.ok(jobs.every(job => job.status === 'pending'))
	await call(root+'settings',200,{notifyMenu:false},b)
	await call(root+'settings',200,{notifyMenu:true},b)
	assert.equal(await subscriptionPayload(jobs.find(row => row.kind === 'menu')!),null)
	assert.equal((await call(statusPath,200,undefined,b)).payload.status,'delivering')
	await orm.transaction(tx => tripReminder(tx,userId,spaceId,trip.id,{version:1,enabled:false}))
	assert.equal(await subscriptionPayload(jobs.find(row => row.kind === 'trip')!),null)
	await call(root+'unlink',200,{confirm:true},a)
	await call(statusPath,404,undefined,b)
	for (const job of jobs) assert.equal(await subscriptionPayload(job),null)
})
