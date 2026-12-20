import { createHmac } from 'node:crypto'
import { runWithTransaction } from '@better-auth/core/context'
import { APIError, createAuthEndpoint, freshSessionMiddleware, isAPIError } from 'better-auth/api'
import { emailOTP } from 'better-auth/plugins'
import { z } from 'zod'
import { sendVerificationOTP, smtpReady } from './providers.ts'
import { limitMail, verifyPassword } from './security.ts'

export const passwordLimits = { minPasswordLength: 12, maxPasswordLength: 128 }

export async function checkMail(email: unknown, secret: string) {
	if (!smtpReady()) throw new APIError('SERVICE_UNAVAILABLE', { message: '邮件服务未配置' })
	if (typeof email !== 'string' || email.trim().toLowerCase().endsWith('.invalid')) throw new APIError('BAD_REQUEST')
	await limitMail(email, secret)
}

const requestBody = z.strictObject({ newEmail: z.email() })
const bindBody = requestBody.extend({
	otp: z.string().regex(/^\d{6}$/),
	username: z.string().min(1),
	password: z.string().min(passwordLimits.minPasswordLength).max(passwordLimits.maxPasswordLength)
})

// Endpoint middleware runs after the bearer plugin has resolved the signed session.
const authenticated = { method: 'POST' as const, use: [freshSessionMiddleware], requireHeaders: true as const }

export function accountEmail(secret: string) {
	const plugin = emailOTP({
		overrideDefaultEmailVerification: true,
		sendVerificationOTP, expiresIn: 300, allowedAttempts: 5, disableSignUp: true,
		changeEmail: { enabled: true },
		storeOTP: { hash: async otp => createHmac('sha256', secret).update(otp).digest('hex') }
	})
	const { requestEmailChangeEmailOTP, changeEmailEmailOTP } = plugin.endpoints
	const request = createAuthEndpoint(requestEmailChangeEmailOTP.path, {
		...authenticated, body: requestBody
	}, async ctx => {
		const { user } = ctx.context.session
		if (!user.emailVerified && !user.email.endsWith('@wechat.invalid')) throw new APIError('FORBIDDEN')
		if (ctx.body.newEmail.toLowerCase() === user.email.toLowerCase()) {
			throw new APIError('BAD_REQUEST', { message: '请填写不同的新邮箱' })
		}
		await checkMail(ctx.body.newEmail, secret)
		return requestEmailChangeEmailOTP({
			context: ctx.context, headers: ctx.headers, request: ctx.request, body: ctx.body
		})
	})
	const replace = createAuthEndpoint('/email-otp/replace-email', {
		...authenticated, body: bindBody.omit({ username: true })
	}, async ctx => {
		const { user } = ctx.context.session
		if (!user.emailVerified) throw new APIError('FORBIDDEN')
		const { password, newEmail, otp } = ctx.body
		await verifyPassword(ctx.context, user.id, password)
		const result = await runWithTransaction(ctx.context.adapter, async () => {
			try {
				await changeEmailEmailOTP({
					context: ctx.context, headers: ctx.headers, request: ctx.request,
					body: { newEmail, otp }, returnHeaders: true
				})
			} catch (error) {
				if (isAPIError(error) && ['INVALID_OTP', 'TOO_MANY_ATTEMPTS'].includes(error.body?.code ?? '')) return error
				throw error
			}
			await ctx.context.internalAdapter.deleteUserSessions(user.id)
		})
		if (isAPIError(result)) throw result
		return ctx.json({ success: true })
	})
	const bind = createAuthEndpoint(changeEmailEmailOTP.path, {
		...authenticated, body: bindBody
	}, async ctx => {
		const { user } = ctx.context.session
		if (!user.email.endsWith('@wechat.invalid')) throw new APIError('FORBIDDEN')
		const { newEmail, otp, username, password } = ctx.body
		const result = await runWithTransaction(ctx.context.adapter, async () => {
			let verified
			try {
				verified = await changeEmailEmailOTP({
					context: ctx.context, headers: ctx.headers, request: ctx.request,
					body: { newEmail, otp }, returnHeaders: true
				})
			} catch (error) {
				// Commit the OTP attempt counter, but roll back any failed account writes.
				if (isAPIError(error) && ['INVALID_OTP', 'TOO_MANY_ATTEMPTS'].includes(error.body?.code ?? '')) return error
				throw error
			}
			const adapter = ctx.context.internalAdapter
			await adapter.updateUser(user.id, { username, displayUsername: username })
			await adapter.linkAccount({
				userId: user.id, providerId: 'credential', accountId: user.id,
				password: await ctx.context.password.hash(password)
			})
			return verified
		})
		if (isAPIError(result)) throw result
		for (const cookie of result.headers.getSetCookie()) ctx.responseHeaders.append('set-cookie', cookie)
		return ctx.json(result.response)
	})
	return {
		...plugin,
		endpoints: { ...plugin.endpoints, requestEmailChangeEmailOTP: request, changeEmailEmailOTP: bind, replaceEmail: replace }
	}
}
