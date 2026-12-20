import type { FastifyInstance } from 'fastify'
import { and, eq, inArray } from 'drizzle-orm'
import { orm } from '../../db.ts'
import { families, familyMembers, users } from '../../schema.ts'
import { viewerId } from '../auth/http.ts'

const familySchema = { tags: ['家庭'], security: [{ bearerAuth: [] }] }
const id = { type: 'string', format: 'uuid' }
const role = { type: 'string', enum: familyMembers.role.enumValues }
const family = {
	type: 'object', required: ['id', 'name'], properties: { id, name: { type: 'string' } }
}
const membership = {
	...family, required: [...family.required, 'role'], properties: { ...family.properties, role }
}
const member = {
	type: 'object', required: ['userId', 'nickname', 'avatarUrl', 'role'],
	properties: {
		userId: { type: 'string' }, nickname: { type: 'string' }, avatarUrl: { type: ['string', 'null'] }, role
	}
}
const params = {
	type: 'object', required: ['familyId'],
	properties: { familyId: id }
}
const body = {
	type: 'object', additionalProperties: false, required: ['name'],
	properties: { name: { type: 'string', maxLength: 40, pattern: '^(?=.*\\S)[^\\x00-\\x1f\\x7f]+$' } }
}
type NameBody = { name: string }
type FamilyParams = { familyId: string }

// Apply membership in the query itself. Platform roles confer no family access.
function accessibleFamilies(userId: string, action: 'read' | 'manage') {
	return orm.select({ id: familyMembers.familyId }).from(familyMembers).where(and(
		eq(familyMembers.isCouple, false),
		eq(familyMembers.userId, userId),
		action === 'manage' ? inArray(familyMembers.role, ['owner', 'admin']) : undefined
	))
}

export async function familyRoutes(app: FastifyInstance) {
	app.get('/api/families', {
		schema: {
			...familySchema, summary: '列出我加入的家庭和家庭角色',
			response: { 200: { type: 'array', items: membership } }
		}
	}, async request => {
		return orm.select({ id: families.id, name: families.name, role: familyMembers.role })
			.from(familyMembers).innerJoin(families, eq(families.id, familyMembers.familyId))
			.where(and(eq(familyMembers.userId, viewerId(request)), eq(familyMembers.isCouple, false)))
			.orderBy(familyMembers.joinedAt, familyMembers.familyId)
	})

	app.post<{ Body: NameBody }>('/api/families', {
		schema: { ...familySchema, summary: '创建家庭并成为所有者', body, response: { 201: membership } }
	}, async (request, reply) => {
		const family = await orm.transaction(async tx => {
			const [created] = await tx.insert(families).values({ name: request.body.name.trim() })
				.returning({ id: families.id, name: families.name })
			await tx.insert(familyMembers).values({ familyId: created.id, userId: viewerId(request), role: 'owner' })
			return created
		})
		return reply.code(201).send({ ...family, role: 'owner' })
	})

	app.patch<{ Params: FamilyParams, Body: NameBody }>('/api/families/:familyId', {
		schema: { ...familySchema, summary: '家庭所有者或管理员修改家庭名称', params, body, response: { 200: family } }
	}, async (request, reply) => {
		const [family] = await orm.update(families).set({ name: request.body.name.trim(), updatedAt: new Date() })
			.where(and(eq(families.id, request.params.familyId),
				inArray(families.id, accessibleFamilies(viewerId(request), 'manage'))))
			.returning({ id: families.id, name: families.name })
		return family ?? reply.code(404).send({ error: 'family_not_found' })
	})

	app.get<{ Params: FamilyParams }>('/api/families/:familyId/members', {
		schema: {
			...familySchema, summary: '查看我所在家庭的成员', params,
			response: { 200: { type: 'array', items: member } }
		}
	}, async (request, reply) => {
		const members = await orm.select({
			userId: users.id, nickname: users.name, avatarUrl: users.image, role: familyMembers.role
		}).from(familyMembers).innerJoin(users, eq(users.id, familyMembers.userId))
			.where(and(eq(familyMembers.familyId, request.params.familyId),
				inArray(familyMembers.familyId, accessibleFamilies(viewerId(request), 'read'))))
			.orderBy(familyMembers.joinedAt, users.id)
		return members.length ? members : reply.code(404).send({ error: 'family_not_found' })
	})
}
