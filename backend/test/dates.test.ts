import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { today, shift } from '../src/modules/dates/calendar.ts'
import { setup } from './setup.ts'

test('纪念日：同空间编辑、未配置提醒、归档与解除关联', async t => {
	const { call, register } = await setup(t)
	const a = await register('dates_a')
	const b = await register('dates_b')
	const c = await register('dates_outsider')
	const { code, invitationId } = (await call('couples/invitations', 201, {}, a)).payload
	const space = 'couples/' + (await call('couples/invitations/accept', 201, { code, invitationId }, b)).payload.id
	const dates = space + '/dates'
	const day = today()
	const get = async (path = dates) => (await call(path, 200, undefined, b)).payload
	assert.deepEqual((await get()).items, [])
	await call(dates, 404, undefined, c)
	await call(space + '/anniversary', 200, { anniversary: day }, a, 'PUT')
	const first = await get()
	assert.equal(first.items[0].id, 'love')
	assert.equal(first.milestones[0].days, 519)
	await call(dates + '/love', 400, { version: 1, title: '覆盖周年' }, a)
	await call(space + '/anniversary', 200, { anniversary: shift(day,-1) }, a, 'PUT')
	assert.equal((await get()).milestones[0].days, 518)
	const location = { name: '散步的公园', address: '湖畔', latitude: 22, longitude: 113 }
	const fields = { title: '去听音乐会', kind: 'countdown', startDate: day, cadence: 'once',
		cover: 'gift', pinned: true, coverImageId: null, location }
	await call(dates, 400, { ...fields, startDate: '2025-02-29' }, b)
	await call(dates, 400, { ...fields, location: { ...location, latitude: 120 } }, b)
	await call(dates, 404, { ...fields, coverImageId: randomUUID() }, b)
	const row = (await call(dates, 201, fields, a)).payload
	const path = dates + '/' + row.id
	assert.deepEqual((await get()).items[0].location, location)
	const trip = (await call(space + '/travel/trips', 201, {
		title: '看演出', startDate: day, days: [{ origin: null, loop: false, stops: [] }]
	}, b)).payload
	await call(path, 404, { version: 1, tripId: randomUUID() }, b)
	await call(path, 200, { version: 1, tripId: trip.id }, b)
	await call(path, 409, { version: 1, title: '冲突' }, a)
	assert.equal((await get()).items[0].tripTitle, trip.title)
	const reminder = { version: 2, eventDate: day, advance: 1, time: '09:00' }
	await call(path + '/reminder', 400, reminder, a, 'PUT')
	await call(path + '/reminder', 200, { ...reminder, advance: null }, b, 'PUT')
	for (const kind of ['anniversary','birthday','countdown']) {
		const eventDate = shift(day,2)
		const future = (await call(dates, 201, { ...fields, kind, pinned: false, startDate: eventDate }, a)).payload
		const pending = { ...reminder, version: 1, eventDate }
		const result = await call(dates + '/' + future.id + '/reminder', 503, pending, a, 'PUT')
		assert.equal(result.payload.error, 'reminder_not_configured')
	}
	const body = { clientId: randomUUID(), body: '一起听了最爱的歌', dateLink: { dateId: row.id, day } }
	await call(space + '/records', 400, { ...body, draft: true }, a)
	const story = (await call(space + '/records', 201, body, a)).payload
	assert.equal((await get(path + '/records')).items[0].id, story.id)
	await call(path, 200, { version: 2, archived: true }, b)
	assert.equal((await get()).archived[0].id, row.id)
	await call(path, 200, { version: 3, archived: false }, a)
	await call(path + '?version=4&confirm=true', 200, undefined, b, 'DELETE')
	assert.equal((await get(space + '/records/' + story.id)).id, story.id)
	assert.equal((await get(space + '/travel/trips')).items[0].id, trip.id)
	await call(space + '/unlink', 200, { confirm: true }, a)
	await call(dates, 404, undefined, b)
})
