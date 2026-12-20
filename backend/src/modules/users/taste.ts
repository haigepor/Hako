import type { FastifyInstance } from 'fastify'
import { and, eq, isNull, ne } from 'drizzle-orm'
import { orm } from '../../db.ts'
import { preferences, familyMembers } from '../../schema.ts'
import { BusinessError } from '../../errors.ts'
import { viewerId } from '../auth/http.ts'
import { lockSpace } from '../families/couples.ts'

const presets = ['少糖', '少盐', '少油', '清淡', '微辣', '重辣']
const common = { tags: ['口味偏好'], security: [{ bearerAuth: [] }] }
const labels = { type: 'array', uniqueItems: true }
const label = { type: 'string', pattern: '^(?=.*\\S)[^\\x00-\\x1f\\x7f]+$' }
const properties = {
	tastes: { ...labels, maxItems: presets.length, items: { type: 'string', enum: presets } },
	customTags: { ...labels, maxItems: 20, items: { ...label, maxLength: 12 } },
	avoid: { ...labels, maxItems: 50, items: { ...label, maxLength: 24 } },
	preference: { type: ['string', 'null'], maxLength: 40, pattern: '^[^\\x00]*$' }
}
const response = { 200: { type: 'object', required: Object.keys(properties), properties } }
type Taste = Omit<typeof preferences.$inferSelect, 'userId'>

function normalized(items: string[], reserved: string[] = []) {
	const values = items.map(v => v.trim())
	const keys = [...reserved, ...values].map(v => v.normalize('NFKC').toLowerCase())
	if (new Set(keys).size !== keys.length) throw new BusinessError(400, 'duplicate_label')
	return values
}

function view(row?: Taste): Taste {
	if (!row) return { tastes: [], customTags: [], avoid: [], preference: null }
	const { tastes, customTags, avoid, preference } = row
	return { tastes, customTags, avoid, preference }
}

export async function tasteRoutes(app: FastifyInstance) {
	app.get('/api/users/me/taste', {
		schema: { ...common, summary: '读取我的口味偏好', response }
	}, async request => {
		const [row] = await orm.select().from(preferences).where(eq(preferences.userId, viewerId(request)))
		return view(row)
	})

	app.route<{ Body: Partial<Taste> }>({
		method: ['PATCH','POST'], url: '/api/users/me/taste',
		schema: {
			...common, summary: '按字段替换口味、标签、忌口或备注', response,
			body: { type: 'object', minProperties: 1, additionalProperties: false, properties }
		},
		handler: async request => {
			const fields = request.body
			if (fields.customTags) fields.customTags = normalized(fields.customTags, presets)
			if (fields.avoid) fields.avoid = normalized(fields.avoid)
			if (fields.preference !== undefined) fields.preference = fields.preference?.trim() || null
			const [row] = await orm.insert(preferences).values({ userId: viewerId(request), ...fields })
				.onConflictDoUpdate({ target: preferences.userId, set: fields }).returning()
			return view(row)
		}
	})

	app.get<{ Params: { id: string } }>('/api/couples/:id/partner/taste', {
		schema: {
			...common, summary: '读取另一半主动分享的口味偏好', response,
			params: { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } }
		}
	}, async request => {
		const userId = viewerId(request)
		const { id } = request.params
		return orm.transaction(async tx => {
			await lockSpace(tx, userId, id, 'share')
			const [other] = await tx.select({ taste: preferences }).from(familyMembers)
				.leftJoin(preferences, eq(preferences.userId, familyMembers.userId))
				.where(and(eq(familyMembers.familyId, id), ne(familyMembers.userId, userId),
					isNull(familyMembers.endedAt), eq(familyMembers.shareTaste, true)))
			if (!other) throw new BusinessError(403, 'taste_not_shared')
			return view(other.taste ?? undefined)
		})
	})
}
