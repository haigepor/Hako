import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setup } from './setup.ts'
import { decodeLine, optimize } from '../src/modules/travel/planner.ts'
import { itinerary, wishKey } from '../src/modules/travel/itinerary.ts'
import { parseGuideFallback } from '../src/modules/travel/guide-parser.ts'

const start = { name: '起点', latitude: 21.2, longitude: 110.3, address: '' }
const stops = [0, 2, 1, 3].map(n => ({
	place: { ...start, name: '站点' + n, latitude: start.latitude + n / 100 },
	minutes: 45, at: '', note: '只对彼此可见'
}))
const day = { origin: null, loop: false, stops }

test('腾讯纬经差分解压及行程约束', async () => {
	const points = decodeLine([50.243916,127.496637,-345,-1828,19867,-26154])
	assert.equal(points[2].latitude.toFixed(6), '50.263438')
	assert.equal(points[2].longitude.toFixed(6), '127.468655')
	assert.throws(() => decodeLine([20, 120, 5]), /route_invalid/)
	assert.throws(() => decodeLine([20, 120, 5, '1']), /route_invalid/)
	const parsed = parseGuideFallback('Day1: 故宫 → 景山公园 → 南锣鼓巷\nDay2: 颐和园、圆明园')
	assert.deepEqual(parsed.map(s => [s.name, s.day]), [
		['故宫', 0], ['景山公园', 0], ['南锣鼓巷', 0], ['颐和园', 1], ['圆明园', 1]
	])
	const best = await optimize(day)
	assert.deepEqual(best.order, [0, 2, 1, 3])
	assert.ok(best.before > best.after)
	const fixed = { ...day, stops: stops.map((s,i) => i === 1 ? { ...s, at: '15:00' } : s) }
	assert.deepEqual((await optimize(fixed)).order, [0, 1, 2, 3])
	await assert.rejects(optimize(fixed, async prompt => {
		assert.ok(!prompt.includes('站点1') && !prompt.includes('只对彼此可见') && !prompt.includes('110.3'))
		return '{"order":[0,2,1,3]}'
	}), /suggestion_invalid/)
})

test('行程分日仅填空白日，保留预约，模型只收编号与约束', async () => {
	const blank = { origin:null,loop:false,stops:[] }
	const fixed = { ...blank,stops:[{ ...stops[0],place:{ ...start,name:'固定预约' },at:'13:00' }] }
	const days = [{ ...blank,origin:start,loop:true },fixed,blank]
	const places = stops.map(s => s.place)
	const original = structuredClone(days)
	const local = await itinerary(days,places,2,'slow',false).next()
	assert.ok(local.done)
	assert.equal(local.value.byAi,false)
	assert.deepEqual(local.value.days.map(d => d.index),[0,2])
	assert.deepEqual(local.value.days.map(d => d.stops.map(s => s.time)),[['10:00','14:30'],['10:00','14:30']])
	assert.ok(local.value.days.flatMap(d => d.stops).every(s => s.minutes === 120))
	const groups = local.value.days.map(d => d.stops.map(s => s.pick))
	assert.deepEqual(groups.flat().sort(),[0,1,2,3])
	assert.deepEqual(days,original)
	for (const answer of [
		{ text:JSON.stringify({days:groups}),stop:false },
		{ text:'{"days":[[0,1],[2,2]]}',stop:false },
		{ text:'{"days":[[0,1],[2,4]]}',stop:false },
		{ text:'{"days":[[0,1,2],[3]]}',stop:false },
		{ text:'拒绝',stop:true }
	]) {
		const flow = itinerary(days,places,2,'slow',true)
		const question = await flow.next()
		assert.ok(!question.done)
		assert.equal(question.value.model,'hy4-flash')
		assert.doesNotMatch(question.value.prompt,/站点0|固定预约|私密|只对彼此|110\.3|21\.2/)
		const result = await flow.next(answer)
		assert.ok(result.done)
		assert.deepEqual(result.value.days,local.value.days)
		assert.equal(result.value.byAi,answer.text === JSON.stringify({days:groups}))
	}
	await assert.rejects(itinerary(days,places,1,'slow',false).next(),/itinerary_capacity/)
	await assert.rejects(itinerary(days,[fixed.stops[0].place],1,'regular',false).next(),/duplicate_stop/)
})

