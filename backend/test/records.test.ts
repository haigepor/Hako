import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { setup } from './setup.ts'

test('共享菜单按北京日期关联，草稿发布和检索保留每条记录的菜品快照', async t => {
	const { db, call, register } = await setup(t, false, true)
	const a = await register('snapshot_a')
	const b = await register('snapshot_b')
	const get = async (path: string) => (await call(path, 200, undefined, b)).payload
	const post = async (path: string, body: object, status = 200, user = a, method = 'POST') =>
		(await call(path, status, body, user, method)).payload
	const { code, invitationId } = await post('couples/invitations', {}, 201)
	const root = 'couples/' + (await post('couples/invitations/accept', { code, invitationId }, 201, b)).id
	const records = root + '/records'
	const categoryId = (await get(root + '/categories'))[0].id
	// Isolated metadata only. Exercise the actual cover authorization checks through HTTP.
	const author = (await call('users/me', 200, undefined, a)).payload
	const image = await db.query(`INSERT INTO images(user_id,space_id,purpose,state,visibility,mime,bytes,expires_at)
		VALUES($1,$2,'cover','ready','private','image/png',55,now()) RETURNING id`, [author.userId, root.split('/')[1]])
	const cover = image.rows[0].id
	const dish = await post(root + '/dishes', { name: '莲藕汤', categoryId, coverImageIds: [cover] }, 201)
	const second = await post(root + '/dishes', { name: '蒸鱼', categoryId }, 201)
	const date = (offset: number) => new Date(Date.now() + offset * 86400000)
		.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
	const open = (offset: number) => post(root + '/menus', { mealDate: date(offset), slot: 'dinner', shared: true })
	const menu = await open(0)
	const tomorrow = await open(1)
	const add = (id: string, dishId: string) => post(root + '/menus/' + id + '/items/' + dishId,
		{ note: '本人口味' }, 200, a, 'PUT')
	const linked = (orderId: string) => ({ orderId, clientId: randomUUID(), body: '今天在家' })
	const picker = records + '/orders?orderId='
	await add(tomorrow.id, second.id)
	for (const id of [tomorrow.id, menu.id]) {
		assert.deepEqual(await get(picker + id), [])
		await post(records, linked(id), 409)
	}
	const current = await add(menu.id, dish.id)
	const available = await get(picker + menu.id)
	assert.equal(available.length, 1)
	assert.equal(available[0].id, menu.id)
	assert.ok(!JSON.stringify(available).includes('本人口味'))
	const selection = (menu: { dishes: { thumbnailUrl: string | null }[] }) =>
		menu.dishes.map(({ thumbnailUrl, ...dish }) => dish)
	const orderSelection = selection(available[0])
	const message = await post(root + '/menus/' + menu.id + '/message', { version: current.version, message: '带上水果' }, 200, b)
	const history = records + '?dishId=' + dish.id
	const draft = await post(records, { ...linked(menu.id), orderSelection, draft: true }, 201)
	const snapshot = await db.query('SELECT menu_snapshot FROM records WHERE id=$1', [draft.id])
	assert.deepEqual(snapshot.rows[0].menu_snapshot, orderSelection)
	assert.deepEqual(await get(history), { items: [], total: 0, mealCount: 0 })
	await call(root + '/menus/' + menu.id + '/items/' + dish.id + '?version=' + message.version, 200, undefined, a, 'DELETE')
	await call(root + '/dishes/' + dish.id + '?version=' + dish.version, 200, undefined, a, 'DELETE')
	assert.deepEqual(await get(picker + menu.id), [])
	const path = records + '/' + draft.id
	const published = await post(path, { version: draft.version, orderId: menu.id, draft: false })
	assert.ok(!JSON.stringify(published).includes('本人口味'))
	assert.equal(published.order.dishes[0].name, '莲藕汤')
	assert.equal(published.order.dishes[0].coverImageId, cover)
	assert.equal((await get('images/' + cover)).id, cover)
	await add(menu.id, second.id)
	const input = linked(menu.id)
	const conflict = await post(records, { ...input, orderSelection }, 409, b)
	assert.equal(conflict.error, 'menu_selection_changed')
	const refreshed = await get(picker + menu.id)
	const other = await post(records, { ...input, orderSelection: selection(refreshed[0]) }, 201, b)
	assert.equal(other.order.dishes[0].name, '蒸鱼')
	const past = await get(history)
	assert.equal(past.total, 1)
	assert.equal(past.mealCount, 1)
	assert.equal(past.items[0].order.dishes[0].name, '莲藕汤')
	assert.equal((await get(records + '?q=莲藕')).total, 1)
	assert.equal((await get(records + '/suggestions?q=莲藕'))[0].name, '莲藕汤')
	await post(path, { version: published.version, orderId: null })
	await call('images/' + cover, 404, undefined, b)
	assert.deepEqual(await get(history), { items: [], total: 0, mealCount: 0 })
	// Simulate the date rolling over in this test's isolated database.
	await db.query('UPDATE meals SET meal_date=$1 WHERE id=$2', [date(-1), menu.id])
	assert.equal((await get(picker + menu.id))[0].mealDate, date(-1))
	await post(records, linked(menu.id), 201)
	assert.equal((await get(records + '?dishId=' + second.id)).mealCount, 1)
})

