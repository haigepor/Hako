import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes,randomUUID } from 'node:crypto'
import { setup } from './setup.ts'

const key = randomBytes(32).toString('hex')
process.env.HAKO_AI_BRIDGE_KEY = key
process.env.HAKO_AI_FREE_UNTIL = '2099-01-01T00:00:00Z'
delete process.env.COMMAND_CODE_API_KEY
const { supportedAmount } = await import('../src/modules/ledger/voice.ts')

test('口述金额必须与原句中的完整实付金额一致', () => {
	assert.ok(supportedAmount('坐地铁花了三元',300))
	assert.ok(supportedAmount('咖啡十六元五角',1650))
	assert.ok(supportedAmount('午饭16.5元',1650))
	assert.ok(supportedAmount('买菜２３块５毛',2350))
	assert.ok(!supportedAmount('午饭112元',1200))
	assert.ok(!supportedAmount('买了两杯',200))
	assert.ok(!supportedAmount('买菜20元5毛',2000))
	assert.ok(!supportedAmount('咖啡16元打车18元',1600))
})

test('口述批次：分笔共享，冲突待核对，重放不重复入账，越权不可见', async t => {
	const { base,call,register } = await setup(t)
	const a = await register('speaker')
	const b = await register('partner')
	const c = await register('outsider')
	const { code,invitationId } = (await call('couples/invitations',201,{},a)).payload
	const { id } = (await call('couples/invitations/accept',201,{ code,invitationId },b)).payload
	const path = 'couples/'+id+'/ledger'
	const input = { text:'早餐十二元，地铁3元',batchId:randomUUID(),auto:true }
	const submit = async (token:string,data=input,status=200) => {
		const res = await fetch(base+path+'/voice',{ method:'POST',body:JSON.stringify(data),
			headers:{ 'content-type':'application/json','x-hako-ai':'cloudbase',authorization:'Bearer '+token } })
		assert.equal(res.status,status)
		return res.json()
	}
	const expenses = [
		{ quote:'早餐十二元',name:'早餐',amountCents:1200,category:'餐饮',certain:true },
		{ quote:'地铁3元',name:'地铁',amountCents:3000,category:'交通',certain:true }
	]
	const finish = async (ticket:string) => {
		const q = (await call('ai/next',200,{ ticket },key)).payload
		assert.equal(q.model,'hy4-flash')
		const answer = { text:JSON.stringify({ complete:true,expenses }),stop:false }
		return (await call('ai/next',200,{ ticket:q.ticket,answer },key)).payload.result
	}
	await submit(c,input,404)
	const [posted,review] = await finish((await submit(a)).cloudTicket)
	assert.equal(posted.status,'posted')
	assert.equal(review.status,'review')
	await call(path+'/bills/'+review.id,404,undefined,b)
	const other = (await call(path+'?month='+posted.spentAt.slice(0,7),200,undefined,b)).payload
	assert.equal(other.netCents,1200)
	assert.equal(other.pending.length,0)
	assert.equal((await submit(a)).length,2)
	const repeated = await finish((await submit(b,{ ...input,batchId:randomUUID() })).cloudTicket)
	assert.equal(repeated[0].duplicateId,posted.id)
	assert.equal(repeated[0].status,'duplicate')
	await call(path+'/undo-batch',200,{ batchId:input.batchId,bills:[{ id:posted.id,version:posted.version }] },a)
	await submit(a,input,409)
})