test('个人行程：配对不公开，主动分享创建独立副本，解绑不影响原件',async t=>{
	const { register,call } = await setup(t)
	const a = await register('solo_a')
	const b = await register('solo_b')
	const path = 'travel/trips'
	const draft = { title:'一个人的周末',startDate:'2027-05-01',days:[day] }
	await call(path,401)
	const mine = (await call(path,201,draft,a)).payload
	assert.equal(mine.spaceId,null)
	const edit = path+'/'+mine.id
	const patch = { version:1,day:0,index:0,note:'东门集合',minutes:70,at:'09:20' }
	await call(edit+'/stop-note',409,patch,b)
	await call(edit+'/delete',409,{version:1},b)
	const saved = (await call(edit+'/stop-note',200,patch,a)).payload
	assert.equal(saved.days[0].stops[0].note,patch.note)
	await call(edit,409,{...draft,version:1},a)
	await call(edit+'/suggestion',200,{version:2,day:0,ai:false},a)
	const invite = (await call('couples/invitations',201,{},a)).payload
	const { id } = (await call('couples/invitations/accept',201,{ code:invite.code,invitationId:invite.invitationId },b)).payload
	const shared = 'couples/'+id+'/travel/trips'
	const share = shared+'/'+mine.id+'/share'
	assert.deepEqual((await call(path,200,undefined,b)).payload.items,[])
	assert.deepEqual((await call(shared,200,undefined,b)).payload.items,[])
	await call(shared+'/'+mine.id,409,{...draft,version:2},b)
	await call(share,404,{version:2},b)
	await call(share,409,{version:1},a)
	const copy = (await call(share,201,{version:2},a)).payload
	assert.notEqual(copy.id,mine.id)
	assert.deepEqual(copy.days,saved.days)
	assert.equal(copy.spaceId,id)
	assert.equal('sourceTripId' in copy,false)
	assert.equal('ownerId' in copy,false)
	assert.equal((await call(path,200,undefined,a)).payload.items[0].sharedId,copy.id)
	await call(shared+'/'+copy.id,200,{...draft,title:'两人周末',version:1},b)
	assert.equal((await call(share,200,{version:2},a)).payload.title,'两人周末')
	assert.equal((await call(shared,200,undefined,b)).payload.items.length,1)
	assert.equal((await call(path,200,undefined,a)).payload.items[0].title,draft.title)
	await call(shared+'/'+copy.id+'/delete',200,{version:2},b)
	assert.equal((await call(path,200,undefined,a)).payload.items[0].sharedId,null)
	await call(share,201,{version:2},a)
	await call('couples/'+id+'/unlink',200,{confirm:true},b)
	await call(share,404,{version:2},a)
	assert.equal((await call(path,200,undefined,a)).payload.items[0].sharedId,null)
	await call(edit,200,{...draft,version:2},a)
	const c = await register('solo_c')
	const next = (await call('couples/invitations',201,{},a)).payload
	const pair = (await call('couples/invitations/accept',201,{ code:next.code,invitationId:next.invitationId },c)).payload
	const nextShared = 'couples/'+pair.id+'/travel/trips'
	assert.deepEqual((await call(nextShared,200,undefined,c)).payload.items,[])
	assert.equal((await call(path,200,undefined,a)).payload.items[0].sharedId,null)
	const newCopy = (await call(nextShared+'/'+mine.id+'/share',201,{version:3},a)).payload
	await call(nextShared,404,undefined,b)
	await call(edit+'/delete',200,{version:3},a)
	assert.deepEqual((await call(path,200,undefined,a)).payload.items,[])
	assert.deepEqual((await call(nextShared,200,undefined,c)).payload.items,[newCopy])
})

