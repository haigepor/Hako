import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomBytes, randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { S3Client } from '@aws-sdk/client-s3'
import { setup } from './setup.ts'
import gateway from '../../ops/r2-public/worker.ts'

test('独立桶：新增原件的同步、访问保护、失败回退及清理', async t => {
	const { env } = await setup(t)
	const credentials = { accessKeyId: randomUUID(), secretAccessKey: randomUUID() }
	Object.assign(process.env, {
		DATABASE_URL: env.DATABASE_URL, OSS_ENABLED: '1', R2_PRIVATE_CONFIRMED: '1', R2_RECORDS_ENABLED: '1',
		R2_ACCOUNT_ID: randomBytes(16).toString('hex'), R2_BUCKET: 'hako', R2_TIERED_ENABLED: '1',
		R2_ACCESS_KEY_ID: credentials.accessKeyId, R2_SECRET_ACCESS_KEY: credentials.secretAccessKey
	})
	const { db, orm } = await import('../src/db.ts')
	const { images, recordMirrors } = await import('../src/schema.ts')
	const { originalPath, targetForUpload, checkPrivacy, bucketStore, budget } = await import('../src/modules/images/r2.ts')
	const { runNext, releaseNext, readWithFallback, eraseMirror, withWriter } = await import('../src/modules/images/mirrors.ts')
	const { benchmark, overview } = await import('../src/modules/images/storage-admin.ts')
	t.after(() => db.end())

	// Local HTTP fixture exercises SDK streaming and error responses without a cloud account.
	const objects = new Map<string, Buffer>()
	let broken = false
	const server = createServer(async (req, res) => {
		const path = new URL(req.url!, 'http://localhost').pathname
		if (!path.startsWith('/hako/') || !req.headers.authorization) return res.writeHead(403).end()
		if (broken) return res.writeHead(503).end()
		if (req.method === 'PUT') {
			const chunks = []
			for await (const part of req) chunks.push(part)
			objects.set(path, Buffer.concat(chunks))
			res.writeHead(200).end()
		} else if (req.method === 'DELETE') {
			objects.delete(path)
			res.writeHead(204).end()
		} else if (objects.has(path)) res.end(objects.get(path))
		else res.writeHead(404).end()
	})
	server.listen(0, '127.0.0.1')
	await once(server, 'listening')
	const address = server.address()
	assert.ok(address && typeof address !== 'string')
	const client = new S3Client({ region: 'auto', forcePathStyle: true, credentials, maxAttempts: 1,
		endpoint: 'http://127.0.0.1:' + address.port, requestChecksumCalculation: 'WHEN_REQUIRED' })
	t.after(() => { client.destroy(); server.close() })
	const store = bucketStore(client, 'hako')
	const allowed = async (url: string, method = 'GET') => gateway.fetch(new Request(url, {method}), {
		HAKO: { get: async key => {
			assert.ok(key.startsWith('public/'))
			const data = objects.get('/hako/' + key)
			return data ? { body: new Response(new Uint8Array(data)).body!, size: data.length, httpEtag: '"sample"', writeHttpMetadata() {} } : null
		} }
	})
	const access = (url: string) => allowed(url)
	for (const path of ['temp/x', 'private/x', 'diagnostics/x', 'public/assets/%2e%2e%2fprivate', 'playra/x', 'public/unknown/x']) {
		assert.equal((await allowed('https://r2-hako.haioup.top/' + path)).status, 403)
	}
	assert.equal((await allowed('https://r2-hako.haioup.top/public/assets/test', 'PUT')).status, 403)
	await assert.rejects(checkPrivacy(store, async () => new Response(null, { status: 403 })), /public_unavailable/)
	for (const status of [200, 302, 404, 500]) {
		await assert.rejects(checkPrivacy(store, async url => url.includes('/public/') ? access(url) : new Response(null, { status })), /privacy/)
		assert.equal(objects.size, 0)
	}
	await checkPrivacy(store, access)
	assert.equal((await benchmark(store, 1)).bytes, 1048576)
	assert.equal(objects.size, 0)

	const user = randomUUID(), space = randomUUID()
	await db.query('INSERT INTO "user"(id,name,email,"emailVerified") VALUES($1,$1,$2,true)', [user, user+'@example.org'])
	await db.query("INSERT INTO families(id,name,is_couple) VALUES($1,'QA',true)", [space])
	const photo = randomBytes(213017)
	const [old, current] = await orm.insert(images).values([0,1].map(() => ({
		userId: user, spaceId: space, purpose: 'record' as const, visibility: 'private' as const,
		mime: 'image/jpeg', bytes: photo.length, state: 'ready' as const, expiresAt: new Date(),
		mainBytes: 82345, thumbBytes: 3400, createdAt: new Date('2026-11-30T16:01Z')
	}))).returning()
	assert.equal(targetForUpload({ ...current, purpose: 'receipt' }), undefined)
	assert.equal(targetForUpload({ ...current, visibility: 'public' }), undefined)
	assert.match(originalPath({ ...current, mime: 'video/quicktime' })!, /videos\/2026\/12\/.+\/original\.mov$/)
	assert.equal(originalPath(current), ['private/spaces', space,'records',user,'photos/2026/12',current.id,'original.jpg'].join('/'))
	await orm.insert(recordMirrors).values({ imageId: current.id, destination: targetForUpload(current)! })
	const request = {
		store, usage: async () => ({ used: 0 }), guard: async () => checkPrivacy(store, access),
		download: async (_source: unknown, path: string) => writeFile(path, photo)
	}
	const reset = () => db.query('UPDATE record_mirrors SET retry_at=now() WHERE image_id=$1', [current.id])
	await withWriter(async () => { await assert.rejects(runNext(request), /busy/) })
	assert.equal(await runNext({ ...request, usage: async () => ({ used: budget.stop - photo.length }) }), 'capacity')
	await reset()
	assert.equal(await runNext({ ...request, usage: async () => { throw Error() } }), 'quota')
	await reset()
	assert.equal(await runNext({ ...request, guard: () => checkPrivacy(store, async () => new Response()) }), 'privacy')
	assert.equal(objects.size, 0)
	await reset()
	broken = true
	assert.equal(await runNext({ ...request, guard: async () => {} }), 'transfer')
	assert.equal((await overview()).media.failed, 1)
	assert.equal(await runNext(request), undefined)
	broken = false
	await reset()
	assert.equal(await runNext(request), 'verified')
	assert.equal(objects.size, 1)
	assert.equal((await overview()).media.mirrored, photo.length)
	assert.equal(await runNext(request), undefined)
	assert.deepEqual(await readWithFallback(current, async () => assert.fail('unexpected fallback'), store), photo)
	const backup = async () => photo
	assert.equal(await readWithFallback(old, backup, store), photo)
	broken = true
	assert.equal(await readWithFallback(current, backup, store), photo)
	await assert.rejects(eraseMirror(current.id, store), /mirror_cleanup_pending/)
	assert.equal((await overview()).media.verified, 1)
	broken = false
	objects.set('/hako/' + originalPath(current), Buffer.alloc(photo.length))
	assert.equal(await readWithFallback(current, backup, store), photo)
	assert.equal((await overview()).media.failed, 1)
	assert.equal(await runNext(request), 'verified')
	const expire = async () => db.query("UPDATE record_mirrors SET verified_at=now()-interval '169 hours' WHERE image_id=$1", [current.id])
	const deleted: string[] = []
	const remove = async (id: string) => { deleted.push(id) }
	await expire()
	assert.equal(await releaseNext(request, remove), undefined, 'pre-upgrade mirror stays dual-stored')
	await db.query("UPDATE record_mirrors SET tiered=true,verified_at=now()-interval '167 hours' WHERE image_id=$1", [current.id])
	assert.equal(await releaseNext(request, remove), undefined)
	await expire()
	await db.query('UPDATE families SET archived_at=now() WHERE id=$1', [space])
	assert.equal(await releaseNext(request, remove), undefined)
	await db.query('UPDATE families SET archived_at=NULL WHERE id=$1', [space])
	assert.equal(await releaseNext({ ...request, guard: async () => { throw Error() } }, remove), 'privacy')
	await reset()
	assert.equal(await releaseNext({ ...request, usage: async () => ({ used: budget.stop }) }, remove), 'capacity')
	await reset()
	objects.set('/hako/' + originalPath(current), Buffer.alloc(photo.length))
	assert.equal(await releaseNext(request, remove), 'integrity')
	assert.equal(await runNext(request), 'verified')
	assert.equal(await releaseNext(request, remove), undefined, 'repair restarts the full retention period')
	assert.equal((await overview()).media.protected_bytes, photo.length)
	assert.deepEqual(deleted, [])
	await expire()
	assert.equal(await releaseNext(request, async () => { throw Error('lost response') }), 'release')
	assert.equal((await overview()).media.saved, 0)
	await reset()
	assert.equal(await releaseNext(request, remove), 'released')
	assert.deepEqual(deleted, [current.id])
	assert.equal(await releaseNext(request, remove), undefined)
	const totals = (await overview()).media
	assert.equal(totals.saved, photo.length)
	assert.equal(totals.retained, photo.length)
	assert.equal(totals.variants, 2 * (82345 + 3400))
	const noOss = async (): Promise<Buffer> => assert.fail('original no longer on OSS')
	const key = '/hako/' + originalPath(current)
	objects.delete(key)
	await assert.rejects(readWithFallback(current, noOss, store), /original_unavailable/)
	assert.equal((await overview()).media.unavailable, 1)
	assert.equal(await runNext(request), undefined, 'never overwrite R2 after OSS release')
	objects.set(key, photo)
	assert.deepEqual(await readWithFallback(current, noOss, store), photo)
	assert.equal((await overview()).media.unavailable, 0)
	await withWriter(async () => { await assert.rejects(eraseMirror(current.id, store), /busy/) })
	await eraseMirror(current.id, store)
	assert.equal(objects.size, 0)
	assert.equal((await overview()).media.verified, 0)
})
