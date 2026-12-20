import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setup } from './setup.ts'
import type { Grocery } from '../src/schema.ts'
import { shift, today } from '../src/modules/dates/calendar.ts'

test('共享菜单：原草稿升级、独立口味、并发采购、过日冻结与历史复点', async t => {
	const { call,register,db } = await setup(t)
	const a = await register('shared_menu_a')
	const b = await register('shared_menu_b')
	const c = await register('shared_menu_c')
	const { code,invitationId } = (await call('couples/invitations',201,{},a)).payload
	const spaceId = (await call('couples/invitations/accept',201,{ code,invitationId },b)).payload.id
	const root = 'couples/' + spaceId + '/'
	const menus = root + 'menus'
	const get = async (user:string,path:string,status=200) => (await call(path,status,undefined,user)).payload
	const post = async (user:string,path:string,data:object,status=200,method='POST') =>
		(await call(path,status,data,user,method)).payload
	const categoryId = (await get(a,root+'categories'))[0].id
	const dish = await post(a,root+'dishes',{ name:'番茄面',categoryId,ingredients:[
		{ name:'番茄',amount:2,unit:'个' },{ name:'面条',amount:150,unit:'g' }
	] },201)
	const day = { mealDate:shift(today(),1),slot:'dinner' }
	const draft = await post(a,menus,day)
	const path = menus+'/'+draft.id
	const choice = path+'/items/'+dish.id
	const history = menus+'/history'
	const selected = await post(a,choice,{},200,'PUT')
	await post(a,choice,{ version:selected.version,note:'不要葱',remember:true })
	const [first,second] = await Promise.all([a,b].map(user => post(user,menus,{ ...day,shared:true })))
	assert.equal(first.id,draft.id)
	assert.equal(second.version,first.version)
	assert.equal(first.shared,true)
	assert.equal(first.items[0].note,'不要葱')
	assert.equal(second.items[0].note,'')
	assert.equal(second.items[0].partnerTaste.note,'不要葱')
	assert.equal((await post(b,menus,day)).shared,true)
	await post(a,path+'/submit',{ version:first.version,mode:'partner' },409)
	await post(a,path,{ version:first.version,mealDate:shift(day.mealDate,1) },409,'PATCH')
	await post(a,path,{ version:first.version,serveTime:'19:00',diners:4 },409,'PATCH')
	await post(b,choice,{ version:first.version,person:'both' },400)
	await post(b,choice,{ version:first.version,note:'不能改对方' },403)
	await post(b,choice,{ person:'both' },400,'PUT')
	await get(c,history,404)
	await post(c,path+'/message',{ version:first.version,message:'越权' },404)
	const joined = await post(b,choice,{ tags:['微辣'],note:'多汤',remember:true },200,'PUT')
	assert.equal(joined.items[0].person,'both')
	assert.equal(joined.items[0].note,'多汤')
	assert.ok(!('tastes' in joined.items[0]))
	assert.equal((await post(b,choice,{ note:'不覆盖' },200,'PUT')).version,joined.version)
	const edited = await post(a,choice,{ version:joined.version,note:'加蛋' })
	assert.deepEqual(edited.items[0].partnerTaste,{ tags:['微辣'],note:'多汤' })
	const left = (await call(choice+'?version='+edited.version,200,undefined,b,'DELETE')).payload
	assert.equal(left.items[0].person,'partner')
	assert.equal(left.items[0].partnerTaste.note,'加蛋')
	assert.equal(left.items[0].note,'')
	const back = await post(b,choice,{},200,'PUT')
	assert.equal(back.items[0].note,'多汤')
	const message = await post(b,path+'/message',{ version:back.version,message:' 晚上一起吃 ' })
	assert.equal((await get(a,path)).message,'晚上一起吃')
	await post(a,path+'/message',{ version:back.version,message:'旧版本' },409)
	await post(a,path+'/message',{ version:message.version,message:'面'.repeat(101) },400)
	const check = (row:Grocery) => ({ action:'check',id:row.id,bought:true,expectedAmount:row.amount,version:message.version })
	const groceries = path+'/groceries'
	await Promise.all([a,b].map((user,i) => post(user,groceries,check(message.groceries[i]))))
	const ready = await get(a,path)
	assert.equal(ready.progress.bought,2)
	const more = await post(a,choice,{ version:ready.version,portions:2 })
	await post(b,groceries,check(message.groceries[0]),409)
	assert.equal((await get(b,groceries+'?view=pending')).items.find((row:Grocery) => row.name === '面条').amount,150)
	assert.equal((await get(a,history)).total,0)

	// Advance just this menu across the Beijing date boundary in the isolated database.
	await db.query('UPDATE meals SET meal_date=$1 WHERE id=$2',[shift(today(),-1),draft.id])
	await post(b,choice,{},409,'PUT')
	await call(choice+'?version='+more.version,409,undefined,a,'DELETE')
	await post(b,groceries,check(more.groceries[0]),409)
	await post(a,path+'/message',{ version:more.version,message:'已经过期' },409)
	await post(a,root+'dishes/'+dish.id,{ version:dish.version,name:'鸡蛋面' },200,'PATCH')
	assert.equal((await get(b,path)).items[0].name,'番茄面')
	const past = await get(a,history+'?limit=1&offset=0')
	assert.equal(past.total,1)
	assert.equal(past.items[0].slot,'dinner')
	assert.deepEqual(past.items[0].dishes,[{ dishId:dish.id,name:'番茄面',coverImageId:null,portions:2 }])
	assert.doesNotMatch(JSON.stringify(past),/多汤|不要葱|加蛋|一起吃/)
	const fresh = await post(b,menus,{ ...day,shared:true })
	const copy = await post(b,menus+'/'+fresh.id+'/repeat',{ version:fresh.version,orderId:draft.id })
	assert.equal(copy.items[0].name,'鸡蛋面')
	assert.equal(copy.items[0].note,'多汤')
	assert.equal(copy.items[0].person,'me')
	assert.equal(copy.items[0].partnerTaste,undefined)
	assert.equal(copy.message,'')
	assert.equal(copy.progress.bought,0)
	const todayMenu = await post(a,menus,{ ...day,mealDate:today(),shared:true })
	const explicit = await post(a,menus+'/'+todayMenu.id+'/items/'+dish.id,{ note:'本次特例' },200,'PUT')
	assert.equal(explicit.items[0].note,'本次特例')
	assert.equal((await get(a,root+'dishes/'+dish.id)).myTaste.note,'不要葱')
	await post(b,root+'unlink',{ confirm:true })
	await get(a,history,404)
	await get(a,path,404)
})