test('旅行：双人意向、私密互动、预览、版本冲突与解除隔离', async t => {
	const { register, call } = await setup(t)
	const a = await register('traveler_a')
	const b = await register('traveler_b')
	const c = await register('traveler_c')
	const privatePath = 'travel/stop-notes/guide-zhanjiang'
	const memo = { station:'0:赤坎老街:21.2743:110.3644', version:0, minutes:90, at:'10:30', note:'提前预约\n东门集合' }
	await call(privatePath,401)
	await call(privatePath,400,{...memo,note:'字'.repeat(501)},a)
	await call(privatePath,400,{...memo,at:'24:00'},a)
	assert.deepEqual((await call(privatePath,201,memo,a)).payload,{...memo,version:1})
	await call(privatePath,409,memo,a)
	assert.deepEqual((await call(privatePath,200,undefined,b)).payload.items,[])
	assert.deepEqual((await call(privatePath,200,undefined,a)).payload.items,[{...memo,version:1}])
	const mapNotes = 'travel/stop-notes/map-101148-310'
	const mapDraft = 'travel/map-drafts/map-101148-310'
	const chosen = { spots:[32,11], version:0 }
	await call(mapDraft,400,{ ...chosen, spots:[32,32] },a)
	await call(mapDraft,400,{ ...chosen, spots:Array.from({length:21},(_,i)=>i+1) },a)
	await call(mapDraft,401,chosen)
	await call(mapDraft,201,chosen,a)
	await call(mapDraft,409,chosen,a)
	assert.deepEqual((await call(mapNotes,200,undefined,a)).payload,{items:[],draft:{spots:[32,11],version:1}})
	assert.deepEqual((await call(mapNotes,200,undefined,b)).payload.draft,{spots:[],version:0})
	await call(mapDraft,200,{spots:[],version:1},a)
	assert.deepEqual((await call(mapNotes,200,undefined,a)).payload.draft,{spots:[],version:2})
	const cleared = {...memo,version:1,note:'',at:''}
	await call(privatePath,200,cleared,a)
	await call(privatePath,409,cleared,a)
	assert.deepEqual((await call(privatePath,200,undefined,a)).payload.items,[{...cleared,version:2}])
	const { code, invitationId } = (await call('couples/invitations', 201, {}, a)).payload
	const id = (await call('couples/invitations/accept', 201, { code, invitationId }, b)).payload.id
	const url = 'couples/' + id + '/travel/'
	const wish = { active: true, kind: 'wish', place: start }
	await call(url + 'marks', 404, wish, c)
	await call(url + 'marks', 400, { ...wish, place: { ...start, latitude: 91 } }, a)
	for (const token of [a,a,b]) await call(url + 'marks', 200, wish, token)
	await call(url + 'marks', 200, { kind: 'like', target: 'old-town', active: true }, b)
	await call(url + 'comments', 200, { note: 'old-town', content: '周末有空吗？' }, a)
	const board = (await call(url + 'board', 200, undefined, b)).payload
	assert.equal(board.marks.length, 3)
	assert.equal(board.comments[0].mine, false)
	await call(url + 'marks', 200, { ...wish, active: false }, a)
	assert.equal((await call(url + 'board', 200, undefined, b)).payload.marks.length, 2)
	const trip = { title: '海边散步', startDate: '2027-05-01', days: [day] }
	const result = (await call(url + 'trips', 201, trip, a)).payload
	const path = url + 'trips/' + result.id
	assert.deepEqual((await call(path + '/suggestion', 200, { version: 1, day: 0, ai: false }, b)).payload.order, [0,2,1,3])
	const change = { ...trip, version: 1, title: '一起去散步' }
	assert.equal((await call(path, 200, change, a)).payload.version, 2)
	await call(path, 409, change, b)
	assert.equal((await call(url + 'trips', 200, undefined, b)).payload.items[0].title, change.title)
	const patch = { day:0,index:1,version:2,at:'14:30',minutes:70,note:'取票' }
	await call(path+'/stop-note',404,patch,c)
	await call(path+'/stop-note',400,{...patch,index:19},a)
	await call(path+'/stop-note',200,patch,b)
	await call(path+'/stop-note',409,patch,a)
	const saved = (await call(url+'trips',200,undefined,a)).payload.items[0]
	assert.equal(saved.version,3)
	assert.deepEqual(saved.days[0].stops,stops.map((s,i)=>i===1 ? {...s,minutes:70,at:'14:30',note:'取票'} : s))
	assert.deepEqual((await call(privatePath,200,undefined,b)).payload.items,[])
	const empty = { origin:null,loop:false,stops:[] }
	const multi = (await call(url+'trips',201,{ ...trip,days:[empty,day,empty] },a)).payload
	const planPath = url+'trips/'+multi.id+'/itinerary'
	const other = { ...start,name:'另一站' }
	await call(url+'marks',200,{ ...wish,place:other },a)
	const options = { version:1,count:2,pace:'regular',targets:[wishKey(start),wishKey(other)],ai:true }
	await call(planPath,404,options,c)
	await call(planPath,409,{ ...options,version:2 },a)
	const advice = (await call(planPath,200,options,b)).payload
	assert.equal(advice.byAi,false)
	assert.deepEqual(advice.days,[
		{ index:0,stops:[{ pick:0,time:'09:30',minutes:90 }] },
		{ index:2,stops:[{ pick:1,time:'09:30',minutes:90 }] }
	])
	const unchanged = (await call(url+'trips',200,undefined,a)).payload.items.find((row:{id:string}) => row.id === multi.id)
	assert.deepEqual(unchanged,multi)
	await call(url+'marks',200,{ ...wish,place:other,active:false },a)
	await call(planPath,409,options,b)
	if (!board.roadEnabled) {
		const points = stops.map(({ place: { latitude, longitude } }) => ({ latitude, longitude }))
		await call(url + 'road', 503, { points }, a)
	}
	await call('couples/' + id + '/unlink', 200, { confirm: true }, b)
	await call(path+'/stop-note',404,{...patch,version:3},b)
	await call(url + 'trips', 404, undefined, a)
	await call(planPath,404,options,b)
	await call(url + 'board', 404, undefined, b)
})
