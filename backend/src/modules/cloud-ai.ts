import { randomUUID, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { config } from '../config.ts'
import { BusinessError } from '../errors.ts'

export type Question = { prompt:string; model: 'hy4-flash' | 'hy4'; image?:string; ocr?:boolean }
export type Answer = { text:string; stop:boolean }
export type Flow<T> = AsyncGenerator<Question,T,Answer>
export const cloudEnabled = Boolean(config.HAKO_AI_BRIDGE_KEY)

// Fastify runs in one process. Never persist the picture, prompt or session in a queue.
type Job = { owner:string; flow:Flow<unknown>; expires:number; started:boolean }
const jobs = new Map<string,Job>()
const owners = new Set<string>()

function issue(job:Job) {
	const ticket = randomUUID()
	jobs.set(ticket,job)
	setTimeout(() => {
		if (jobs.delete(ticket)) owners.delete(job.owner)
	}, Math.max(1,job.expires - Date.now())).unref()
	return ticket
}

export function beginCloud(owner:string, flow:Flow<unknown>) {
	if (!cloudEnabled) throw new BusinessError(503,'ai_not_configured')
	if (owners.has(owner) || owners.size >= 4) throw new BusinessError(429,'recognition_busy')
	owners.add(owner)
	return { cloudTicket:issue({owner,flow,expires:Date.now()+90000,started:false}) }
}

const next = z.strictObject({
	ticket:z.uuid(),
	answer:z.strictObject({ text:z.string().max(64000),stop:z.boolean() }).optional()
})

export async function cloudRoutes(app:FastifyInstance) {
	if (!config.HAKO_AI_BRIDGE_KEY) return
	const expected = Buffer.from('Bearer '+config.HAKO_AI_BRIDGE_KEY)
	app.post('/api/ai/next',{schema:{hide:true},bodyLimit:300000},async req => {
		const supplied = Buffer.from(req.headers.authorization ?? '')
		if (expected.length !== supplied.length || !timingSafeEqual(expected,supplied)) {
			throw new BusinessError(401,'cloud_only')
		}
		const parsed = next.safeParse(req.body)
		if (!parsed.success) throw new BusinessError(400,'invalid_request')
		const { ticket,answer } = parsed.data
		const job = jobs.get(ticket)
		if (!job || job.expires <= Date.now() || job.started !== Boolean(answer)) {
			throw new BusinessError(410,'ai_job_expired')
		}
		jobs.delete(ticket)
		try {
			const result = await (answer ? job.flow.next(answer) : job.flow.next())
			if (!result.done) {
				job.started = true
				return { ticket:issue(job), ...result.value }
			}
			owners.delete(job.owner)
			return { result:result.value }
		} catch (e) {
			owners.delete(job.owner)
			throw e
		}
	})
}
