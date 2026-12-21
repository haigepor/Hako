import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import sharp from 'sharp'
import { setup } from './setup.ts'
import { processImage } from '../src/modules/images/process.ts'

const sample = () => sharp(randomBytes(1024 * 768 * 3), {
	raw: { width: 1024, height: 768, channels: 3 }
}).png().toBuffer()

test('图片解码、格式验证、方向校正与 WebP 缩略图', async () => {
	const png = await sample()
	const image = { bytes: png.length, mime: 'image/png', purpose: 'avatar' } as const
	const result = await processImage(image, png)
	assert.equal(result.width, 512)
	assert.equal(result.height, 512)
	assert.ok(result.main.length < png.length)
	assert.equal((await sharp(result.thumb).metadata()).width, 128)
	const small = await sharp(png).resize(240, 80).png().toBuffer()
	const icon = await processImage({ ...image, bytes: small.length }, small)
	assert.deepEqual([icon.width, icon.height], [80, 80])
	const rotated = await sharp(png).withMetadata({ orientation: 6 }).jpeg().toBuffer()
	const cover = await processImage({ bytes: rotated.length, mime: 'image/jpeg', purpose: 'cover' }, rotated)
	assert.deepEqual([cover.width, cover.height], [768, 1024])
	assert.equal((await sharp(cover.main).metadata()).exif, undefined)
	await assert.rejects(processImage({ ...image, mime: 'image/jpeg' }, png), /invalid_image_type/)
	await assert.rejects(processImage(image, png.subarray(5)), /size_mismatch/)
	await assert.rejects(processImage({ ...image, bytes: 3 }, Buffer.from('bad')), /invalid_or_oversized_image/)
})

test('记录大图保留高清细节，列表使用独立缩略图', async () => {
	const photo = await sharp({ create: { width: 4032, height: 3024, channels: 3, background: '#678' } })
		.withMetadata({ orientation: 6 }).jpeg().toBuffer()
	const output = await processImage({ bytes: photo.length, mime: 'image/jpeg', purpose: 'record' }, photo)
	assert.deepEqual([output.width, output.height], [1920, 2560])
	const thumb = await sharp(output.thumb).metadata()
	assert.deepEqual([thumb.width, thumb.height], [480, 640])
	assert.equal((await sharp(output.main).metadata()).exif, undefined)
})

async function upload(form: { uploadUrl: string, fields: Record<string, string> }, data: Buffer) {
	const body = new FormData()
	for (const [key, value] of Object.entries(form.fields)) body.append(key, value)
	body.append('file', new Blob([new Uint8Array(data)], { type: 'image/png' }), 'photo.png')
	const response = await fetch(form.uploadUrl, { method: 'POST', body, redirect: 'error' })
	await response.body?.cancel()
	return response.status
}

const live = { skip: process.env.TEST_OSS !== '1', timeout: 120000 }

test('OSS 伪造图片拒绝、孤立文件回收与配额', live, async t => {
	const { env, db, call, register } = await setup(t, false, true)
	const user = await register('validation_user')
	const bytes = Buffer.from('not an image')
	const body = { purpose: 'step', mime: 'image/png', bytes: bytes.length }
	const { payload: form } = await call('images/uploads', 201, body, user)
	const path = 'images/' + form.id
	assert.equal(await upload(form, bytes), 200)
	await call(path + '/complete', 422, {}, user)
	assert.equal((await call(path, 200, undefined, user)).payload.state, 'deleting')
	await db.query("UPDATE images SET updated_at=now()-interval '11 minutes' WHERE id=$1", [form.id])
	execFileSync(process.execPath, ['--input-type=module', '-e', `
		import { sweep } from './src/modules/images/cleanup.ts'
		import { db } from './src/db.ts'
		await sweep()
		await db.end()
	`], { env })
	await call(path, 404, undefined, user)
	const { payload: me } = await call('users/me', 200, undefined, user)
	await db.query(`INSERT INTO images (user_id,purpose,visibility,mime,bytes,expires_at)
		SELECT $1,'step','private','image/png',8388608,now() FROM generate_series(1,25)`, [me.userId])
	await call('images/uploads', 429, body, user)
})