test('同一顿饭的两个视角：草稿隔离、原子换图、回忆索引与权限', async t => {
	const { db, call, register, base } = await setup(t, false, true)
	const a = await register('record_a')
	const b = await register('record_b')
	const c = await register('record_outsider')
	const get = async (u: string, path: string, status = 200) => (await call(path, status, undefined, u)).payload
	const post = async (u: string, path: string, body: object, status = 200, method = 'POST') =>
		(await call(path, status, body, u, method)).payload
	const put = (u: string, path: string, body: object, status = 200) => post(u, path, body, status, 'PUT')
	const patch = (u: string, path: string, body: object, status = 200) => post(u, path, body, status, 'PATCH')
	const del = (u: string, path: string, status = 200) => call(path, status, undefined, u, 'DELETE')
	const pair = async () => {
		const { code, invitationId } = await post(a, 'couples/invitations', {}, 201)
		return 'couples/' + (await post(b, 'couples/invitations/accept', { code, invitationId }, 201)).id
	}
	const root = await pair()
	const records = root + '/records'
	const spaceId = root.split('/')[1]
	const alice = await get(a, 'users/me')
	const bob = await get(b, 'users/me')
	const categoryId = (await get(a, root + '/categories'))[0].id
	const dish = await post(a, root + '/dishes', { name: '可乐鸡翅', categoryId }, 201)
	const menu = await post(a, root + '/menus', { mealDate: '2022-11-10', slot: 'dinner' })
	const selection = await put(a, root + '/menus/' + menu.id + '/items/' + dish.id, {})
	const plan = await post(a, root + '/menus/' + menu.id + '/submit', {
		version: selection.version, mode: 'self', privateNote: '只给自己看的备菜笔记'
	})
	const clientId = randomUUID()
	await get('', records, 401)
	await get(c, records, 404)
	await post(b, records, { clientId, body: '   ', tags: ['晚餐'], orderId: plan.id }, 409)
	await post(a, root + '/orders/' + plan.id + '/actions', { action: 'complete', version: plan.version })
	await post(a, records, { clientId, body: '   ', location: '家', orderId: plan.id }, 400)
	await post(a, records, { clientId, body: '未来', occurredAt: '2099-03-01T00:00:00Z' }, 400)
	await post(a, records, { clientId, imageIds: Array.from({ length: 10 }, () => randomUUID()) }, 400)
	const orders = await get(b, records + '/orders')
	assert.equal(orders.length, 1)
	assert.equal(orders[0].dishes[0].name, '可乐鸡翅')
	assert.ok(!JSON.stringify(orders).includes('只给自己'))
	const upload = { purpose: 'record', bytes: 55, mime: 'image/png' }
	await post(a, 'images/uploads', upload, 400)
	await post(a, 'images/uploads', { ...upload, spaceId, visibility: 'public' }, 400)
	await post(c, 'images/uploads', { ...upload, spaceId }, 404)
	// Metadata-only fixtures. Physical uploads and downloads use the isolated ECS test.
	async function image(userId: string, purpose = 'record', state = 'ready') {
		const result = await db.query(`INSERT INTO images(user_id,space_id,purpose,state,visibility,mime,bytes,expires_at)
			VALUES($1,$2,$3,$4,'private','image/png',55,now()) RETURNING id`, [userId, spaceId, purpose, state])
		return result.rows[0].id as string
	}
	const x = await image(alice.userId)
	const y = await image(alice.userId)
	const z = await image(bob.userId)
	const pending = await image(alice.userId, 'record', 'pending')
	const cover = await image(alice.userId, 'cover')
	const data = {
		clientId, draft: true, body: '晚霞和鸡翅', location: '滨江公园', tags: ['晚餐','散步'],
		occurredAt: '2022-11-09T16:01:00Z', orderId: plan.id, imageIds: [x, y]
	}
	const draft = await post(a, records, data, 201)
	const path = records + '/' + draft.id
	const view = path + '/perspective'
	assert.equal((await post(a, records, data)).id, draft.id)
	assert.equal((await get(a, records + '/drafts')).total, 1)
	assert.equal((await get(b, records + '/drafts')).total, 0)
	assert.equal((await get(b, records)).total, 0)
	await get(b, path, 404)
	await get(b, 'images/' + x, 404)
	await get(b, 'images/' + x + '/content/main', 404)
	await del(a, 'images/' + x, 409)
	await put(b, view, { version: 1, body: '提前看' }, 404)
	await post(b, path, { version: 1, draft: false }, 404)
	const story = await post(a, path, { version: 1, draft: false })
	await post(a, path, { version: 1, body: '过期编辑' }, 409)
	assert.equal((await get(a, records + '/drafts')).total, 0)
	assert.equal(story.order.id, plan.id)
	assert.ok(!JSON.stringify(story).includes('只给自己'))
	assert.equal((await get(b, 'images/' + x)).id, x)
	await get(c, 'images/' + x, 404)
	await get(c, path, 404)
	await del(b, 'images/' + x, 404)
	await patch(b, path, { version: 2, body: '改别人的' }, 403)
	await patch(a, path, { version: 2, imageIds: [cover] }, 404)
	await put(a, view, { version: 2, body: '错误角色' }, 403)
	await put(b, view, { version: 2, imageIds: [x] }, 404)
	const shared = await put(b, view, { version: 2, body: '晚霞下的背影', imageIds: [z] })
	assert.equal(shared.views[0].author.userId, alice.userId)
	assert.equal(shared.views[1].mine, true)
	assert.equal((await get(a, 'images/' + z)).id, z)
	await patch(a, path, { version: 2, body: '旧版本' }, 409)
	await patch(a, path, { version: 3, body: '编辑应回滚', imageIds: [y, pending] }, 409)
	assert.deepEqual((await get(b, path)).views[0], { ...story.views[0], mine: false })
	const edit = await patch(a, path, { version: 3, imageIds: [y, x] })
	assert.equal(edit.views[0].photos[0].id, y)
	assert.equal(edit.views[1].photos[0].id, z)
	await put(b, path + '/marks', { liked: true, favorite: true })
	assert.equal((await get(a, path)).favorite, false)
	assert.equal((await get(a, path)).likeCount, 1)
	const response = { clientId: randomUUID(), body: '下次再去！' }
	const first = await post(a, path + '/replies', response)
	assert.equal((await post(a, path + '/replies', response)).id, first.id)
	assert.equal((await get(b, path)).replyCount, 1)
	assert.equal((await get(b, path + '/replies')).length, 1)
	for (const term of ['晚霞', '背影', '滨江', '可乐', '散步']) {
		assert.equal((await get(b, records + '?q=' + encodeURIComponent(term))).total, 1)
	}
	assert.equal((await get(b, records + '?tag=' + encodeURIComponent('散步'))).total, 1)
	assert.equal((await get(b, records + '?orderId=' + plan.id)).total, 1)
	const history = records + '?dishId=' + dish.id
	const more = await post(b, records, { clientId: randomUUID(), orderId: plan.id, body: '再记一笔' }, 201)
	const past = await get(a, history)
	assert.equal(past.total, 2)
	assert.equal(past.mealCount, 1)
	assert.equal((await get(b, records + '?dishId=' + randomUUID())).total, 0)
	assert.equal((await get(b, records + '?from=2022-11-10&to=2022-11-10&withOrder=true')).total, 1)
	await get(a, records + '?from=2022-11-11&to=2022-11-10', 400)
	await del(b, records + '/' + more.id + '?confirm=true&version=1')
	const calendar = records + '/calendar?month=2022-11'
	assert.deepEqual((await get(b, calendar)).days, [{ date: '2022-11-10', total: 1 }])
	assert.equal((await get(a, records + '?date=2022-11-09')).total, 0)
	const album = records + '/album?month=2022-11'
	const photos = await get(b, album)
	assert.equal(photos.total, 3)
	assert.deepEqual(photos.items.map((p: { photo: { id: string } }) => p.photo.id), [y,x,z])
	assert.equal((await get(a, album + '&favorite=true')).total, 0)
	assert.equal((await get(b, album + '&favorite=true&person=me')).total, 1)
	await put(a, root + '/anniversary', { anniversary: '2021-11-10' })
	const memories = records + '/memories?date=2024-11-10'
	const then = await get(a, memories)
	assert.equal(then.anniversary.years, 3)
	assert.equal(then.items[0].id, story.id)
	assert.equal((await get(a, records + '/memories?date=2022-11-10')).total, 0)

	const newVersion = first.version
	const races = await Promise.all(['变更一','变更二'].map(body => fetch(base + path, {
		method: 'PATCH', headers: { Authorization: 'Bearer ' + a, 'Content-Type': 'application/json' },
		body: JSON.stringify({ version: newVersion, body })
	})))
	assert.deepEqual(races.map(r => r.status).sort(), [200,409])
	const latest = await get(a, path)
	const moved = await patch(a, path, { version: latest.version, occurredAt: '2022-10-01T10:00:00+08:00', orderId: null, imageIds: [x] })
	assert.equal(moved.order, null)
	assert.deepEqual(await get(b, history), { items: [], total: 0, mealCount: 1 })
	await get(b, 'images/' + y, 404)
	assert.equal((await get(a, memories)).total, 0)
	assert.equal((await get(a, calendar)).days.length, 0)
	assert.equal((await get(a, album)).total, 0)
	const deletion = '?confirm=true&version=' + moved.version
	await del(b, path + deletion, 403)
	await del(a, path + '?version=' + moved.version, 400)
	await del(b, view + deletion)
	await get(a, 'images/' + z, 404)
	await del(a, path + deletion, 409)
	await del(a, path + '?confirm=true&version=' + (moved.version + 1))
	await get(b, path, 404)
	await get(b, 'images/' + x, 404)
	assert.equal((await get(b, root + '/orders/' + plan.id)).status, 'completed')
	const last = await post(a, records, { clientId: randomUUID(), imageIds: [x] }, 201)
	await post(b, root + '/unlink', { confirm: true })
	await get(a, records, 404)
	await get(a, 'images/' + x, 404)
	await get(b, 'images/' + x, 404)
	const fresh = await pair()
	for (const token of [a, b]) {
		for (const suffix of ['/content/main', '/content/thumbnail', '/download']) {
			await get(token, 'images/' + x + suffix, 404)
		}
		await post(token, 'images/' + x + '/complete', {}, 404)
		await del(token, 'images/' + x, 404)
	}
	await get(a, fresh + '/records/' + last.id, 404)
	assert.equal((await get(b, fresh + '/records?dishId=' + dish.id)).mealCount, 0)
	await post(a, fresh + '/records', { clientId: randomUUID(), imageIds: [x] }, 404)
	await post(a, fresh + '/records', { clientId: randomUUID(), body: '旧订单', orderId: plan.id }, 404)
	assert.equal((await get(b, fresh + '/records/album')).total, 0)
})

