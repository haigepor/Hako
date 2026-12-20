import type { FastifyInstance } from 'fastify'
import { config } from '../../config.ts'
import { orm } from '../../db.ts'
import { viewerId } from '../auth/http.ts'
import { lockSpace } from '../families/couples.ts'
import { dispatch } from './dispatch.ts'
import { messageSubscription, subscribeActivity } from './activity.ts'
import { templates, tripReminder } from './service.ts'

type Params = { id:string; tripId:string }
type Body = { version:number; enabled:boolean }
const uuid = { type:'string',format:'uuid' }
const common = { tags:['微信订阅'], security:[{bearerAuth:[]}] }
const params = { type:'object',properties:{ id:uuid,tripId:uuid },required:['id','tripId'] }
const path = '/api/couples/:id/travel/trips/:tripId/reminder'

export async function notificationRoutes(app: FastifyInstance) {
	app.get('/api/users/me/subscriptions', {schema:common}, async () => ({
		message:templates.message?.template ?? null, menu:templates.menu?.template ?? null,
		anniversary:templates.date?.template ?? null, trip:templates.trip?.template ?? null,
		birthday:templates.birthday?.template ?? null, countdown:templates.countdown?.template ?? null
	}))
	app.get<{ Params:{id:string;billId:string} }>('/api/couples/:id/subscriptions/message/:billId',{
		schema:{ ...common,params:{ type:'object',properties:{id:uuid,billId:uuid},required:['id','billId'] } }
	}, async request => {
		const user = viewerId(request)
		const { id,billId } = request.params
		return orm.transaction(async tx => {
			await lockSpace(tx,user,id,'share')
			return messageSubscription(tx,id,user,billId)
		})
	})
	app.post<{ Params:{id:string}; Body:{kind:'menu'|'message';subjectId:string} }>('/api/couples/:id/subscriptions',{
		schema:{...common,params:{type:'object',properties:{id:uuid},required:['id']},body:{
			type:'object',additionalProperties:false,required:['kind','subjectId'],
			properties:{kind:{type:'string',enum:['menu','message']},subjectId:uuid}
		}}
	}, async req => {
		const user = viewerId(req)
		return orm.transaction(async tx => {
			await lockSpace(tx,user,req.params.id)
			return subscribeActivity(tx,req.params.id,user,req.body.kind,req.body.subjectId)
		})
	})
	app.get<{Params:Params}>(path,{schema:{ ...common,params }},async request => {
		const { id,tripId } = request.params
		const user = viewerId(request)
		return orm.transaction(async tx => {
			await lockSpace(tx,user,id,'share')
			return tripReminder(tx,user,id,tripId)
		})
	})
	app.put<{Params:Params;Body:Body}>(path,{schema:{ ...common,params,body:{
		type:'object',additionalProperties:false,required:['version','enabled'],
		properties:{ version:{type:'integer',minimum:1},enabled:{type:'boolean'} }
	}}},async request => {
		const { id,tripId } = request.params
		const user = viewerId(request)
		return orm.transaction(async tx => {
			await lockSpace(tx,user,id)
			return tripReminder(tx,user,id,tripId,request.body)
		})
	})
	if (!config.DATABASE_URL || !Object.values(templates).some(Boolean)) return
	let running: Promise<void> | undefined
	const timer = setInterval(() => {
		if (!running) running = dispatch().catch(() => app.log.error('Reminder delivery unavailable'))
			.finally(() => { running = undefined })
	},15000)
	timer.unref()
	app.addHook('onClose',async () => {
		clearInterval(timer)
		await running
	})
}
