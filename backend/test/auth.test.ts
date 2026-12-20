import { test } from 'node:test'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { setup } from './setup.ts'

test('账号、邮箱验证、并发消费、撤权和会话吊销', { timeout: 30000 }, async t => {
	const { db, call, email, password, secret, otp, env, base } = await setup(t)
	await call('health', 200)
	await call('health', 405, {})
	await call('ready', 200)
	const docs = (await call('docs/openapi.json', 200)).payload
	assert.ok(docs.paths['/api/ready']?.get)
	assert.ok(docs.paths['/api/users/me']?.patch)
	assert.ok(docs.paths['/api/families/{familyId}/members']?.get)
	assert.ok(docs.paths['/api/auth/wechat/login']?.post)
	assert.ok(docs.paths['/api/auth/sign-up/email'].post.requestBody.content['application/json'].schema.required.includes('username'))
	assert.ok(!docs.paths['/api/auth/admin/impersonate-user'])
	const bindSchema = docs.paths['/api/auth/email-otp/change-email'].post.requestBody.content['application/json'].schema
	assert.deepEqual(bindSchema.required.sort(), ['newEmail', 'otp', 'password', 'username'])
	await call('auth/open-api/generate-schema', 404)
	await call('auth/wechat/login', 503, {code:'test'})
	await call('auth/wechat/login', 400, {openid:'client-supplied'})
	await call('auth/wechat/bind', 401, {code:'test'})
	const signup = { username: 'test_user', name: '用户', email, password }
	await call('auth/sign-up/email', 400, { ...signup, role: 'admin' })
	await call('auth/sign-up/email', 200, signup)
	const code = otp()
	await call('auth/email-otp/send-verification-otp',429,{email,type:'sign-in'})
	await call('auth/sign-in/username',403,{username: signup.username,password})
	await call('auth/sign-in/email-otp',400,{email,otp:code})
	await call('auth/email-otp/verify-email',200,{email,otp:code})
	await call('auth/email-otp/verify-email',400,{email,otp:code})
	const {token} = await call('auth/sign-in/username',200,{ username: 'TEST_USER', password })
	assert.ok(token)
	const {user} = (await call('auth/get-session',200,undefined,token)).payload
	assert.equal(user.role, 'member')
	await call('auth/admin/list-users',403,undefined,token)
	await call('auth/admin/set-role',403,{userId:user.id,role:'operator'},token)
	await call('auth/sign-in/email',401,{email,password:secret()})
	const second = await call('auth/sign-in/email',200,{email,password})
	await call('auth/sign-out',200,{},second.token)
	assert.equal((await call('auth/get-session',200,undefined,second.token)).payload,null)
	await db.query('TRUNCATE mail_limits')
	await call('auth/email-otp/send-verification-otp',200,{email,type:'sign-in'})
	const attempts = await Promise.all([1,2].map(() => fetch(base+'auth/sign-in/email-otp', {
		method:'POST', headers:{Origin:env.BETTER_AUTH_URL,'Content-Type':'application/json'}, body:JSON.stringify({email,otp:otp()})
	})))
	assert.deepEqual(attempts.map(r=>r.status).sort(), [200,400])
	await db.query('TRUNCATE mail_limits')
	await call('auth/email-otp/request-password-reset',200,{email})
	const next = secret()
	await call('auth/email-otp/reset-password',200,{email,otp:otp(),password:next})
	assert.equal((await call('auth/get-session',200,undefined,token)).payload,null)
	await call('auth/sign-in/email',401,{email,password})
	const current = await call('auth/sign-in/username',200,{username: signup.username,password:next})
	await db.query(`UPDATE "user" SET role='admin' WHERE id=$1`,[user.id])
	await call('auth/admin/list-users',200,undefined,current.token)
	await call('auth/admin/set-role',403,{userId:user.id,role:'member'},current.token)
	await call('auth/admin/impersonate-user',404,{userId:user.id},current.token)
	const another = { ...signup, username: 'second_user', email: 'second@example.org' }
	await call('auth/sign-up/email', 200, another)
	await call('auth/email-otp/verify-email',200,{email:another.email,otp:otp()})
	const mobile = await fetch(base+'auth/sign-in/email', {
		method: 'POST',
		headers: {'Content-Type':'application/json', Referer: 'https://servicewechat.com/wxTest/1/page-frame.html', 'X-Real-IP':'192.0.2.24'},
		body: JSON.stringify({email:another.email,password})
	})
	assert.equal(mobile.status,200)
	const signed = mobile.headers.get('set-auth-token')
	assert.ok(signed)
	assert.ok(mobile.headers.getSetCookie().some(cookie => cookie.includes('session_token=')))
	const userId = (await call('auth/get-session',200,undefined,signed)).payload.user.id
	await call('auth/wechat/bind',503,{code:'test'},signed)
	await call('auth/admin/set-role',200,{userId,role:'operator'},current.token)
	assert.equal((await call('auth/get-session',200,undefined,signed)).payload.user.role,'operator')
	await call('auth/admin/list-users',403,undefined,signed)
	await call('auth/admin/ban-user',200,{userId},current.token)
	assert.equal((await call('auth/get-session',200,undefined,signed)).payload,null)
	await call('users/me', 401, undefined, signed)
})

