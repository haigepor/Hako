import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { setup } from './setup.ts'

const current = 'couples/current'
const issue = 'couples/invitations'
const preview = issue + '/preview'
const accept = issue + '/accept'

test('双人空间：两人配对、共享纪念日、私有设置、解除后重新配对及旧接口隔离', async t => {
	const { call, db, register } = await setup(t)
	const a = await register('couple_a')
	const b = await register('couple_b')
	const c = await register('outsider')
	const me = async (token: string) => (await call('users/me', 200, undefined, token)).payload
	const alice = await me(a)
	const bob = await me(b)
	const outsider = await me(c)
	await db.query('UPDATE "user" SET role=$1 WHERE id=$2', ['admin', outsider.userId])
	await call('ready', 200)
	const docs = (await call('docs/openapi.json', 200)).payload
	assert.ok(docs.paths['/api/couples/invitations/accept'].post)
	await call(current, 401)
	await call(issue, 401, {})
	assert.equal((await call(current, 200, undefined, a)).payload.space, null)
	const family = (await call('families', 201, { name: '普通家庭' }, a)).payload
	await call('couples/' + family.id, 404, undefined, a)
	await call('couples/' + family.id + '/unlink', 404, { confirm: true }, a)
	const { code, invitationId, expiresAt } = (await call(issue, 201, {}, a)).payload
	assert.match(code, /^[0-9]{6}$/)
	assert.ok(Math.abs(Date.parse(expiresAt) - Date.now() - 86400000) < 10000)
	const other = (await call(issue, 201, {}, b)).payload
	await call(accept, 409, { code, invitationId }, a)
	await call(preview, 409, { code }, a)
	await call(preview, 400, { code: Number(code) }, b)
	const card = (await call(preview, 200, { code }, b)).payload
	assert.deepEqual(card, { invitationId, expiresAt, inviter: { nickname: alice.nickname, avatarUrl: null } })
	await call(accept, 404, { code, invitationId: randomUUID() }, b)
	await call(accept, 400, { code, invitationId, userId: outsider.userId }, b)
	const space = (await call(accept, 201, { code, invitationId }, b)).payload
	assert.equal(space.partner.userId, alice.userId)
	assert.equal(space.anniversary, null)
	assert.equal(space.daysTogether, null)
	const path = 'couples/' + space.id
	const legacy = 'families/' + space.id
	const revisions = async () => Promise.all(['records/sync', 'meal-sync'].map(async route =>
		(await call(path + '/' + route, 200, undefined, b)).payload.revision))
	const original = await revisions()
	await call('users/me', 200, { nickname: '小满' }, a)
	const before = original.map(n => n + 1)
	assert.deepEqual(await revisions(), before)
	assert.equal((await call(current, 200, undefined, b)).payload.space.partner.nickname, '小满')
	await call('users/me', 200, { nickname: ' 小满 ' }, a)
	assert.deepEqual(await revisions(), before)
	const { rows: [avatar] } = await db.query(`INSERT INTO images (user_id,purpose,visibility,mime,bytes,state,expires_at)
		VALUES ($1,'avatar','public','image/png',200,'ready',now()) RETURNING id`, [alice.userId])
	await call('users/me', 400, { avatarImageId: avatar.id, birthday: '2099-01-01' }, a)
	assert.deepEqual(await revisions(), before)
	const updated = (await call('users/me', 200, { avatarImageId: avatar.id, nickname: alice.nickname }, a)).payload
	assert.equal((await call(current, 200, undefined, b)).payload.space.partner.nickname, alice.nickname)
	assert.equal((await call(current, 200, undefined, b)).payload.space.partner.avatarUrl, updated.avatarUrl)
	const after = before.map(n => n + 1)
	assert.deepEqual(await revisions(), after)
	await call('users/me', 200, { avatarImageId: avatar.id, bio: '喜欢做饭' }, a)
	assert.deepEqual(await revisions(), after)
	await call('users/me', 200, { avatarImageId: null }, a)
	assert.deepEqual(await revisions(), after.map(n => n + 1))
	assert.equal((await call(current, 200, undefined, a)).payload.space.partner.userId, bob.userId)
	assert.deepEqual((await call('families', 200, undefined, a)).payload, [family])
	await call(legacy + '/members', 404, undefined, a)
	await call(legacy, 404, { name: '不允许修改' }, a, 'PATCH')
	await call(preview, 404, { code: other.code }, c)
	await call(accept, 404, { code, invitationId }, c)
	await call(issue, 409, {}, a)
	const inviteC = (await call(issue, 201, {}, c)).payload
	await call(accept, 409, { code: inviteC.code, invitationId: inviteC.invitationId }, b)
	await call(path, 404, undefined, c)
	await call(path + '/settings', 404, { notifyMenu: false }, c)
	await call(path + '/anniversary', 404, { anniversary: '2020-02-29' }, c, 'PUT')
	await call(path + '/unlink', 404, { confirm: true }, c)
	await call(path + '/settings', 400, { partnerAlias: '  ' }, a)
	await call(path + '/settings', 400, { userId: bob.userId, shareTaste: true }, a)
	const settings = { partnerAlias: '小满', shareTaste: true, notifyMenu: false }
	assert.deepEqual((await call(path + '/settings', 200, settings, a)).payload.settings, settings)
	assert.deepEqual((await call(path, 200, undefined, b)).payload.settings, {
		partnerAlias: null, notifyMenu: true, shareTaste: false
	})
	await call(path + '/settings', 200, { partnerAlias: '阿屿' }, b)
	assert.deepEqual((await call(path, 200, undefined, a)).payload.settings, settings)
	await call(path + '/anniversary', 400, { anniversary: '2025-02-29' }, a, 'PUT')
	await call(path + '/anniversary', 400, { anniversary: '9999-01-01' }, a, 'PUT')
	const { rows: [{ today }] } = await db.query("SELECT (now() AT TIME ZONE 'Asia/Shanghai')::date::text AS today")
	await call(path + '/anniversary', 200, { anniversary: today }, b, 'PUT')
	const shared = (await call(path, 200, undefined, a)).payload
	assert.equal(shared.anniversary, today)
	assert.equal(shared.daysTogether, 1)
	await call(path + '/anniversary', 200, { anniversary: null }, a, 'PUT')
	assert.equal((await call(path, 200, undefined, b)).payload.daysTogether, null)
	await call(path + '/anniversary', 200, { anniversary: '2020-02-29' }, a, 'PUT')
	await call(path + '/unlink', 400, { confirm: false }, b)
	await call(path + '/unlink', 200, { confirm: true }, b)
	for (const token of [a, b]) {
		assert.equal((await call(current, 200, undefined, token)).payload.space, null)
		await call(path, 404, undefined, token)
		await call(path + '/settings', 404, { partnerAlias: null }, token)
		await call(legacy + '/members', 404, undefined, token)
	}
	const archived = await db.query(`SELECT m.user_id FROM family_members m JOIN families f ON m.family_id=f.id
		WHERE f.id=$1 AND f.archived_at IS NOT NULL AND m.ended_at IS NOT NULL AND f.anniversary='2020-02-29'`, [space.id])
	assert.equal(archived.rowCount, 2)
	const fresh = (await call(accept, 201, { code: inviteC.code, invitationId: inviteC.invitationId }, a)).payload
	assert.notEqual(fresh.id, space.id)
	assert.equal(fresh.partner.userId, outsider.userId)
	assert.equal(fresh.anniversary, null)
	assert.equal(fresh.settings.partnerAlias, null)
	await call('couples/' + fresh.id, 404, undefined, b)
	await call(path, 404, undefined, c)
	await call(path + '/unlink', 404, { confirm: true }, a)
	assert.equal((await call(current, 200, undefined, a)).payload.space.id, fresh.id)
	await call('couples/' + fresh.id + '/unlink', 200, { confirm: true }, c)
})

