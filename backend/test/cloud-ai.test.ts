import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { initialCategories } from '../src/modules/ledger/accounting.ts'
import { setup } from './setup.ts'

const key = randomBytes(32).toString('hex')
process.env.HAKO_AI_BRIDGE_KEY = key
process.env.HAKO_AI_FREE_UNTIL = '2099-01-01T00:00:00Z'
const { evaluateReceipt,recognitionMode } = await import('../src/modules/ledger/recognition.ts')
const { guideFlow } = await import('../src/modules/travel/guide-parser.ts')

test('云识别：按对账结果切换模型，金额冲突、文字转写不自动入账，拒绝时停止', async () => {
	assert.equal(recognitionMode({ 'x-hako-ai':'cloudbase' }),'cloud')
	assert.equal(recognitionMode({}),null)
	const receipt = { merchant:'花园商店',spentAt:'2024-12-01T11:30',paidCents:1200,grossCents:null,
		certain:true,discountCents:0,candidates:[],category:'买菜',items:[] }
	const start = () => evaluateReceipt('test',initialCategories,true)
	const flow = start()
	const first = await flow.next()
	assert.ok(!first.done && first.value.model === 'hy4-flash')
	const second = await flow.next({ text:JSON.stringify({ ...receipt,certain:false,paidCents:1600 }),stop:false })
	assert.ok(!second.done && second.value.model === 'hy4')
	const result = await flow.next({ text:JSON.stringify(receipt),stop:false })
	assert.ok(result.done && result.value && !result.value.reliable)
	assert.deepEqual(result.value.candidates,[1200,1600])
	const basket = start()
	await basket.next()
	const items = [{ name:'西红柿',category:'买菜',amountCents:1200 }]
	await basket.next({ text:JSON.stringify({ ...receipt,certain:false,items }),stop:false })
	const partial = await basket.next({ text:JSON.stringify(receipt),stop:false })
	assert.ok(partial.done && partial.value && !partial.value.reliable)
	assert.deepEqual(partial.value.items,items)
	const unclear = start()
	await unclear.next()
	await unclear.next({ text:JSON.stringify({ ...receipt,certain:false }),stop:false })
	const conflict = await unclear.next({ text:JSON.stringify({ ...receipt,certain:false,paidCents:1800 }),stop:false })
	assert.ok(conflict.done && conflict.value && !conflict.value.reliable)
	assert.deepEqual(conflict.value.candidates,[1200,1800])
	const ocr = start()
	await ocr.next()
	await ocr.next({ text:'{}',stop:false })
	const third = await ocr.next({ text:'invalid',stop:false })
	assert.ok(!third.done && third.value.ocr)
	const manual = await ocr.next({ text:'实付 12.00',stop:false })
	assert.ok(manual.done && manual.value?.amountCents === 1200 && !manual.value.reliable)
	const denied = start()
	await denied.next()
	assert.deepEqual(await denied.next({ text:'',stop:true }),{ done:true,value:null })
})

test('云识别：跨轮保留明确的实付和分类疑点，不将正常优惠前合计当作第二个实付', async () => {
	const drink = { name:'咖啡',category:'饮品',amountCents:1650 }
	const receipt = { merchant:'花园商店',spentAt:'2024-12-01T11:30',paidCents:2630,grossCents:2930,
		certain:true,discountCents:300,candidates:[],category:'买菜',
		items:[{ name:'鸡蛋',category:'买菜',amountCents:1280 },drink] }
	async function check(change: object) {
		const flow = evaluateReceipt('test',initialCategories,true)
		await flow.next()
		const second = await flow.next({ text:JSON.stringify({ ...receipt,...change }),stop:false })
		assert.ok(!second.done && second.value.model === 'hy4')
		const result = await flow.next({ text:JSON.stringify(receipt),stop:false })
		assert.ok(result.done && result.value)
		return result.value
	}
	const ambiguous = await check({ candidates:[2930] })
	assert.equal(ambiguous.reliable,false)
	assert.deepEqual(ambiguous.candidates,[2630,2930])
	const another = await check({ candidates:[2300] })
	assert.equal(another.reliable,false)
	assert.ok(another.candidates.includes(2300))
	const corrected = await check({ items:[receipt.items[0],{ ...drink,category:'买菜' }] })
	assert.equal(corrected.reliable,false)
	assert.equal(corrected.items[1].category,'饮品')
	const discount = await check({ certain:false })
	assert.equal(discount.reliable,true)
	assert.deepEqual(discount.candidates,[2630,2930])
})