test('资料局部更新、身份隔离、家庭成员权限与事务', { timeout: 30000 }, async t => {
	const { call, db, register, secret } = await setup(t)
	const first = await register('first_user')
	const second = await register('other_user')
	await call('users/me', 401)
	await call('users/me', 401, undefined, secret())
	await call('users/me', 401, { nickname: '未登录' }, undefined, 'PATCH')
	const profile = (await call('users/me', 200, undefined, first)).payload
	assert.equal(profile.nickname, 'first_user')
	assert.equal(profile.hasPassword, true)
	assert.equal(profile.wechatBound, false)
	assert.equal(profile.bio, null)
	assert.equal((await db.query('SELECT user_id FROM user_profiles')).rowCount, 0)
	// Exercise ownership of a stored avatar independently of the live OSS suite.
	const { rows: [asset] } = await db.query(`INSERT INTO images
		(user_id, purpose, visibility, mime, bytes, expires_at, state)
		VALUES ($1,'avatar','public','image/png',500,now(),'ready') RETURNING id`, [profile.userId])
	const avatarUrl = 'https://img.haioup.top/hako/avatars/' + asset.id + '.webp'
	const patch = (status: number, fields: object) => call('users/me', status, fields, first, 'PATCH')
	for (const invalid of [
		{}, { nickname: '   ' }, { nickname: 123 }, { nickname: '字'.repeat(33) },
		{ bio: '字'.repeat(201) }, { avatarUrl: 'https://example.org/avatar.png' },
		{ nickname: '改名', role: 'admin' }, { email: 'other@example.org' }, { userId: 'other' }
	]) await patch(400, invalid)
	await patch(400, { avatarUrl: 'https://img.haioup.top/hako/avatars/test/avatar.webp' })
	await call('users/me', 404, { avatarUrl }, second, 'PATCH')
	await call('users/me', 404, { avatarImageId: asset.id }, second, 'PATCH')
	await call('images/uploads', 503, {}, first)
	const saved = (await patch(200, { nickname: '  小海鸥  ', avatarUrl, bio: '喜欢做饭' })).payload
	assert.deepEqual(saved, { ...profile, nickname: '小海鸥', avatarUrl, bio: '喜欢做饭' })
	const session = (await call('auth/get-session', 200, undefined, first)).payload.user
	assert.equal(session.name, saved.nickname)
	assert.equal(session.image, saved.avatarUrl)
	await Promise.all([patch(200, { bio: '周末学做饭' }), patch(200, { nickname: '海鸥' })])
	assert.deepEqual((await call('users/me', 200, undefined, first)).payload,
		{ ...saved, bio: '周末学做饭', nickname: '海鸥' })
	const cleared = (await patch(200, { bio: null, avatarUrl: null })).payload
	assert.equal(cleared.bio, null)
	assert.equal(cleared.avatarUrl, null)
	const other = (await call('users/me', 200, undefined, second)).payload
	assert.notEqual(other.userId, profile.userId)
	assert.equal(other.nickname, 'other_user')

	await call('families', 401, { name: '未登录' })
	await call('families', 400, { name: '家', role: 'owner' }, first)
	const family = (await call('families', 201, { name: '我们的家' }, first)).payload
	assert.equal(family.role, 'owner')
	const path = 'families/' + family.id
	assert.deepEqual((await call('families', 200, undefined, first)).payload, [family])
	await call(path, 200, { name: '周末厨房' }, first, 'PATCH')
	await db.query(`UPDATE "user" SET role='admin' WHERE id=$1`, [other.userId])
	assert.deepEqual((await call('families', 200, undefined, second)).payload, [])
	await call(path + '/members', 404, undefined, second)
	await call(path, 404, { name: '越权' }, second, 'PATCH')
	await assert.rejects(db.query(`INSERT INTO family_members (family_id,user_id,role) VALUES ($1,$2,'owner')`,
		[family.id, other.userId]), { code: '23505' })
	await db.query('INSERT INTO family_members (family_id,user_id) VALUES ($1,$2)', [family.id, other.userId])
	const members = (await call(path + '/members', 200, undefined, second)).payload
	assert.equal(members.length, 2)
	assert.deepEqual(Object.keys(members[0]).sort(), ['avatarUrl', 'nickname', 'role', 'userId'])
	await call(path, 404, { name: '越权' }, second, 'PATCH')
	await db.query(`UPDATE family_members SET role='admin' WHERE family_id=$1 AND user_id=$2`, [family.id, other.userId])
	await call(path, 200, { name: '一起吃饭' }, second, 'PATCH')
	await call('auth/sign-out', 200, {}, first)
	await patch(401, { nickname: '退出后' })
})

