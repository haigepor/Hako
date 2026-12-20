import assert from 'node:assert/strict'
import { test } from 'node:test'
import { occurrence, reminderTime, shift } from '../src/modules/dates/calendar.ts'

test('公历重复按原始日计算，跨年、闰日与月底不漂移', () => {
	assert.deepEqual(occurrence('2024-02-29','yearly','2025-02-28'), { eventDate: '2025-02-28', days: 0 })
	assert.equal(occurrence('2024-02-29','yearly','2028-02-01').eventDate, '2028-02-29')
	assert.equal(occurrence('2025-01-31','monthly','2025-02-01').eventDate, '2025-02-28')
	assert.equal(occurrence('2025-01-31','monthly','2025-03-01').eventDate, '2025-03-31')
	assert.equal(occurrence('2025-01-01','monthly','2025-12-30').eventDate, '2026-01-01')
	assert.equal(occurrence('2025-01-01','once','2025-01-02').days, -1)
	assert.equal(occurrence('2027-03-01','yearly','2025-08-30').eventDate, '2027-03-01')
})

test('交往当天为第 1 天，提醒按北京时间跨年', () => {
	assert.equal(shift('2025-05-20', 519), '2026-10-21')
	assert.equal(reminderTime('2027-01-01',1,'07:30').toISOString(), '2026-12-30T23:30:00.000Z')
})