test('攻略来源只标记实际产生站点的模型', async () => {
	const run = async (text: string) => {
		const flow = guideFlow('第 1 天：故宫博物院')
		await flow.next()
		const result = await flow.next({ text, stop: false, viaCommand: true })
		assert.ok(result.done)
		return result.value
	}
	const valid = await run(JSON.stringify({ spots: [{ name: '故宫博物院', day: 0, minutes: 90, note: '' }] }))
	assert.equal(valid.byAi, true)
	assert.equal(valid.provider, 'mimo')
	assert.equal(valid.cloudModel, undefined)
	const invalid = await run('{"spots":[]}')
	assert.equal(invalid.byAi, false)
	assert.equal(invalid.provider, undefined)
})

test('攻略解析：微信提交云任务，保留分天、停留和备注，模型失败时明确标注规则结果', async t => {
	const { base,register,call } = await setup(t)
	const token = await register('guide_tester')
	const data = { city:'北京',text:'第1天：景山公园\n第2天：天坛公园' }
	await call('travel/parse-guide',401,data)
	const start = async () => {
		const response = await fetch(base+'travel/parse-guide',{
			method:'POST',body:JSON.stringify(data),
			headers:{ 'content-type':'application/json','x-hako-ai':'cloudbase',authorization:'Bearer '+token }
		})
		assert.equal(response.status,200)
		const { cloudTicket } = await response.json()
		assert.equal(typeof cloudTicket,'string')
		const question = (await call('ai/next',200,{ ticket:cloudTicket },key)).payload
		assert.equal(question.model,'hy4-flash')
		assert.match(question.prompt,/景山公园/)
		return question.ticket
	}
	const spots = [
		{ name:'景山公园',day:0,minutes:45,note:'登万春亭' },
		{ name:'天坛公园',day:1,minutes:90,note:'看祈年殿' }
	]
	const finish = async (text:string,stop = false) =>
		(await call('ai/next',200,{ ticket:await start(),answer:{ text,stop } },key)).payload.result
	assert.deepEqual(await finish(JSON.stringify({ spots })),{ byAi:true,cloudModel:'hy4-flash',spots })
	const local = (await call('travel/parse-guide',200,data,token)).payload
	assert.equal(local.byAi,false)
	assert.deepEqual(local.spots.map((s:{ day:number }) => s.day),[0,1])
	assert.deepEqual(await finish('invalid'),local)
	assert.deepEqual(await finish('',true),local)
})

test('云函数回调：单次票据、越权拒绝、模型重排校验、版本变化与本地回退', async t => {
	const { base,register,call } = await setup(t)
	const a = await register('aicloud_a')
	const b = await register('aicloud_b')
	const { code,invitationId } = (await call('couples/invitations',201,{},a)).payload
	const { id } = (await call('couples/invitations/accept',201,{ code,invitationId },b)).payload
	const root = 'couples/' + id + '/travel/trips'
	const stops = [0,2,1,3].map(n => ({ place:{ name:'地点'+n,latitude:30+n,longitude:110,address:'' },
		at:'',note:'隐私备注',minutes:20 }))
	const trip = { title:'周末',startDate:'2027-01-01',days:[{ origin:null,loop:false,stops }] }
	const path = root + '/' + (await call(root,201,trip,a)).payload.id
	const params = { version:1,day:0,ai:true }
	await call(path+'/suggestion',503,params,b)
	const request = async () => {
		const r = await fetch(base+path+'/suggestion',{ method:'POST',body:JSON.stringify(params),
			headers:{ 'content-type':'application/json','x-hako-ai':'cloudbase',authorization:'Bearer '+b } })
		assert.equal(r.status,200)
		return (await r.json()).cloudTicket
	}
	const next = async (ticket:string,text?:string) => (await call('ai/next',200,
		{ ticket,answer:text === undefined ? undefined : { text,stop:false } },key)).payload
	const ticket = await request()
	await call('ai/resume',410,{ ticket },a)
	await call('ai/next',401,{ ticket },a)
	await call('ai/next',410,{ ticket,answer:{ text:'',stop:false } },key)
	const first = await next(ticket)
	await call('ai/resume',410,{ ticket:first.ticket },b)
	assert.doesNotMatch(first.prompt,/地点0|隐私备注/)
	await call('ai/next',410,{ ticket },key)
	const second = await next(first.ticket,'{"order":[0,1,2,3]}')
	assert.equal(second.model,'hy4')
	const local = (await next(second.ticket,'{"order":[1,2,0,3]}')).result
	assert.deepEqual(local.order,[0,2,1,3])
	assert.equal(local.byAi,false)
	const good = await next(await request())
	assert.equal((await next(good.ticket,'{"order":[0,2,1,3]}')).result.byAi,true)
	const stale = await next(await request())
	await call(path,200,{ ...trip,version:1 },a)
	await call('ai/next',409,{ ticket:stale.ticket,answer:{ text:'{"order":[0,2,1,3]}',stop:false } },key)
})
