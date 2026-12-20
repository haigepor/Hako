import type { FastifyInstance, FastifyRequest } from 'fastify'
import { viewerId } from '../auth/http.ts'
import {
	acceptInvitation, issueInvitation, limitInvitations, previewInvitation, readCouple,
	revokeInvitation, setAnniversary, unlink, updateSettings, type Settings
} from './couples.ts'

const common = { tags: ['双人空间'], security: [{ bearerAuth: [] }] }
const uuid = { type: 'string', format: 'uuid' }
const params = { type: 'object', properties: { id: uuid }, required: ['id'] }
const code = { type: 'string', pattern: '^[0-9]{6}$' }
const nullable = { type: ['string', 'null'] }
const anniversary = { ...nullable, format: 'date', pattern: '^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$' }
const settings = {
	partnerAlias: { ...nullable, maxLength: 32, pattern: '^(?=.*\\S)[^\\x00-\\x1f\\x7f]+$' },
	notifyMenu: { type: 'boolean' }, shareTaste: { type: 'boolean' }
}
function object(properties: Record<string, object>) {
	return { type: 'object', additionalProperties: false, required: Object.keys(properties), properties }
}
const person = { nickname: { type: 'string' }, avatarUrl: nullable }
const space = object({
	id: uuid, pairedAt: { type: 'string', format: 'date-time' }, anniversary,
	daysTogether: { type: ['integer', 'null'] },
	partner: object({ userId: { type: 'string' }, ...person }),
	settings: object(settings)
})
const invite = { invitationId: uuid, expiresAt: { type: 'string', format: 'date-time' } }
type ById = { Params: { id: string } }
const throttle = async (request: FastifyRequest) => limitInvitations(viewerId(request))

export async function coupleRoutes(app: FastifyInstance) {
	app.post('/invitations', {
		preHandler: throttle,
		schema: { ...common, summary: '生成新邀请码并替换旧码', body: object({}), response: { 201: object({ ...invite, code }) } }
	}, async (request, reply) => reply.code(201).send(await issueInvitation(viewerId(request))))

	app.delete<ById>('/invitations/:id', {
		schema: { ...common, params, summary: '撤销本人发出的邀请' }
	}, async request => revokeInvitation(viewerId(request), request.params.id))

	app.post<{ Body: { code: string } }>('/invitations/preview', {
		preHandler: throttle,
		schema: {
			...common, summary: '预览邀请人', body: object({ code }),
			response: { 200: object({ ...invite, inviter: object(person) }) }
		}
	}, async request => previewInvitation(viewerId(request), request.body.code))

	app.post<{ Body: { code: string; invitationId: string } }>('/invitations/accept', {
		preHandler: throttle,
		schema: {
			...common, summary: '接受邀请并创建双人空间', body: object({ code, invitationId: uuid }),
			response: { 201: space }
		}
	}, async (request, reply) => {
		const { code, invitationId } = request.body
		return reply.code(201).send(await acceptInvitation(viewerId(request), code, invitationId))
	})

	app.get('/current', {
		schema: {
			...common, summary: '当前双人空间，未配对时 space 为空',
			response: { 200: object({ space: { ...space, type: ['object', 'null'] } }) }
		}
	}, async request => ({ space: await readCouple(viewerId(request)) }))

	app.get<ById>('/:id', {
		schema: { ...common, params, summary: '读取双人空间', response: { 200: space } }
	}, async request => readCouple(viewerId(request), request.params.id))

	app.put<ById & { Body: { anniversary: string | null } }>('/:id/anniversary', {
		schema: { ...common, params, summary: '设置或清除共同纪念日', body: object({ anniversary }), response: { 200: space } }
	}, async request => setAnniversary(viewerId(request), request.params.id, request.body.anniversary))

	app.post<ById & { Body: Settings }>('/:id/settings', {
		schema: {
			...common, params, summary: '更新本人对另一半的称呼、菜单提醒和口味共享设置',
			body: { type: 'object', properties: settings, additionalProperties: false, minProperties: 1 },
			response: { 200: space }
		}
	}, async request => updateSettings(viewerId(request), request.params.id, request.body))

	app.post<ById>('/:id/unlink', {
		schema: { ...common, params, summary: '解除关联并归档双人空间', body: object({ confirm: { const: true } }) }
	}, async request => unlink(viewerId(request), request.params.id))
}
