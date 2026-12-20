import { betterAuth } from 'better-auth'
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api'
import { admin, bearer, openAPI, username } from 'better-auth/plugins'
import { hash, verify } from '@node-rs/argon2'
import { db } from '../../db.ts'
import { config } from '../../config.ts'
import { logger } from '../../logger.ts'
import { ac, roles } from './security.ts'
import { accountEmail, checkMail, passwordLimits } from './account-email.ts'
import { wechatMini } from './wechat.ts'

const sendsMail = new Set(['/sign-up/email', '/email-otp/send-verification-otp', '/email-otp/request-password-reset'])
export const allowedAuthPaths = new Set([
	...sendsMail, '/email-otp/verify-email', '/email-otp/reset-password',
	'/email-otp/request-email-change', '/email-otp/change-email', '/email-otp/replace-email',
	'/sign-in/email', '/sign-in/username', '/sign-in/email-otp', '/sign-out',
	'/get-session', '/list-sessions', '/revoke-session', '/revoke-other-sessions',
	'/wechat/bind', '/wechat/login', '/wechat/replace', '/change-password',
	'/admin/list-users', '/admin/set-role', '/admin/ban-user', '/admin/unban-user',
	'/admin/revoke-user-sessions', '/admin/has-permission'
])

export function createAuth(secret: string) {
	return betterAuth({
		appName: 'Hako',
		baseURL: config.BETTER_AUTH_URL,
		logger: { level: 'error', log: () => logger.error('Better Auth internal error') },
		onAPIError: {
			onError(err) {
				if (!isAPIError(err) || err.statusCode >= 500) logger.error({ err }, 'Authentication failed')
			}
		},
		trustedOrigins(request) {
			const app = config.WECHAT_APP_ID
			const ref = request?.headers.get('referer')
			return app && ref?.startsWith('https://servicewechat.com/' + app + '/') ? ['https://servicewechat.com'] : []
		},
		secret,
		database: db,
		advanced: { ipAddress: { ipAddressHeaders: ['x-real-ip'] } },
		session: { expiresIn: 604800, freshAge: 600, cookieCache: { enabled: false } },
		rateLimit: { enabled: true, storage: 'database', window: 60, max: 60,
			customRules: {
				'/wechat/login': { window: 60, max: 10 },
				'/wechat/replace': { window: 60, max: 5 },
				'/email-otp/replace-email': { window: 60, max: 5 }
			}
		},
		emailAndPassword: {
			enabled: true, requireEmailVerification: true, revokeSessionsOnPasswordReset: true,
			...passwordLimits,
			password: {
				hash: value => hash(value, { memoryCost: 19456, timeCost: 2, parallelism: 1 }),
				verify: ({hash, password}) => verify(hash, password)
			}
		},
		emailVerification: { sendOnSignUp: true, sendOnSignIn: false, autoSignInAfterVerification: false },
		plugins: [
			username({ minUsernameLength: 3, maxUsernameLength: 32 }),
			accountEmail(secret),
			admin({ ac, roles, defaultRole: 'member', adminRoles: ['admin'] }),
			bearer({ requireSignature: true }),
			wechatMini,
			openAPI({ disableDefaultReference: true })
		],
		hooks: {
			before: createAuthMiddleware(async ctx => {
				if (!ctx.request && ctx.path === '/open-api/generate-schema') return
				if (!allowedAuthPaths.has(ctx.path)) throw new APIError('NOT_FOUND')
				if (ctx.path === '/sign-up/email' && ctx.body?.image) {
					throw new APIError('BAD_REQUEST', { message: '请在登录后上传头像' })
				}
				if (ctx.path === '/sign-up/email' && (!ctx.body?.username || ctx.body.role !== undefined)) {
					throw new APIError('BAD_REQUEST', { message: '注册必须提供用户名，不能指定角色' })
				}
				if (sendsMail.has(ctx.path)) await checkMail(ctx.body?.email, secret)
				if (ctx.path === '/admin/set-role' && !['member','operator'].includes(ctx.body?.role)) {
					throw new APIError('FORBIDDEN')
				}
				if (['/admin/set-role','/admin/ban-user'].includes(ctx.path)) {
					const target = await ctx.context.internalAdapter.findUserById(ctx.body.userId)
					if (target && 'role' in target && target.role === 'admin') throw new APIError('FORBIDDEN')
				}
			})
		}
	})
}
