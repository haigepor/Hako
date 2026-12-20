import { APIError, createAuthEndpoint, freshSessionMiddleware } from 'better-auth/api'
import { setSessionCookie } from 'better-auth/cookies'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { config } from '../../config.ts'
import { transaction } from '../../db.ts'
import { verifyPassword } from './security.ts'

const body = z.strictObject({ code: z.string().min(1).max(256) })

async function exchange(code: string) {
	const { WECHAT_APP_ID, WECHAT_APP_SECRET } = config
	if (!WECHAT_APP_ID || !WECHAT_APP_SECRET) throw new APIError('SERVICE_UNAVAILABLE', { message: '微信登录未配置' })
	const params = new URLSearchParams({
		appid: WECHAT_APP_ID, secret: WECHAT_APP_SECRET, js_code: code, grant_type: 'authorization_code'
	})
	let data: unknown
	try {
		const response = await fetch('https://api.weixin.qq.com/sns/jscode2session?' + params, {
			redirect: 'error', signal: AbortSignal.timeout(6000)
		})
		if (!response.ok) throw new Error()
		data = await response.json()
	} catch {
		throw new APIError('BAD_GATEWAY', { message: '微信服务暂不可用' })
	}
	const result = z.object({ openid: z.string().min(1).optional(), errcode: z.number().optional() }).safeParse(data)
	if (!result.success) throw new APIError('BAD_GATEWAY')
	const { openid, errcode } = result.data
	if (errcode === 40029 || errcode === 40163) throw new APIError('UNAUTHORIZED', { message: '请重新获取微信登录凭证' })
	if (errcode || !openid) throw new APIError('BAD_GATEWAY')
	return { providerId: 'wechat-mini', accountId: WECHAT_APP_ID + ':' + openid }
}

export const wechatMini = {
	id: 'wechat-mini',
	endpoints: {
		replaceWechat: createAuthEndpoint('/wechat/replace', {
			method: 'POST', body: body.extend({ password: z.string().min(12).max(128) }),
			use: [freshSessionMiddleware], requireHeaders: true
		}, async ctx => {
			const { user, session } = ctx.context.session
			if (!user.emailVerified) throw new APIError('FORBIDDEN', { message: '请先绑定邮箱并设置密码' })
			await verifyPassword(ctx.context, user.id, ctx.body.password)
			const key = await exchange(ctx.body.code)
			try {
				await transaction(async client => {
					const current = await client.query(`SELECT "accountId" FROM account
						WHERE "userId"=$1 AND "providerId"='wechat-mini' FOR UPDATE`, [user.id])
					if (!current.rowCount) throw new APIError('CONFLICT', { message: '请先绑定微信' })
					if (current.rows[0].accountId === key.accountId) {
						throw new APIError('BAD_REQUEST', { message: '当前微信已绑定，请在新微信中操作' })
					}
					const active = await client.query(`SELECT 1 FROM session
						WHERE id=$1 AND "userId"=$2 AND "expiresAt">now() FOR UPDATE`, [session.id, user.id])
					if (!active.rowCount) throw new APIError('UNAUTHORIZED')
					await client.query(`UPDATE account SET "accountId"=$1, "updatedAt"=now()
						WHERE "userId"=$2 AND "providerId"='wechat-mini'`, [key.accountId, user.id])
					await client.query(`DELETE FROM reminders WHERE user_id=$1 AND status IN ('waiting','pending','sending')`, [user.id])
					await client.query('DELETE FROM session WHERE "userId"=$1', [user.id])
				})
			} catch (error) {
				if (error instanceof Error && 'code' in error && error.code === '23505') {
					throw new APIError('CONFLICT', { message: '该微信已被其他账号绑定' })
				}
				throw error
			}
			return ctx.json({ success: true })
		}),
		bindWechat: createAuthEndpoint('/wechat/bind', {
			method: 'POST', body, use: [freshSessionMiddleware], requireHeaders: true
		}, async ctx => {
			const { user } = ctx.context.session
			if (!user.emailVerified) throw new APIError('FORBIDDEN')
			const key = await exchange(ctx.body.code)
			const adapter = ctx.context.internalAdapter
			const existing = await adapter.findAccountByKey(key)
			if (existing?.userId === user.id) return ctx.json({ bound: true })
			if (existing || (await adapter.findAccounts(user.id)).some(a => a.providerId === key.providerId)) {
				throw new APIError('CONFLICT', { message: '微信或账号已绑定' })
			}
			await adapter.linkAccount({ ...key, userId: user.id })
			return ctx.json({ bound: true })
		}),
		loginWechat: createAuthEndpoint('/wechat/login', {
			method: 'POST', body: body.extend({ register: z.boolean().optional() })
		}, async ctx => {
			const adapter = ctx.context.internalAdapter
			const key = await exchange(ctx.body.code)
			const account = await adapter.findAccountByKey(key)
			if (!account && !ctx.body.register) {
				throw new APIError('UNAUTHORIZED', { code: 'WECHAT_NOT_BOUND', message: '当前微信尚未绑定账号' })
			}
			// Better Auth requires a unique email. Never treat this reserved address as verified.
			const user = account ? await adapter.findUserById(account.userId) :
				(await adapter.createOAuthUser({
					name: '微信用户', email: randomUUID() + '@wechat.invalid', emailVerified: false
				}, key)).user
			if (!user) throw new APIError('UNAUTHORIZED')
			const session = await adapter.createSession(user.id)
			await setSessionCookie(ctx, { session, user })
			return ctx.json({ userId: user.id })
		})
	}
}
