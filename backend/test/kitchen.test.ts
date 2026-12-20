import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setup } from './setup.ts'

test('生日、口味和双人厨房：授权、并发编辑、图片绑定与解除隔离', async t => {
	const { register, call, db, base } = await setup(t, false, true)
	const a = await register('cook_a')
	const b = await register('cook_b')
	const c = await register('cook_c')
	const get = async (path: string, token: string, status = 200) => (await call(path, status, undefined, token)).payload
	const patch = async (path: string, token: string, data: object, status = 200) =>
		(await call(path, status, data, token, 'PATCH')).payload
	const del = (path: string, token: string, status = 200) => call(path, status, undefined, token, 'DELETE')
	const first = await get('users/me', a)
	const second = await get('users/me', b)
	assert.equal(first.birthday, null)
	await patch('users/me', a, { birthday: '2023-02-29' }, 400)
	await patch('users/me', a, { birthday: '9999-01-01', nickname: 'future' }, 400)
	assert.equal((await get('users/me', a)).nickname, first.nickname)
	await patch('users/me', a, { birthday: '2000-02-29' })
	assert.equal((await patch('users/me', a, { bio: '周末' })).birthday, '2000-02-29')
	assert.equal((await patch('users/me', a, { birthday: null })).bio, '周末')
	const taste = 'users/me/taste'
	const empty = { tastes: [], customTags: [], avoid: [], preference: null }
	assert.deepEqual(await get(taste, b), empty)
	await patch(taste, a, { customTags: ['少糖'] }, 400)
	await patch(taste, a, { avoid: ['香菜', ' 香菜'] }, 400)
	await patch(taste, a, { userId: second.userId, tastes: [] }, 400)
	const prefs = { tastes: ['少油'], customTags: ['酸甜'], avoid: ['蒜'], preference: '多汤' }
	assert.deepEqual(await patch(taste, a, prefs), prefs)
	const pair = async () => {
		const { code, invitationId } = (await call('couples/invitations', 201, {}, a)).payload
		return (await call('couples/invitations/accept', 201, { code, invitationId }, b)).payload.id
	}
	const space = await pair()
	const root = 'couples/' + space
	const partner = root + '/partner/taste'
	const categories = root + '/categories'
	const dishes = root + '/dishes'
	await get(partner, c, 404)
	await get(partner, b, 403)
	await call(root + '/settings', 200, { shareTaste: true }, a)
	await get(partner, a, 403)
	assert.deepEqual(await get(partner, b), prefs)
	await patch(taste, a, { customTags: [], avoid: ['洋葱'] })
	assert.deepEqual(await get(partner, b), { ...prefs, customTags: [], avoid: ['洋葱'] })
	await call(root + '/settings', 200, { shareTaste: false }, a)
	await get(partner, b, 403)
	await call(root + '/settings', 200, { shareTaste: true }, a)
	assert.deepEqual((await get(categories, b)).map((item: { name: string }) => item.name), ['荤菜','素菜','汤羹','主食'])
	await get(categories, c, 404)
	await call(categories, 409, { name: '荤菜' }, a)
	const categoryId = (await call(categories, 201, { name: '晚餐' }, a)).payload.id
	const recipe = { name: '鸡翅', categoryId, sourceRecipeId: 'dg-3358540', ingredients: [{ name: '可乐', amount: 330.5, unit: 'ml' }], flavor: '咸甜' }
	await call(dishes, 404, recipe, c)
	await call(dishes, 400, { ...recipe, sourceRecipeId: 'https://example.org/not-an-id' }, a)
	await call(dishes, 400, { ...recipe, ingredients: [{ name: '盐', amount: 0, unit: 'g' }] }, a)
	await call('images/uploads', 404, { spaceId: space, purpose: 'cover', bytes: 32, mime: 'image/png' }, c)
	await call('images/uploads', 400, { spaceId: space, purpose: 'cover', visibility: 'public', bytes: 32, mime: 'image/png' }, a)
	// Metadata fixtures only: no OSS reads or writes in this local access-control test.
	async function image(user: string, purpose = 'cover', scope: string | null = space, state = 'ready') {
		const { rows } = await db.query(`INSERT INTO images (user_id,purpose,space_id,visibility,state,mime,bytes,expires_at)
			VALUES ($1,$2,$3,'private',$4,'image/png',99,now()) RETURNING id`, [user, purpose, scope, state])
		return rows[0].id as string
	}
	const cover = await image(first.userId)
	const other = await image(second.userId)
	const step = await image(first.userId, 'step')
	const personal = await image(first.userId, 'cover', null)
	const pending = await image(first.userId, 'cover', space, 'pending')
	const photo = 'images/' + cover
	await get(photo, b, 404)
	await call(dishes, 404, { ...recipe, coverImageIds: [personal] }, a)
	await call(dishes, 409, { ...recipe, coverImageIds: [pending] }, a)
	await call(dishes, 404, { ...recipe, coverImageIds: [other] }, a)
	await call(dishes, 400, { ...recipe, coverImageIds: [step] }, a)
	assert.equal((await get(dishes, b)).total, 0)
	const saved = (await call(dishes, 201, { ...recipe, coverImageIds: [cover], steps: [{ text: '下锅', imageId: step }] }, a)).payload
	assert.equal(saved.gallery[0].id, cover)
	assert.equal(saved.steps[0].image.id, step)
	assert.equal(saved.favorite, false)
	const path = dishes + '/' + saved.id
	assert.equal((await get(path, b)).sourceRecipeId, recipe.sourceRecipeId)
	assert.equal((await get(dishes, b)).items[0].sourceRecipeId, recipe.sourceRecipeId)
	await get(path, c, 404)
	await get(photo, c, 404)
	await get(photo + '/content/main', c, 404)
	assert.equal((await get(photo, b)).id, cover)
	await call(photo + '/complete', 404, {}, b)
	await del(photo, b, 404)
	await del(photo, a, 409)
	await del(categories + '/' + categoryId, a, 409)
	await call(dishes, 409, recipe, a)
	await patch(categories + '/' + categoryId, b, { name: '下饭菜' })
	assert.equal((await get(path, a)).category, '下饭菜')
	await patch(categories + '/' + categoryId, a, { name:'临时分类', expectedName:'晚餐' }, 409)
	await del(categories + '/' + categoryId + '?expectedName=' + encodeURIComponent('晚餐'), a, 409)
	for (const term of ['翅','可乐','咸甜']) {
		const result = await get(dishes + '?q=' + encodeURIComponent(term), b)
		assert.equal(result.total, 1)
		assert.equal(result.items[0].cover.id, cover)
	}
	await call(path + '/favorite', 200, { favorite: true }, b, 'PUT')
	assert.equal((await get(dishes + '?favorite=true', b)).total, 1)
	assert.equal((await get(dishes + '?favorite=true', a)).total, 0)
	await patch(path, b, { version: 1, name: '失败', coverImageIds: [personal] }, 404)
	assert.equal((await get(path, a)).name, '鸡翅')
	const updated = await patch(path, b, { version: 1, hidden: true, coverImageIds: [other, cover] })
	assert.equal(updated.gallery[0].id, other)
	assert.equal(updated.steps[0].image.id, step)
	assert.equal((await get(dishes, b)).total, 0)
	assert.equal((await get(dishes + '?view=hidden', a)).total, 1)
	await del(path + '?version=1', a, 409)
	await patch(path, a, { version: 1, name: '冲突' }, 409)
	const replaced = await patch(path, b, { version: 2, hidden: false, coverImageIds: [other], steps: [] })
	assert.equal(replaced.gallery.length, 1)
	await get(photo, b, 404)
	await get('images/' + step, b, 404)
	await get(photo, a)
	const edits = await Promise.all([a, b].map((token, i) => fetch(base + path, {
		method: 'PATCH', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
		body: JSON.stringify({ version: 3, minutes: 20 + i })
	})))
	assert.deepEqual(edits.map(res => res.status).sort(), [200, 409])
	assert.equal((await get(path, a)).version, 4)
	const temp = (await call(dishes, 201, { name: '测试', categoryId, coverImageIds: [cover] }, a)).payload
	await del(dishes + '/' + temp.id + '?version=1', b)
	await get(photo, b, 404)
	await get(dishes + '/' + temp.id, a, 404)
	await call(root + '/unlink', 200, { confirm: true }, b)
	await get(partner, b, 404)
	await get(dishes, a, 404)
	await get('images/' + other, a, 404)
	await get('images/' + other, b, 404)
	const fresh = 'couples/' + await pair()
	await get(fresh + '/partner/taste', b, 403)
	await get(fresh + '/dishes/' + saved.id, a, 404)
	assert.equal((await get(fresh + '/dishes', b)).total, 0)
	await call(fresh + '/dishes', 404, recipe, a)
	const nextId = (await get(fresh + '/categories', b))[0].id
	await call(fresh + '/dishes', 404, { ...recipe, categoryId: nextId, coverImageIds: [other] }, b)
	await call(fresh + '/dishes', 201, { ...recipe, categoryId: nextId }, b)
	assert.equal((await get(fresh + '/dishes?favorite=false', b)).items[0].cover, null)
	assert.deepEqual((await get(taste, a)).avoid, ['洋葱'])
})

