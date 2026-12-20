import type { FastifyInstance } from 'fastify'
import { allowedAuthPaths } from './modules/auth/routes.ts'
import { passwordLimits } from './modules/auth/account-email.ts'
import type { Auth } from './modules/auth/http.ts'

const publicPaths = new Set([
	'/sign-up/email', '/sign-in/username', '/sign-in/email', '/sign-in/email-otp', '/wechat/login',
	'/email-otp/send-verification-otp', '/email-otp/verify-email',
	'/email-otp/request-password-reset', '/email-otp/reset-password'
])

const groups: Record<string, string> = {
	admin: '管理与权限', wechat: '微信小程序', 'email-otp': '邮箱验证'
}

export async function registerDocs(app: FastifyInstance, auth: Auth | null) {
	await app.register(import('@fastify/swagger'), {
		openapi: {
			openapi: '3.1.1',
			components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } } },
			info: { title: 'Hako API', version: '1.0.0', description: '登录后使用响应头 set-auth-token 的值进行 Bearer 认证。' }
		}
	})
	// Generate on demand so docs never make process startup depend on PostgreSQL.
	app.get('/api/docs/openapi.json', { schema: { hide: true } }, async () => {
		const api = app.swagger()
		if (!auth) return api
		const spec = await auth.api.generateOpenAPISchema()
		const paths: typeof spec.paths = {}
		for (const path of allowedAuthPaths) {
			const item = spec.paths[path]
			if (!item) throw new Error('Missing auth route in OpenAPI: ' + path)
			const operation = item.post ?? item.get
			if (operation) {
				if (publicPaths.has(path)) delete operation.security
				operation.tags = [groups[path.split('/')[1]] ?? '账号与会话']
			}
			if (path === '/sign-up/email') {
				const schema = item.post?.requestBody?.content['application/json'].schema
				if (schema) {
					schema.properties = {
						...schema.properties, username: { type: 'string', minLength: 3, maxLength: 32 },
						password: { type: 'string', minLength: passwordLimits.minPasswordLength, maxLength: passwordLimits.maxPasswordLength }
					}
					schema.required = [...new Set([...(schema.required ?? []), 'username'])]
				}
			}
			paths['/api/auth' + path] = item
		}
		return {
			...api,
			components: { ...('components' in api ? api.components : {}), ...spec.components },
			paths: { ...api.paths, ...paths }
		}
	})
	await app.register(import('@scalar/fastify-api-reference'), {
		routePrefix: '/api/docs',
		configuration: {
			pageTitle: 'Hako API', url: '/api/docs/openapi.json',
			showDeveloperTools: 'never', telemetry: false,
			withDefaultFonts: false, hideClientButton: true, favicon: 'data:,'
		}
	})
}
