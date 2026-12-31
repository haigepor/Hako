import { randomUUID, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { config } from '../config.ts'
import { BusinessError } from '../errors.ts'
import { commandCode, commandEnabled } from './command-code.ts'
import { viewerId } from './auth/http.ts'

export type Question = { prompt:string; model: 'hy4-flash' | 'hy4'; image?:string; ocr?:boolean }
export type Answer = { text:string; stop:boolean; cloudModel?:Question['model']; viaCommand?:boolean }
export type Flow<T> = AsyncGenerator<Question,T,Answer>
export const cloudEnabled = Boolean(config.HAKO_AI_BRIDGE_KEY) || commandEnabled
const freeUntil = Date.parse(config.HAKO_AI_FREE_UNTIL)

// Fastify runs in one process. Never persist the picture, prompt or session in a queue.
type Job = { owner:string; flow:Flow<unknown>; expires:number; pending?:Question }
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

// Limit fallback to one provider call per job. A failed fallback must not restart a paid loop.
async function viaCommand(job:Job) {
	try {
		let step = job.pending ? { done:false as const,value:job.pending } : await job.flow.next()
		if (step.done) return step.value
		let text = ''
		try {
			text = await commandCode(step.value,job.pending ? 22000 : 30000)
		} catch {
			throw new BusinessError(503,'ai_unavailable')
		}
		step = await job.flow.next({ text,stop:false,viaCommand:true })
		while (!step.done) step = await job.flow.next({ text:'',stop:true })
		return step.value
	} finally {
		owners.delete(job.owner)
	}
}

export function beginCloud(owner:string, flow:Flow<unknown>) {
	if (!cloudEnabled) throw new BusinessError(503,'ai_not_configured')
	if (owners.has(owner) || owners.size >= 4) throw new BusinessError(429,'recognition_busy')
	owners.add(owner)
	const job = {owner,flow,expires:Date.now()+90000}
	if (!config.HAKO_AI_BRIDGE_KEY || Date.now() >= freeUntil) {
		if (commandEnabled) return viaCommand(job)
		owners.delete(owner)
		throw new BusinessError(503,'ai_unavailable')
	}
	return { cloudTicket:issue(job) }
}

const next = z.strictObject({
	ticket:z.uuid(),
	answer:z.strictObject({ text:z.string().max(64000),stop:z.boolean(),fallback:z.boolean().optional() }).optional()
})

// Only an unclaimed ticket can be resumed by its signed-in owner. Once the cloud
// worker has advanced the flow it alone can finish it, even if the client times out.
export async function resumeCloudRoutes(app:FastifyInstance) {
	app.post('/api/ai/resume',{ schema:{ hide:true } },async req => {
		const parsed = z.strictObject({ ticket:z.uuid() }).safeParse(req.body)
		if (!parsed.success) throw new BusinessError(400,'invalid_request')
		const { ticket } = parsed.data
		const job = jobs.get(ticket)
		if (!job || job.owner !== viewerId(req) || job.pending || job.expires <= Date.now()) {
			throw new BusinessError(410,'ai_job_expired')
		}
		jobs.delete(ticket)
		if (!commandEnabled) {
			owners.delete(job.owner)
			throw new BusinessError(503,'ai_unavailable')
		}
		return viaCommand(job)
	})
}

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
		if (!job || job.expires <= Date.now() || Boolean(job.pending) !== Boolean(answer)) {
			throw new BusinessError(410,'ai_job_expired')
		}
		jobs.delete(ticket)
		if (answer?.fallback && commandEnabled) return { result:await viaCommand(job), switched:true }
		try {
			// 只在云函数直接交回答案时记录任务模型，服务端备用调用不继承该标记。
			const result = await (answer
				? job.flow.next({ ...answer,cloudModel:job.pending?.model })
				: job.flow.next())
			if (!result.done) {
				job.pending = result.value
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