test('分类合并以双方确认时的全部菜品为准，过期或越权时不迁移任何一道菜', async t => {
	const { register, call } = await setup(t)
	const a = await register('sort_a')
	const b = await register('sort_b')
	const outsider = await register('sort_c')
	const { code, invitationId } = (await call('couples/invitations', 201, {}, a)).payload
	const { id } = (await call('couples/invitations/accept', 201, { code, invitationId }, b)).payload
	const categories = 'couples/' + id + '/categories'
	const dishes = 'couples/' + id + '/dishes'
	const [source, target] = (await call(categories, 200, undefined, a)).payload
	const path = categories + '/' + source.id + '/merge'
	const first = (await call(dishes, 201, { name:'鸡翅', categoryId:source.id }, a)).payload
	const other = (await call(dishes, 201, { name:'牛肉', categoryId:source.id, hidden:true }, a)).payload
	const input = {
		expectedName:source.name, targetName:target.name, targetId:target.id,
		dishes:[first,other].map(row => ({ id:row.id, version:row.version }))
	}
	await call(path, 404, input, outsider)
	await call(path, 409, { ...input, dishes:input.dishes.slice(0,1) }, a)
	await call(path, 409, { ...input, targetName:'已改名' }, a)
	const updated = await call(dishes + '/' + other.id, 200, { version:other.version, minutes:20 }, b)
	assert.equal((await call(path, 409, input, a)).payload.error, 'category_changed')
	const before = (await call(dishes + '/' + first.id, 200, undefined, b)).payload
	assert.equal(before.category, source.name)
	assert.equal(before.version, first.version)
	input.dishes[1].version = updated.payload.version
	await call(path, 200, input, a)
	const list = (await call(dishes + '?view=all', 200, undefined, b)).payload.items
	assert.equal(list.length, 2)
	for (const row of list) {
		assert.equal(row.category, target.name)
		assert.equal(row.hidden, row.id === other.id)
		assert.equal(row.version, (row.id === first.id ? first.version : updated.payload.version) + 1)
	}
	await call(path, 404, input, a)
})
