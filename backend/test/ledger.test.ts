import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { fromOcr, initialCategories, reconcile, shares, total } from '../src/modules/ledger/accounting.ts'
import { setup } from './setup.ts'

test('小票按实付对账，异常与 OCR 结果待核对，优惠和退款分摊不丢分', () => {
	const receipt = {
		merchant: '永辉超市',spentAt: '2024-06-18T18:32',paidCents: 5850,grossCents: 6850,discountCents: 1000,
		category: '买菜',certain: true,candidates: [],
		items: [{ name: '西红柿',category: '买菜',amountCents: 5200 },{ name: '咖啡',category: '饮品',amountCents: 1650 }]
	}
	const found = reconcile(receipt,initialCategories)
	assert.ok(found?.reliable)
	assert.equal(found.amountCents,5850)
	const payment = { ...receipt,items: [],grossCents: null,discountCents: 0 }
	assert.equal(reconcile(payment,initialCategories)?.reliable,true)
	assert.equal(reconcile({ ...payment,paidCents: null },initialCategories)?.reliable,false)
	const allocations = shares({ ...found,refunds: [{ amountCents: 133,id: 'r',authorId: 'test',note: '',spentAt: receipt.spentAt }] })
	assert.equal(total(allocations),5717)
	assert.equal(allocations[1].category,'饮品')
	for (const change of [{ paidCents: 6850 },{ candidates: [4800] },{ spentAt: null },{ items: receipt.items.slice(0,1) },{ category: '不存在' }]) {
		assert.equal(reconcile({ ...receipt,...change },initialCategories)?.reliable,false)
	}
	assert.equal(reconcile({ items: [] },initialCategories),null)
	assert.equal(reconcile({ ...receipt,candidates: [6850] },initialCategories)?.reliable,false)
	const wrong = { ...receipt.items[1],name:'咖啡 350ml',category:'买菜' }
	const mixed = { ...receipt,items:[receipt.items[0],wrong] }
	const checked = reconcile(mixed,initialCategories)
	assert.equal(checked?.reliable,false)
	assert.equal(checked?.items[1].category,'饮品')
	const custom = reconcile({ ...mixed,items: [receipt.items[0],{ ...wrong,category:'下午茶' }] },
		[...initialCategories,{ name:'下午茶',icon:'☕',quick:false }])
	assert.equal(custom?.items[1].category,'下午茶')
	assert.deepEqual(fromOcr('合计 68.50\n实付 ￥58.50')?.candidates,[6850,5850])
	assert.equal(fromOcr('合计 29.30 实付 26.30')?.amountCents,2630)
	assert.equal(fromOcr('余额 ¥99 实付金额：￥１，２３４．５６')?.amountCents,123456)
	assert.equal(fromOcr('应付 12.00')?.amountCents,0)
	assert.equal(fromOcr('实付 1,23.45'),null)
	assert.equal(fromOcr('实付 12.00 实收 11.00')?.amountCents,0)
	assert.equal(fromOcr('实付 ￥58.50')?.reliable,false)
})