test('OSS 私有图片、大小约束、跨用户权限与删除', live, async t => {
	const { call, register, base } = await setup(t, false, true)
	const user = await register('image_owner')
	const other = await register('another_user')
	const png = await sample()
	const body = { purpose: 'cover', mime: 'image/png', bytes: png.length }
	await call('images/uploads', 401, body)
	await call('images/uploads', 400, { ...body, bytes: 16777217 }, user)
	await call('images/uploads', 400, { ...body, purpose: 'avatar', visibility: 'private' }, user)
	const { payload: form } = await call('images/uploads', 201, body, user)
	const path = 'images/' + form.id
	try {
		await call(path + '/complete', 404, {}, other)
		await call(path, 404, undefined, other, 'DELETE')
		await call(path + '/complete', 409, {}, user)
		assert.ok([400, 403].includes(await upload(form, png.subarray(1))))
		assert.equal(await upload(form, png), 200)
		assert.equal(await upload(form, png), 409)
		const { payload: image } = await call(path + '/complete', 200, {}, user)
		assert.equal(image.visibility, 'private')
		assert.equal(image.url, '/api/' + path + '/content/main')
		await call(path + '/content/main', 404, undefined, other)
		await call('users/me', 404, { avatarImageId: form.id }, user, 'PATCH')
		for (const [url, width] of [[image.url, 1024], [image.thumbnailUrl, 320]]) {
			const res = await fetch(new URL(url, base), { headers: { authorization: 'Bearer ' + user } })
			assert.equal(res.status, 200)
			assert.match(res.headers.get('cache-control') ?? '', /private, no-store/)
			const info = await sharp(Buffer.from(await res.arrayBuffer())).metadata()
			assert.equal(info.format, 'webp')
			assert.equal(info.width, width)
		}
	} finally {
		await call(path, 200, undefined, user, 'DELETE')
	}
	await call(path, 404, undefined, user)
})

test('OSS 头像直传、绑定、CDN 命中及刷新', live, async t => {
	const { call, register } = await setup(t, false, true)
	const user = await register('avatar_owner')
	const other = await register('another_user')
	const png = await sample()
	const { payload: form } = await call('images/uploads', 201, {
		purpose: 'avatar', mime: 'image/png', bytes: png.length
	}, user)
	const path = 'images/' + form.id
	try {
		assert.equal(await upload(form, png), 200)
		const { payload: image } = await call(path + '/complete', 200, {}, user)
		t.diagnostic('Public test avatar: ' + image.id)
		t.diagnostic('PNG ' + image.bytes + ' → WebP ' + image.mainBytes + ' / ' + image.thumbBytes + ' bytes')
		assert.deepEqual((await call(path + '/complete', 200, {}, user)).payload, image)
		assert.equal(image.state, 'ready')
		assert.equal(image.width, 512)
		assert.equal(image.height, 512)
		assert.ok(image.mainBytes < image.bytes)
		await call('users/me', 404, { avatarImageId: image.id }, other, 'PATCH')
		await call('users/me', 404, { avatarUrl: image.url }, other, 'PATCH')
		const profile = await call('users/me', 200, { avatarImageId: image.id }, user, 'PATCH')
		assert.equal(profile.payload.avatarUrl, image.url)
		assert.equal((await call('auth/get-session', 200, undefined, user)).payload.user.image, image.url)
		await call(path, 409, undefined, user, 'DELETE')
		for (const [url, width] of [[image.url, 512], [image.thumbnailUrl, 128]]) {
			const cache = []
			for (let i = 0; i < 3; i++) {
				const response = await fetch(url, { headers: { Referer: 'https://haioup.top/' } })
				assert.equal(response.status, 200)
				const info = await sharp(Buffer.from(await response.arrayBuffer())).metadata()
				assert.equal(info.width, width)
				assert.equal(info.format, 'webp')
				cache.push(response.headers.get('x-cache')?.split(' ')[0])
				if (cache.includes('HIT')) break
			}
			t.diagnostic(width + ' px ' + cache.join(' → '))
			assert.ok(cache.includes('HIT'))
		}
	} finally {
		await call('users/me', 200, { avatarImageId: null }, user, 'PATCH')
		const { payload } = await call(path, 202, undefined, user, 'DELETE')
		assert.equal(payload.cache, 'submitted')
		assert.ok(payload.refreshTaskId)
	}
	await call(path, 404, undefined, user)
})
