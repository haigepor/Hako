import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { validateMapCover } from '../src/modules/travel/spot-cover.ts'

test('纯色景点标记按缺图处理，同一图片用作地图封面时不拦截', async () => {
	const marker = await sharp({
		create: { width: 120, height: 120, channels: 3, background: '#002144' }
	}).jpeg().toBuffer()
	await assert.rejects(validateMapCover('1', marker), { statusCode: 404, message: 'map_cover_not_found' })
	await validateMapCover(undefined, marker)
})

test('容忍 2 级色差，但保留有明显细节的景点缩略图', async () => {
	const thumbnail = (blue: number) => sharp(Buffer.from([0, 33, 66, 0, 33, blue]), {
		raw: { width: 2, height: 1, channels: 3 }
	}).png().toBuffer()
	await assert.rejects(validateMapCover('2', await thumbnail(68)), { statusCode: 404 })
	await validateMapCover('3', await thumbnail(180))
})