test('已验证邮箱换绑：原密码、新邮箱验证码、旧会话撤销和账号连续性', async t => {
	const { call, email, password, otp, secret } = await setup(t)
	const username = 'email_change'
	await call('auth/sign-up/email', 200, { name: '小云', username, email, password })
	await call('auth/email-otp/verify-email', 200, { email, otp: otp() })
	const first = await call('auth/sign-in/email', 200, { email, password })
	const second = await call('auth/sign-in/username', 200, { username, password })
	const newEmail = 'new@example.org'
	const request = 'auth/email-otp/request-email-change'
	const replace = 'auth/email-otp/replace-email'
	await call(request, 400, { newEmail: email }, first.token)
	await call(request, 200, { newEmail }, first.token)
	const body = { newEmail, password, otp: otp() }
	await call(replace, 401, body)
	await call(replace, 403, { ...body, password: secret() }, first.token)
	await call('auth/email-otp/change-email', 403, { ...body, username }, first.token)
	await call(replace, 400, { ...body, otp: body.otp === '000000' ? '111111' : '000000' }, first.token)
	await call('auth/wechat/replace', 403, { code: 'not-used', password: secret() }, first.token)
	await call(replace, 200, body, first.token)
	for (const { token } of [first, second]) await call('users/me', 401, undefined, token)
	await call('auth/sign-in/email', 401, { email, password })
	const changed = await call('auth/sign-in/email', 200, { email: newEmail, password })
	assert.equal(changed.payload.user.id, first.payload.user.id)
	assert.equal(changed.payload.user.username, username)
	assert.equal(changed.payload.user.emailVerified, true)
})

test('反馈只归本人，重复提交、内容冲突与小时限额', async t => {
	const { register, call, db } = await setup(t)
	const a = await register('author')
	const b = await register('partner')
	const path = 'users/me/feedback'
	const body = { clientId: randomUUID(), content: '  日历加载有些慢  ' }
	await call(path, 401, body)
	await call(path, 400, { ...body, userId: 'author' }, a)
	await call(path, 400, { ...body, content: '  ' }, a)
	const first = await call(path, 201, body, a)
	await call(path, 409, { ...body, content: '不同内容' }, a)
	assert.notEqual((await call(path, 201, body, b)).payload.id, first.payload.id)
	assert.equal((await db.query('SELECT content FROM user_feedback WHERE id=$1', [first.payload.id])).rows[0].content, '日历加载有些慢')
	for (let i = 0; i < 4; i++) await call(path, 201, { ...body, clientId: randomUUID() }, a)
	await call(path, 429, { ...body, clientId: randomUUID() }, a)
	assert.equal((await call(path, 200, body, a)).payload.id, first.payload.id)
})

