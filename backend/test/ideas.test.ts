import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setup } from './setup.ts'

test('灵感：公开与审阅隔离、个人收藏、双人状态、并发完成及日常权限', async t => {
	const { call, db, register, base } = await setup(t)
	const a = await register('ideas_a')
	const b = await register('ideas_b')
	const outsider = await register('ideas_c')
	const get = async (path: string, token?: string) => (await call(path, 200, undefined, token)).payload
	const { code, invitationId } = (await call('couples/invitations', 201, {}, a)).payload
	const { id } = (await call('couples/invitations/accept', 201, { code, invitationId }, b)).payload
	const query = '?spaceId=' + id
	const space = 'couples/' + id
	const path = 'ideas/walk'
	const update = async (version: number, data: object, token = a, status = 200) =>
		(await call(space + '/' + path, status, { version, ...data }, token)).payload

	const detail = { items: ['水', '纸巾'], body: '去湖边', budgetMaxCents: 5000, commentCount: 0, reportedComments: 0 }
	await db.query(`INSERT INTO ideas(id,kind,status,title,category,tags,duration_max,features,images,detail,provenance,weight)
		SELECT id, kind, status, '散步', '户外活动', '["户外","周末"]', 30, '{"weather":["晴"]}',
			'[{"src":"images/walk.webp","width":480,"height":640}]', $1, '{}', weight
		FROM (VALUES ('walk','original','published',10), ('bench','original','published',5),
			('xhs-111111111111111111111111','note','local_review',0)) AS sample(id,kind,status,weight)`, [detail])
	await call('ready', 200)
	await call('ideas?limit=41', 400)
	await call('ideas?kind=note&review=true', 400)
	await call('ideas/xhs-111111111111111111111111', 404)
	await call('ideas/xhs-111111111111111111111111/comments', 404)
	await call('ideas/media/xhs-111111111111111111111111/0', 404)
	await call('ideas/xhs-111111111111111111111111/favorite', 404, { value: true }, a, 'PUT')
	const filter = 'ideas?limit=1&minutes=30&budget=50&weather=晴&category=周末&q=湖边'
	const first = await get(filter)
	assert.equal(first.total, 2)
	assert.equal(first.items[0].cover.src, '/api/ideas/media/walk/0')
	assert.equal(first.items[0].id, 'walk')
	const second = await get(filter + '&offset=' + first.next)
	assert.equal(second.items[0].id, 'bench')
	assert.equal(second.next, null)
	assert.equal((await get(filter + '&offset=2')).total, 2)
	assert.equal((await get('ideas?seed=123&budget=49')).total, 0)
	assert.equal((await get(path)).related[0].id, 'bench')
	await call(path + query, 401)
	await call(path + query, 404, undefined, outsider)
	await call(path + '/favorite', 401, { value: true }, undefined, 'PUT')
	for (let i = 0; i < 2; i++) await call(path + '/favorite', 200, { value: true }, a, 'PUT')
	assert.equal((await get('ideas?state=favorite', a)).total, 1)
	assert.equal((await get(path + query, b)).favorite, false)
	assert.equal((await get(path + query, b)).partner, false)
	await update(0, { action: 'want', value: true }, outsider, 404)
	await update(0, { action: 'want', value: true })
	assert.equal((await get(path + query, b)).partner, true)
	assert.equal((await get(path, a)).mine, false)
	await update(0, { action: 'want', value: true }, b, 409)
	const both = await update(1, { action: 'want', value: true }, b)
	assert.ok(both.mine && both.partner && !both.favorite)
	assert.equal((await get('ideas' + query + '&state=both', a)).total, 1)
	await update(2, { action: 'check', index: 2, value: true }, a, 400)
	assert.deepEqual((await update(2, { action: 'check', index: 1, value: true })).checked, [1])
	const plan = { date: '', time: '', place: '湖边', note: '' }
	await update(3, { action: 'plan', plan: { ...plan, date: '2026-02-30' } }, b, 400)
	await update(3, { action: 'plan', plan }, b)
	assert.deepEqual((await get(path + query, a)).plan, plan)
	const completed = await Promise.all([a, b].map(token => fetch(base + space + '/' + path, {
		method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
		body: JSON.stringify({ version: 4, action: 'complete' })
	})))
	assert.deepEqual(completed.map(response => response.status).sort(), [200, 409])
	const finished = await get(path + query, a)
	assert.equal(finished.done, 1)
	assert.deepEqual(finished.checked, [])
	assert.equal(finished.plan, null)
	assert.ok(!finished.mine && !finished.partner && finished.favorite)
	const record = async (draft: boolean) => (await call(space + '/records', 201,
		{ clientId: randomUUID(), body: '一起吹风', draft }, b)).payload
	const link = { action: 'link', completionId: finished.history[0].id }
	await update(5, { ...link, recordId: (await record(true)).id }, a, 404)
	const story = await record(false)
	const linked = await update(5, { ...link, recordId: story.id })
	assert.equal(linked.history[0].recordId, story.id)
	await call(space + '/records/' + story.id + '?confirm=true&version=' + story.version, 200, undefined, b, 'DELETE')
	const again = await update(6, { action: 'complete' })
	assert.equal(again.history.length, 2)
	assert.equal(again.history[1].recordId, null)
	assert.equal((await get(path)).done, 0)
	await call(space + '/unlink', 200, { confirm: true }, a)
	await call(path + query, 404, undefined, b)
	await update(7, { action: 'complete' }, a, 404)
	assert.equal((await get(path, a)).favorite, true)
})
