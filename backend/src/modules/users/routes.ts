import type { FastifyInstance } from 'fastify'
import { and, count, eq, sql } from 'drizzle-orm'
import { orm } from '../../db.ts'
import { BusinessError } from '../../errors.ts'
import { feedback, users } from '../../schema.ts'
import { viewerId } from '../auth/http.ts'
import { readProfile, updateProfile, type ProfilePatch } from './profile.ts'

const nullableString = { type: ['string', 'null'] }
const birthday = { ...nullableString, format: 'date', pattern: '^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$' }
const properties = {
	birthday,
	userId: { type: 'string' }, username: nullableString, role: nullableString,
	email: nullableString, emailVerified: { type: 'boolean' },
	hasPassword: { type: 'boolean' }, wechatBound: { type: 'boolean' },
	nickname: { type: 'string' }, avatarUrl: nullableString, bio: nullableString
}
const profileSchema = {
	tags: ['个人资料'], security: [{ bearerAuth: [] }],
	response: {
		200: { type: 'object', properties, required: Object.keys(properties) },
		401: { type: 'object', properties: { error: { type: 'string' } } }
	}
}

export async function profileRoutes(app: FastifyInstance) {
	app.post<{ Body: { clientId: string; content: string } }>('/api/users/me/feedback', {
		schema: {
			tags: ['个人资料'], security: [{ bearerAuth: [] }], summary: '提交意见反馈',
			body: {
				type: 'object', additionalProperties: false, required: ['clientId', 'content'],
				properties: {
					clientId: { type: 'string', format: 'uuid' },
					content: { type: 'string', minLength: 1, maxLength: 500 }
				}
			}
		}
	}, async (request, reply) => {
		const userId = viewerId(request)
		const { clientId } = request.body
		const content = request.body.content.trim()
		if (!content || content.includes('\0')) throw new BusinessError(400, 'invalid_request')
		const result = await orm.transaction(async tx => {
			await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update')
			const mine = eq(feedback.userId, userId)
			const [prior] = await tx.select().from(feedback).where(and(mine, eq(feedback.clientId, clientId)))
			if (prior) {
				if (prior.content !== content) throw new BusinessError(409, 'feedback_changed')
				return { id: prior.id, created: false }
			}
			const [recent] = await tx.select({ total: count() }).from(feedback)
				.where(and(mine, sql`${feedback.createdAt} > now() - interval '1 hour'`))
			if (recent.total >= 5) throw new BusinessError(429, 'feedback_limit')
			const [row] = await tx.insert(feedback).values({ userId, clientId, content }).returning({ id: feedback.id })
			return { id: row.id, created: true }
		})
		return reply.code(result.created ? 201 : 200).send({ id: result.id })
	})
	app.get('/api/users/me', {
		schema: { ...profileSchema, summary: '读取我的资料和登录方式' }
	}, async (request, reply) => {
		const profile = await readProfile(viewerId(request))
		return profile ?? reply.code(401).send({ error: 'unauthorized' })
	})
	app.route<{ Body: ProfilePatch }>({
		method: ['PATCH','POST'], url: '/api/users/me',
		schema: {
			...profileSchema, summary: '局部更新我的资料',
			body: {
				type: 'object', additionalProperties: false, minProperties: 1,
				properties: {
					nickname: { type: 'string', maxLength: 32, pattern: '^(?=.*\\S)[^\\x00-\\x1f\\x7f]+$' },
					avatarImageId: { ...nullableString, format: 'uuid', description: '本人已完成处理的头像 ID，null 清空' },
					avatarUrl: {
						...nullableString, maxLength: 512,
						description: '仅允许本人已完成处理的头像链接，推荐使用 avatarImageId'
					},
					birthday,
					bio: { ...nullableString, maxLength: 200, pattern: '^[^\\x00]*$' }
				}
			}
		},
		handler: async (request, reply) => {
			const profile = await updateProfile(viewerId(request), request.body)
			return profile ?? reply.code(401).send({ error: 'unauthorized' })
		}
	})
}