const wechatPort = process.env.TEST_WECHAT_PORT
for (const first of ['微信', '账号']) {
	test(first + '先注册，双向绑定后重新登录同一用户', { skip: !wechatPort, timeout: 60000 }, async t => {
		const { db, call, email, password, otp } = await setup(t, true)
		const automator = createRequire(import.meta.url)('miniprogram-automator')
		const app = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:' + wechatPort })
		t.after(() => app.disconnect())
		async function code(): Promise<string> {
			const result = await app.callWxMethod('login', { timeout: 8000 })
			assert.ok(result.code)
			return result.code
		}
		async function logout(token: string) {
			await call('auth/sign-out', 200, {}, token)
			assert.equal((await call('auth/get-session', 200, undefined, token)).payload, null)
		}
		const username = 'Bind_User'
		let id: string
		if (first === '微信') {
			const wx = await call('auth/wechat/login', 200, { code: await code(), register: true })
			id = wx.payload.userId
			const initial = (await call('users/me', 200, undefined, wx.token)).payload
			assert.equal(initial.email, null)
			assert.equal(initial.hasPassword, false)
			assert.equal(initial.wechatBound, true)
			await call('users/me', 200, { nickname: '同一用户', bio: '微信先注册' }, wx.token, 'PATCH')
			await call('auth/email-otp/request-email-change', 200, { newEmail: email }, wx.token)
			const body = { newEmail: email, otp: otp(), username, password }
			await call('auth/email-otp/change-email', 400, { newEmail: email, otp: body.otp }, wx.token)
			const wrong = body.otp === '000000' ? '111111' : '000000'
			await call('auth/email-otp/change-email', 400, { ...body, otp: wrong }, wx.token)
			await call('auth/email-otp/change-email', 200, body, wx.token)
			await logout(wx.token)
		} else {
			await call('auth/sign-up/email', 200, { name: '用户', username, email, password })
			await call('auth/sign-in/username', 403, { username, password })
			await call('auth/sign-in/email', 403, { email, password })
			await call('auth/email-otp/verify-email', 200, { email, otp: otp() })
			const account = await call('auth/sign-in/username', 200, { username, password })
			id = (await call('auth/get-session', 200, undefined, account.token)).payload.user.id
			await call('users/me', 200, { nickname: '同一用户', bio: '账号先注册' }, account.token, 'PATCH')
			await call('auth/wechat/bind', 200, { code: await code() }, account.token)
			await logout(account.token)
		}
		assert.ok(id)
		assert.equal((await db.query('SELECT id FROM "user"')).rowCount, 1)
		const accounts = await db.query('SELECT "providerId" FROM account WHERE "userId"=$1 ORDER BY "providerId"', [id])
		assert.deepEqual(accounts.rows.map(row => row.providerId), ['credential', 'wechat-mini'])
		await db.query('TRUNCATE mail_limits')
		await call('auth/email-otp/send-verification-otp', 200, { email, type: 'sign-in' })
		for (const [path, data] of [
			['sign-in/username', { username, password }],
			['sign-in/email', { email, password }],
			['sign-in/email-otp', { email, otp: otp() }],
			['wechat/login', { code: await code() }]
		] as const) {
			const login = await call('auth/' + path, 200, data)
			const { user } = (await call('auth/get-session', 200, undefined, login.token)).payload
			assert.equal(user.id, id, path)
			assert.equal(user.emailVerified, true)
			assert.equal(user.email, email)
			assert.equal(user.username, username.toLowerCase())
			const me = (await call('users/me', 200, undefined, login.token)).payload
			assert.equal(me.userId, id)
			assert.equal(me.nickname, '同一用户')
			assert.equal(me.bio, first + '先注册')
			assert.ok(me.hasPassword && me.wechatBound && me.email === email)
			await logout(login.token)
		}
	})
}
