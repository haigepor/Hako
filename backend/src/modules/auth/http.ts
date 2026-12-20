import { isIP } from 'node:net'
import { fromNodeHeaders } from 'better-auth/node'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { config } from '../../config.ts'
import { db } from '../../db.ts'
import { createAuth } from './routes.ts'

export type Auth = ReturnType<typeof createAuth>

export function viewerId(request: FastifyRequest) {
	return request.getDecorator<string>('viewerId')
}

export async function authRoutes(app: FastifyInstance, { auth }: { auth: Auth | null }) {
	// Let Better Auth parse its own payload once, behind Fastify's request size limit.
	app.removeAllContentTypeParsers()
	app.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body))
	const origin = new URL(config.BETTER_AUTH_URL).origin
	app.all<{ Body: Buffer }>('/api/auth/*', { schema: { hide: true } }, async (request, reply) => {
		if (!auth) return reply.code(503).send({ error: 'auth_not_configured' })
		const headers = fromNodeHeaders(request.headers)
		const ip = headers.get('x-real-ip')
		if (!config.TRUST_PROXY || !ip || !isIP(ip)) headers.set('x-real-ip', request.ip)
		const { method, body, url } = request
		const response = await auth.handler(new Request(origin + url, {
			method, headers, body: method === 'GET' || method === 'HEAD' ? undefined : body
		}))
		return reply.send(response)
	})

	if (!auth) return
	const cleanup = setInterval(() => {
		db.query('DELETE FROM mail_limits WHERE until_at<=now()')
			.catch(err => app.log.error({ err }, 'Mail limit cleanup failed'))
	}, 3600000)
	cleanup.unref()
	app.addHook('onClose', async () => clearInterval(cleanup))
}
