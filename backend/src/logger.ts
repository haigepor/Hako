import { pino } from 'pino'
import type { FastifyBaseLogger } from 'fastify'

// Never serialize URLs, request bodies, credentials or provider error messages.
export const logger: FastifyBaseLogger = pino({
	serializers: {
		req: req => ({ method: req.method, route: req.routeOptions?.url }),
		res: res => ({ statusCode: res.statusCode }),
		err: err => ({ name: err.name, code: err.code })
	},
	redact: ['password', 'otp', 'token', 'secret', 'headers.authorization', 'headers.cookie']
})
