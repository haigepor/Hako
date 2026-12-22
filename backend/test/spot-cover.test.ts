import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { spotThumbnail, validateMapCover } from '../src/modules/travel/spot-cover.ts'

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

test('列表缩略图裁成三倍屏方图，不改变原图或放大小图', async () => {
	const original = await sharp({
		create: { width: 720, height: 960, channels: 3, background: '#217ea3' }
	}).jpeg().toBuffer()
	const [a,b] = await Promise.all([spotThumbnail(original), spotThumbnail(original)])
	assert.equal(a, b)
	const thumb = await sharp(a).metadata()
	assert.deepEqual([thumb.format, thumb.width, thumb.height], ['webp', 192, 192])
	const full = await sharp(original).metadata()
	assert.deepEqual([full.format, full.width, full.height], ['jpeg', 720, 960])
	const small = await sharp(original).resize(96, 96).toBuffer()
	assert.equal((await sharp(await spotThumbnail(small)).metadata()).width, 96)
})