test('双人点菜：同步、重复点菜、份数与采购、订单权限、并发确认和解除隔离', async t => {
	const { call, base, register, db } = await setup(t)
	const a = await register('menu_a')
	const b = await register('menu_b')
	const c = await register('menu_outsider')
	const get = async (user: string, path: string, status = 200) => (await call(path, status, undefined, user)).payload
	const post = async (user: string, path: string, body: object, status = 200, method = 'POST') =>
		(await call(path, status, body, user, method)).payload
	const patch = (user: string, path: string, body: object, status = 200) => post(user, path, body, status, 'PATCH')
	const pair = async () => {
		const { code, invitationId } = await post(a, 'couples/invitations', {}, 201)
		return 'couples/' + (await post(b, 'couples/invitations/accept', { code, invitationId }, 201)).id
	}
	const root = await pair()
	const sync = root + '/meal-sync'
	const menus = root + '/menus'
	const orders = root + '/orders'
	const dishes = root + '/dishes'
	const categoryId = (await get(a, root + '/categories'))[0].id
	const mealDate = '2031-09-03'
	const dinner = { mealDate, slot: 'dinner' }
	const create = (user: string, slot = 'dinner') => post(user, menus, { mealDate, slot })
	const add = (user: string, menu: string, dish: string, status = 200) =>
		post(user, menu + '/items/' + dish, {}, status, 'PUT')
	const tomato = await post(a, dishes, { name: '番茄炒蛋', categoryId, minutes: 12, ingredients: [
		{ name: '番茄', amount: 2, unit: '个' }, { name: '鸡蛋', amount: 3, unit: '个' },
		{ name: '水', amount: 0.1, unit: 'L' }
	] }, 201)
	const soup = await post(b, dishes, { name: '排骨汤', categoryId, minutes: 60, ingredients: [
		{ name: '水', amount: 350, unit: '毫升' }, { name: '番茄', amount: 80, unit: '克' }
	] }, 201)
	const snack = await post(a, dishes, { name: '自制小吃', categoryId }, 201)
	const [one, two] = await Promise.all([create(a), create(b)])
	assert.equal(one.id, two.id)
	assert.equal(one.subscribed, false)
	// Seed waiting jobs in the isolated schema. The test API has no WeChat credentials.
	const subscribe = (id: string) => db.query(`
		INSERT INTO reminders(space_id,user_id,kind,subject_id,due_at,event_date,template_id,status)
		SELECT family_id,user_id,'menu',$2,now(),current_date,'test-menu','waiting'
		FROM family_members WHERE family_id=$1`, [root.split('/')[1], id])
	const queued = async (id: string) => (await db.query(
		"SELECT user_id FROM reminders WHERE kind='menu' AND subject_id=$1 AND status='pending'", [id])).rows
	await subscribe(one.id)
	assert.equal(one.progress.ready, false)
	const m = menus + '/' + one.id
	const order = orders + '/' + one.id
	const grocery = m + '/groceries'
	const choice = m + '/items/' + tomato.id
	await get('', sync, 401)
	await get(c, sync, 404)
	await get(c, m, 404)
	await post(c, menus, dinner, 404)
	await post(a, m + '/submit', { version: 1, mode: 'self' }, 409)
	const { revision } = await get(b, sync)
	const watch = get(b, sync + '?after=' + revision)
	const start = Date.now()
	await Promise.all([add(a, m, tomato.id), add(b, m, tomato.id)])
	assert.ok((await watch).revision > revision)
	assert.ok(Date.now() - start < 5000, 'sync should wake before the 10s timeout')
	const joined = await get(b, m)
	assert.equal(joined.dishCount, 1)
	assert.equal(joined.portions, 1)
	assert.equal(joined.items[0].person, 'both')
	assert.equal((await add(a, m, tomato.id)).version, joined.version)
	await Promise.all([add(a, m, soup.id), add(b, m, snack.id)])
	const all = await get(a, m)
	assert.equal(all.dishCount, 3)
	assert.deepEqual(all.missingRecipes, ['自制小吃'])
	await patch(a, choice, { version: all.version, tags: ['原味','少糖'] }, 400)
	await patch(a, choice, { version: all.version, portions: 0 }, 400)
	const first = await patch(b, choice, { version: all.version, portions: 2, tags: ['少油','清淡'], note: '不放葱', remember: true })
	assert.deepEqual((await get(b, dishes + '/' + tomato.id)).myTaste, { tags: ['少油','清淡'], note: '不放葱' })
	assert.equal((await get(a, dishes + '/' + tomato.id)).myTaste, null)
	await patch(a, choice, { version: all.version, portions: 7 }, 409)
	const prep = await patch(a, m, { version: first.version, diners: 4, serveTime: '18:30' })
	assert.equal(prep.portions, 4)
	assert.equal(prep.suggestedStart, '2031-09-03T09:10:00.000Z')
	assert.equal(prep.items[0].note, '不放葱')
	const find = (plan: { groceries: Grocery[] }, name: string, unit: string) =>
		plan.groceries.find(row => row.name === name && row.unit === unit)!
	const tomatoes = find(prep, '番茄', '个')
	assert.equal(tomatoes.amount, 4)
	assert.equal(find(prep, '番茄', 'g').amount, 80)
	assert.equal(find(prep, '水', 'ml').amount, 550)
	assert.equal(find(prep, '水', 'ml').sources.length, 2)
	const buy = (id: string, version: number) => post(a, grocery, { version, action: 'check', id, bought: true })
	const checked = await buy(tomatoes.id, prep.version)
	const bought = await buy(find(checked, '番茄', 'g').id, checked.version)
	const more = await patch(b, choice, { version: bought.version, portions: 3 })
	assert.equal(find(more, '番茄', '个').amount, 6)
	assert.equal(find(more, '番茄', '个').needsReview, true)
	assert.equal(find(more, '鸡蛋', '个').amount, 9)
	assert.equal(find(more, '番茄', 'g').bought, true)
	assert.equal(more.progress.bought, 1)
	const water = { action: 'add', ingredient: { name: '水', unit: 'ml', amount: 20 }, version: more.version }
	await post(b, grocery, water, 409)
	const merged = await post(b, grocery, { ...water, merge: true })
	assert.equal(find(merged, '水', 'ml').amount, 670)
	const manual = await post(a, grocery, { version: merged.version, action: 'add', ingredient: { name: '醋', unit: '瓶', amount: 1 } })
	const vinegar = find(manual, '醋', '瓶').id
	const removed = await post(b, grocery, { version: manual.version, action: 'remove', id: vinegar })
	const back = await post(a, grocery, { version: removed.version, action: 'restore', id: vinegar })
	assert.equal(back.progress.total, 5)
	assert.equal((await get(a, grocery + '?view=pending')).total, 4)
	await patch(a, dishes + '/' + snack.id, { version: 1, hidden: true })
	const live = await get(b, m)
	assert.equal(live.dishCount, 2)
	assert.equal(find(live, '水', 'ml').extra, 20)
	await add(b, m, snack.id, 404)
	await post(a, m + '/submit', { version: back.version, mode: 'partner' }, 409)
	assert.deepEqual(await queued(one.id), [])
	const request = { version: live.version, mode: 'partner', message: '辛苦啦' }
	const pending = await post(a, m + '/submit', request)
	assert.equal(pending.status, 'pending')
	assert.equal((await post(a, m + '/submit', request)).id, one.id)
	assert.deepEqual(await queued(one.id), [{ user_id: pending.partnerId }])
	assert.deepEqual((await get(b, m)).actions, ['accept','decline','propose'])
	assert.equal((await get(b, orders + '?group=pending&chef=me&initiator=partner&slot=dinner')).total, 1)
	await post(b, m + '/submit', request, 409)
	await add(a, m, soup.id, 409)
	await get(c, order, 404)
	await post(c, grocery, { version: pending.version, action: 'check', id: vinegar, bought: true }, 404)
	const act = (user: string, action: string, version: number, status = 200) =>
		post(user, order + '/actions', { action, version }, status)
	await act(a, 'accept', pending.version, 403)
	await act(b, 'withdraw', pending.version, 403)
	const proposed = await post(b, order + '/actions', { version: pending.version, action: 'propose', time: '19:15' })
	assert.equal(proposed.serveTime, '18:30')
	await act(b, 'agree', proposed.version, 403)
	const agreed = await act(a, 'agree', proposed.version)
	assert.equal(agreed.serveTime, '19:15')
	const accepted = await act(b, 'accept', agreed.version)
	await act(a, 'withdraw', agreed.version, 409)
	await call(dishes + '/' + soup.id + '?version=1', 200, undefined, b, 'DELETE')
	const snapshot = await get(a, order)
	assert.equal(snapshot.dishCount, 2)
	assert.equal(find(snapshot, '水', 'ml').amount, 670)
	const purchased = await buy(vinegar, accepted.version)
	assert.equal((await get(b, order)).progress.bought, 2)
	assert.equal((await act(b, 'complete', purchased.version)).status, 'completed')
	await post(b, grocery, { action: 'check', id: vinegar, bought: false, version: purchased.version + 1 }, 409)

	const again = await create(b)
	assert.notEqual(again.id, one.id)
	const next = menus + '/' + again.id
	const nextItem = await add(b, next, tomato.id)
	await subscribe(again.id)
	const own = await post(b, next + '/submit', { version: nextItem.version, mode: 'self', privateNote: '备菜私密笔记' })
	assert.deepEqual(await queued(again.id), [])
	assert.equal(own.status, 'accepted')
	assert.equal(own.privateNote, '备菜私密笔记')
	for (const path of [next, next + '/groceries', orders, orders + '/' + again.id]) {
		assert.ok(!JSON.stringify(await get(a, path)).includes('备菜私密笔记'))
	}
	const reorder = next + '/repeat'
	await post(b, orders + '/' + again.id + '/actions', { version: own.version, action: 'complete' })
	const empty = await create(a, 'breakfast')
	const breakfast = menus + '/' + empty.id
	await post(a, reorder, { version: own.version + 1, orderId: again.id }, 409)
	await post(a, breakfast + '/repeat', { version: 1, orderId: one.id }, 404)
	assert.equal((await get(a, breakfast)).dishCount, 0)
	const copied = await post(a, breakfast + '/repeat', { version: 1, orderId: again.id })
	assert.equal(copied.dishCount, 1)
	assert.equal(copied.items[0].note, '')
	assert.ok(!JSON.stringify(copied).includes('备菜私密笔记'))
	await post(a, breakfast + '/repeat', { version: copied.version, orderId: again.id }, 409)
	const dropped = await call(breakfast + '/items/' + tomato.id + '?version=' + copied.version, 200, undefined, b, 'DELETE')
	assert.equal(dropped.payload.progress.total, 0)
	const joint = await create(a, 'lunch')
	const jointMenu = menus + '/' + joint.id
	const jointItem = await add(a, jointMenu, tomato.id)
	const invite = await post(a, jointMenu + '/submit', {
		version: jointItem.version, mode: 'together', tasks: { initiator: '切菜', partner: '炒菜' }
	})
	assert.equal((await get(b, orders + '/' + joint.id)).tasks.partner, '炒菜')
	const race = await Promise.all([[a,'withdraw'],[b,'accept']].map(([user, action]) =>
		fetch(base + orders + '/' + joint.id + '/actions', {
			method: 'POST', headers: { Authorization: 'Bearer ' + user, 'content-type': 'application/json' },
			body: JSON.stringify({ version: invite.version, action })
		})))
	assert.deepEqual(race.map(r => r.status).sort(), [200,409])
	const alt = await create(b, 'supper')
	const late = menus + '/' + alt.id
	const chosen = await add(b, late, tomato.id)
	const sent = await post(b, late + '/submit', { version: chosen.version, mode: 'partner' })
	const respond = orders + '/' + alt.id + '/actions'
	const suggestion = await post(a, respond, { action: 'propose', version: sent.version, time: '21:30' })
	const kept = await post(b, respond, { action: 'keep', version: suggestion.version })
	assert.equal(kept.serveTime, '21:00')
	assert.equal((await post(a, respond, { action: 'decline', version: kept.version })).status, 'declined')
	const last = await get(a, sync)
	const waiting = get(b, sync + '?after=' + last.revision, 404)
	await post(a, root + '/unlink', { confirm: true })
	await waiting
	await get(b, order, 404)
	await get(a, grocery, 404)
	const fresh = await pair()
	await get(b, fresh + '/menus/' + one.id, 404)
	assert.equal((await get(a, fresh + '/orders')).total, 0)
})