test('邀请码：换码、撤销、过期、错误频率限制和并发接收', async t => {
	const { call, db, register, base } = await setup(t)
	const a = await register('invite_a')
	const b = await register('invite_b')
	const c = await register('invite_c')
	const create = async (token: string) => (await call(issue, 201, {}, token)).payload
	const first = await create(a)
	const second = await create(a)
	assert.notEqual(first.code, second.code)
	await call(preview, 404, { code: first.code }, b)
	await call(issue + '/' + second.invitationId, 404, undefined, b, 'DELETE')
	await call(issue + '/' + second.invitationId, 200, undefined, a, 'DELETE')
	await call(preview, 404, { code: second.code }, b)
	const expired = await create(a)
	await db.query('UPDATE family_invitations SET expires_at=now() WHERE id=$1', [expired.invitationId])
	await call(accept, 404, { code: expired.code, invitationId: expired.invitationId }, b)
	const { code, invitationId } = await create(a)
	const expiredId = { code, invitationId: expired.invitationId }
	for (let i = 0; i < 7; i++) await call(accept, 404, expiredId, b)
	await call(preview, 429, { code }, b)
	await db.query("UPDATE invitation_limits SET until_at=now()-interval '1 second'")
	const results = await Promise.all([b, c].map(token => fetch(base + accept, {
		method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
		body: JSON.stringify({ code, invitationId })
	})))
	assert.equal(results.filter(res => res.status === 201).length, 1)
	assert.ok(results.some(res => res.status === 404 || res.status === 409))
	const winner = results[0].status === 201 ? b : c
	const loser = winner === b ? c : b
	const id = (await call(current, 200, undefined, a)).payload.space.id
	assert.equal((await call(current, 200, undefined, winner)).payload.space.id, id)
	assert.equal((await call(current, 200, undefined, loser)).payload.space, null)
	assert.equal((await db.query('SELECT * FROM families')).rowCount, 1)
	assert.equal((await db.query('SELECT * FROM family_members')).rowCount, 2)
	assert.equal((await db.query('SELECT * FROM family_invitations')).rowCount, 0)
})