test('双人账本：代记、并发修改、跨月退款、凭证撤销、重复检查和空间隔离', async t => {
	const { register,call,db } = await setup(t,false,true)
	const a = await register('ledger_alice')
	const b = await register('ledger_bob')
	const c = await register('ledger_other')
	const invite = (await call('couples/invitations',201,{},a)).payload
	const { id } = (await call('couples/invitations/accept',201,{ code: invite.code,invitationId: invite.invitationId },b)).payload
	const root = 'couples/' + id + '/ledger'
	const read = async (token: string,month = '2024-06',status = 200) => (await call(root + '?month=' + month,status,undefined,token)).payload
	const post = async (token: string,path: string,data: object,status = 200,method = 'POST') =>
		(await call(root + '/' + path,status,data,token,method)).payload
	const { userId,partnerId,categories } = await read(a)
	await read(c,'2024-06',404)
	await post(b,'budget',{ month: '2024-06',cents: 300000 },200,'PUT')
	await post(a,'categories',{ categories: [...categories,{ name: '烘焙',icon:'🍞',quick:false }],version: 0 },200,'PUT')
	const imageId = (await db.query(`INSERT INTO images(user_id,space_id,purpose,state,visibility,mime,bytes,expires_at)
		VALUES ($1,$2,'receipt','ready','private','image/png',55,now()) RETURNING id`, [userId,id])).rows[0].id
	const fields = { payerId: partnerId,category: '饮品',amountCents: 2800,note: '两杯咖啡',spentAt: '2024-06-18T09:16',imageIds: [imageId] }
	const input = { ...fields,clientId: randomUUID() }
	await post(b,'bills',input,400)
	const bill = await post(a,'bills',input)
	assert.equal(bill.authorId,userId)
	assert.equal(bill.payerId,partnerId)
	assert.equal((await post(a,'bills',input)).id,bill.id)
	assert.equal((await read(b)).netCents,2800)
	await call('images/' + imageId,200,undefined,b)
	const thread = 'bills/' + bill.id + '/messages'
	const content = { clientId: randomUUID(),content: '是这家店吗？' }
	await post(a,thread,{ ...content,content: ' ' },400)
	await db.query(`INSERT INTO reminders(space_id,user_id,kind,subject_id,due_at,event_date,template_id,status)
		SELECT $1,person,'message',$2,now(),current_date,'test-template','waiting' FROM unnest($3::text[]) AS person`,
		[id,bill.id,[userId,partnerId]])
	const status = async (uid: string) => (await db.query('SELECT status FROM reminders WHERE user_id=$1 AND subject_id=$2',[uid,bill.id])).rows[0].status
	await post(a,thread,content)
	assert.equal(await status(userId),'waiting')
	assert.equal(await status(partnerId),'pending')
	await db.query("UPDATE reminders SET status='waiting' WHERE user_id=$1",[partnerId])
	assert.equal((await post(a,thread,content)).length,1)
	assert.equal(await status(partnerId),'waiting')
	const messages = (await call(root + '/' + thread,200,undefined,b)).payload
	assert.equal(messages[0].authorId,userId)
	assert.equal(messages[0].content,content.content)
	assert.deepEqual(Object.keys(messages[0]).sort(),['authorId','content','createdAt','id'])
	await call(root + '/' + thread,404,undefined,c)
	await post(c,thread,content,404)
	assert.equal((await post(b,thread,{ clientId: randomUUID(),content: '对的' })).length,2)
	const key = { id: bill.id,version: 1 }
	await post(b,'save',{ ...fields,...key,note: '两杯拿铁' })
	await post(a,'save',{ ...fields,...key },409)
	const refund = { id: bill.id,version: 2,amountCents: 1400,note: '退一杯',spentAt: '2024-07-01T10:00' }
	const first = await post(a,'refund',refund)
	assert.equal((await read(a,'2024-07')).netCents,0)
	assert.equal((await read(b)).netCents,1400)
	assert.equal((await read(b)).budgetCents,300000)
	await post(a,'save',{ ...fields,...key,version: 3,amountCents: 1300 },409)
	await post(a,'refund',{ ...refund,version: 3,amountCents: 1401 },409)
	await post(b,'refund',{ ...refund,version: first.version })
	assert.equal((await read(a)).netCents,0)
	await post(b,'undo-refund',{ ...key,version: 4,refundId: first.refunds[0].id })
	await post(a,'remove',{ ...key,version: 5 })
	await call(root + '/' + thread,404,undefined,b)
	await call('images/' + imageId,404,undefined,b)
	assert.equal((await read(b)).netCents,0)
	await post(a,'restore',{ ...key,version: 6 })
	await call('images/' + imageId,200,undefined,b)
	assert.equal((await read(b)).netCents,1400)

	// A persisted scan awaiting confirmation must be checked against both members again at commit.
	const batchId = randomUUID()
	const pending = (await db.query(`INSERT INTO ledger_bills(space_id,author_id,payer_id,client_id,batch_id,status,spent_at,amount_cents,category,note)
		VALUES ($1,$2,$2,$3,$4,'review',$5,2800,'饮品','') RETURNING id`,[id,partnerId,randomUUID(),batchId,fields.spentAt])).rows[0].id
	assert.equal((await read(a)).pending.length,0)
	assert.equal((await read(b)).pending.length,1)
	const review = { ...fields,id: pending,imageIds: [],version: 1 }
	await post(a,'save',review,404)
	await post(b,'bills/' + pending + '/messages',content,404)
	const duplicate = await post(b,'save',review)
	assert.equal(duplicate.duplicateId,bill.id)
	assert.equal((await read(a)).netCents,1400)
	const saved = await post(b,'save',{ ...review,version: 2,force: true })
	assert.equal((await read(a)).netCents,4200)
	await post(b,'undo-batch',{ batchId,bills: [{ id: pending,version: saved.version }] })
	assert.equal((await read(a)).netCents,1400)
	await call('couples/' + id + '/unlink',200,{ confirm: true },b)
	await read(a,'2024-06',404)
	await read(b,'2024-06',404)
})