test('共同相册授权、实时游标、纪念日、检索及标签地点隔离', async t => {
	const { call, register, db, base } = await setup(t, false, true)
	const a = await register('journal_a')
	const b = await register('journal_b')
	const c = await register('journal_c')
	const get = async (u: string, p: string, status = 200) => (await call(p, status, undefined, u)).payload
	const send = async (u: string, p: string, data: object, method = 'POST', status = 200) =>
		(await call(p, status, data, u, method)).payload
	const del = async (u: string, p: string, status = 200) => call(p, status, undefined, u, 'DELETE')
	const invite = await send(a, 'couples/invitations', {}, 'POST', 201)
	const { id } = await send(b, 'couples/invitations/accept', { code: invite.code, invitationId: invite.invitationId }, 'POST', 201)
	const root = 'couples/' + id
	const r = root + '/records'
	const sync = r + '/sync'
	const alice = await get(a,'users/me')
	const { rows } = await db.query(`insert into images(user_id,space_id,purpose,state,visibility,mime,bytes,expires_at,duration_ms)
		values ($1,$2,'record','ready','private','image/png',55,now(),null),
			($1,$2,'record','ready','private','video/mp4',66,now(),1000) returning id`, [alice.userId, id])
	const ids = rows.map(row => row.id)
	await db.query('UPDATE images SET bytes=209715200 WHERE id=$1', [ids[1]])
	await get(c, sync, 404)
	await send(b, root + '/anniversary', { anniversary: '2020-12-01' }, 'PUT')
	const video = { purpose: 'record', spaceId: id, mime: 'video/mp4', bytes: 1024 }
	await send(b,'images/uploads',{ ...video, purpose: 'cover' },'POST',400)
	await send(b,'images/uploads',{ ...video, bytes: 209715201 },'POST',400)
	await send(b,'images/uploads',{ ...video, visibility:'public' },'POST',400)
	await send(c,'images/uploads',video,'POST',404)
	const { revision } = await get(b, sync)
	const input = { clientId: randomUUID(), body: '山顶风光', tags: ['登山'], location: '大山', imageIds: ids,
		occurredAt: '2023-12-01T06:30:00Z', draft: true }
	const draft = await send(a, r, input, 'POST', 201)
	const p = r + '/' + draft.id
	assert.equal((await get(b,sync)).revision,revision)
	assert.equal((await get(b,r+'/suggestions?q=山')).length,0)
	await send(b, r, { clientId: randomUUID(), imageIds: ids }, 'POST', 404)
	const change = get(b,sync+'?after='+revision)
	const story = await send(a,p,{ version: 1, draft: false, anniversaryDate: '2023-12-01' },'PATCH')
	assert.equal((await change).revision,revision+1)
	assert.equal((await get(b,r+'/memories?date=2023-12-01')).anniversary.recordId,story.id)
	await send(b,r,{ ...input, draft: false, clientId: randomUUID(), anniversaryDate: '2023-12-01' },'POST',409)
	await send(b,r,{ clientId: randomUUID(), body: '时间不符', anniversaryDate:'2023-11-01' },'POST',400)
	assert.equal((await get(b,r+'/suggestions?q=山')).length,3)
	assert.equal((await get(b,r+'/tags?q=登')).at(0).uses,1)
	assert.equal((await get(b,r+'/places?q=山')).at(0).name,'大山')
	for (const path of [r+'/tags',r+'/places']) {
		const entry = await send(a,path,{ name:'橙子' },'POST',201)
		await send(a,path,{ name:'橙子' },'POST',409)
		await get(c,path,404)
		await send(c,path+'/'+entry.id,{ name:'空' },'PATCH',404)
		await send(b,path+'/'+entry.id,{ name:'橘子' },'PATCH')
		assert.equal((await get(a,path+'?q=橘')).at(0).id,entry.id)
		await del(b,path+'/'+entry.id)
		assert.equal((await get(a,path+'?q=橘')).length,0)
	}
	await send(b,p+'/marks',{favorite:true},'PUT')
	assert.equal((await get(b,r+'/album?favorite=true&media=video&person=partner')).total,1)
	assert.equal((await get(a,r+'/album?media=image')).total,1)
	assert.equal((await get(a,r+'?media=video')).total,1)
	assert.equal((await get(a,r+'?media=text')).total,0)
	const before = await get(b,sync)
	const response = { clientId: randomUUID(), body: '好运' }
	const first = await send(b,p+'/replies',response)
	assert.equal(first.version,story.version)
	await send(b,p+'/replies',response)
	assert.equal((await get(a,sync)).revision,before.revision+1)
	const edit = await send(a,p,{ version: story.version, body:'一起去' },'PATCH')
	assert.equal(edit.replyCount,1)
	// Different actors, same snapshot: only the winner may advance the version.
	const requests = [[a,p,'PATCH'], [b,p+'/perspective','PUT']]
	const attempts = await Promise.all(requests.map(([token,path,method]) => fetch(base + path, {
		method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
		body: JSON.stringify({ version: edit.version, body: '两个人的故事' })
	})))
	assert.deepEqual(attempts.map(result => result.status).sort(), [200,409])
	const loser = attempts.findIndex(result => result.status === 409)
	for (const result of attempts) await result.body?.cancel()
	const [token,path,method] = requests[loser]
	const latest = await get(token,p)
	const merged = await send(token,path,{ version: latest.version, body:'一起登山' },method)
	assert.equal(merged.views.length,2)
	assert.equal(merged.replyCount,1)
	const shared = await send(b,r,{ clientId: randomUUID(), imageIds:ids },'POST',201)
	assert.equal(shared.views[0].photos[0].uploaderId,alice.userId)
	const pending = await send(b,r,{ clientId: randomUUID(), draft:true, imageIds:ids },'POST',201)
	const bob = await get(b,'users/me')
	const own = (await db.query(`insert into images(user_id,space_id,purpose,state,visibility,mime,bytes,expires_at)
		values ($1,$2,'record','ready','private','image/png',55,now()),
			($1,$2,'record','ready','private','image/png',66,now()) returning id`, [bob.userId, id])).rows
	const mixed = await send(b,r,{ clientId: randomUUID(), draft:true,
		imageIds:[ids[0],own[0].id,ids[1],own[1].id] },'POST',201)
	await del(a,p+'?version='+merged.version+'&confirm=true')
	assert.equal((await get(b,'images/'+ids[0])).id,ids[0])
	assert.equal((await get(a,r+'/memories?date=2023-12-01')).anniversary.recordId,null)
	await del(b,r+'/'+shared.id+'?version=1&confirm=true')
	await get(b,'images/'+ids[0],404)
	for (const suffix of ['/content/main', '/content/thumbnail', '/download']) {
		await get(b,'images/'+ids[1]+suffix,404)
	}
	const stale = await get(b,r+'/'+pending.id)
	assert.equal(stale.views[0].photos.length,0)
	await send(b,r+'/'+pending.id,{ version: 1, draft:false },'PATCH',409)
	// Publish without re-sending IDs after the partner withdrew the first and third files.
	const restored = await get(b,r+'/'+mixed.id)
	assert.equal(restored.version, mixed.version + 1)
	const published = await send(b,r+'/'+mixed.id,{ version: restored.version, draft:false })
	for (const [position, file] of own.entries()) {
		const page = await get(a,r+'/album?limit=1&offset='+position+'&person=partner')
		assert.equal(page.total,2)
		assert.equal(page.items[0].position,position)
		assert.equal(page.items[0].photo.id,file.id)
		assert.equal(published.views[0].photos[position].id,file.id)
	}
	const revoke = get(a,sync+'?after='+(await get(a,sync)).revision,404)
	await send(b,root+'/unlink',{confirm:true})
	await revoke
})
