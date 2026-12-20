import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setup } from './setup.ts'

test('小程序 POST 更新与 PATCH 共用版本、权限、菜谱图标和字段校验', async t => {
	const { register, call } = await setup(t)
	const a = await register('kitchen_a')
	const b = await register('kitchen_b')
	const { code, invitationId } = (await call('couples/invitations', 201, {}, a)).payload
	const { id } = (await call('couples/invitations/accept', 201, { code, invitationId }, b)).payload
	const root = 'couples/' + id
	const read = async (path: string) => (await call(path, 200, undefined, b)).payload
	const profile = (await call('users/me', 200, { nickname: '小厨', birthday: '2000-05-20' }, a)).payload
	assert.equal(profile.nickname, '小厨')
	await call('users/me', 400, { birthday: '2000-02-31' }, a)
	await call('users/me/taste', 200, { tastes: ['少糖'] }, a)
	await call('users/me/taste', 400, { tastes: ['甜'] }, a)
	const upload = { purpose: 'cover', spaceId: id, mime: 'image/jpeg', bytes: 200 }
	await call('images/uploads', 401, upload)
	await call('images/uploads', 503, upload, a)
	const categoryId = (await read(root + '/categories'))[0].id
	const revision = async () => (await read(root + '/meal-sync')).revision
	const before = await revision()
	await call(root + '/categories/' + categoryId, 200, { name: '家常菜' }, a)
	const renamed = await revision()
	assert.ok(renamed > before)
	const ingredient = { name: '香菇', unit: '克', amount: 50, icon: 'mushroom' }
	const recipe = { name: '香菇青菜', categoryId, ingredients: [ingredient] }
	const dish = (await call(root + '/dishes', 201, recipe, a)).payload
	assert.ok(await revision() > renamed)
	const path = root + '/dishes/' + dish.id
	assert.deepEqual((await read(path)).ingredients, [ingredient])
	await call(path, 400, { version: 1, ingredients: [{ ...ingredient, icon: '../file' }] }, a)
	await call(path, 200, { version: 1, minutes: 15 }, a)
	await call(path, 409, { version: 1, minutes: 10 }, b, 'PATCH')
	assert.equal((await read(path)).minutes, 15)
	const menu = (await call(root + '/menus', 200, { mealDate: '2030-01-02', slot: 'dinner' }, a)).payload
	const item = root + '/menus/' + menu.id + '/items/' + dish.id
	const added = (await call(item, 200, {}, a, 'PUT')).payload
	const updated = (await call(item, 200, { version: added.version, portions: 2 }, b)).payload
	assert.equal(updated.groceries[0].amount, 100)
	assert.equal(updated.groceries[0].icon, 'mushroom')
	const list = root + '/menus/' + menu.id + '/groceries'
	const extra = { name: '番茄', amount: 1, unit: '个', icon: 'tomato' }
	const change = { action: 'add', version: updated.version }
	await call(list, 400, { ...change, ingredient: { ...extra, icon: '../x' } }, b)
	const groceries = (await call(list, 200, { ...change, ingredient: extra }, b)).payload
	assert.equal(groceries.groceries[1].icon, 'tomato')
	const edited = (await call(list, 200, {
		action: 'edit', version: groceries.version, id: groceries.groceries[1].id,
		ingredient: { name: extra.name, amount: 2, unit: extra.unit }
	}, a)).payload
	assert.equal(edited.groceries[1].icon, 'tomato')
	await call(item, 409, { version: added.version, portions: 3 }, a)
})
