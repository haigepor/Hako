import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import sharp from 'sharp'
import { syncIdeas } from '../src/modules/ideas/sync.ts'
import { note } from '../src/modules/ideas/source.ts'

test('本机同步：拒绝缺少配置、非回环地址与共享目录', async () => {
	for (const origin of ['', 'http://127.0.0.1@example.com', 'https://localhost.example.com', 'http://192.168.0.2']) {
		await assert.rejects(syncIdeas({ HAKO_XHS_ORIGIN: origin, HAKO_IDEAS_REVIEW: tmpdir() }, ['野餐']), /本机/)
	}
	await assert.rejects(syncIdeas({ HAKO_XHS_ORIGIN: 'http://127.0.0.1', HAKO_IDEAS_REVIEW: '//server/share' }, ['野餐']), /本机/)
})

test('REST 契约：完整图片、嵌套评论、移除身份、校验地址与大小、断点恢复和跨关键词去重', async t => {
	const dir = await mkdtemp(join(tmpdir(), 'hako-ideas-'))
	t.after(async () => {
		assert.equal(dirname(dir), tmpdir())
		await rm(dir, { recursive: true })
	})
	const origin = 'http://127.0.0.1:18060'
	const env = { HAKO_XHS_ORIGIN: origin, HAKO_IDEAS_REVIEW: dir, HAKO_XHS_TOKEN: 'private-key' }
	const photo = await sharp({ create: { width: 50, height: 60, channels: 3, background: '#FFF' } }).png().toBuffer()
	const ids = ['a'.repeat(24), 'b'.repeat(24)]
	const cdn = 'https://sns-webpic-qc.xhscdn.com/img?sign=private-url'
	const log: string[] = []
	let url = 'https://sns-webpic-qc.xhscdn.com.example.com/img'
	let oversized = false
	t.mock.method(globalThis, 'fetch', async (input: string, options: RequestInit) => {
		assert.equal(options.redirect, 'error')
		if (input === cdn) {
			assert.equal(options.headers, undefined)
			return new Response(photo, { headers: { 'Content-Length': String(oversized ? 17 * 1024 * 1024 : photo.length) } })
		}
		assert.equal(new Headers(options.headers).get('Authorization'), 'Bearer private-key')
		assert.equal(options.method, 'POST')
		const request = JSON.parse(String(options.body))
		if (input === origin + '/api/v1/feeds/search') {
			assert.equal(request.filters.note_type, '图文')
			const feeds = ids.map(id => ({
				id, xsecToken: 'private-detail-token', modelType: 'note', noteCard: { type: 'normal', displayTitle: '露营' }
			}))
			return Response.json({ success: true, data: { feeds } })
		}
		assert.equal(input, origin + '/api/v1/feeds/detail')
		assert.equal(request.xsec_token, 'private-detail-token')
		assert.equal(request.load_all_comments, true)
		const id = request.feed_id
		log.push(id)
		const note = {
			noteId: id, title: '露营', desc: '去露营吧！', type: 'normal', xsecToken: 'private-detail-token',
			user: { nickname: 'private-author' }, interactInfo: { commentCount: '3' },
			imageList: [{ urlDefault: cdn }, { urlDefault: id === ids[0] ? cdn : url }]
		}
		const comments = { hasMore: true, list: [{
			content: '', userInfo: { nickname: 'private-alias' }, subComments: [{ content: '回复 @private-alias 去吧' }]
		}] }
		return Response.json({ success: true, data: { feed_id: id, data: { note, comments } } })
	})
	const manifest = () => readFile(join(dir, 'sources.json'), 'utf8')
	await assert.rejects(syncIdeas(env, ['郊游']), /非受信/)
	const checkpoint = await manifest()
	assert.doesNotMatch(checkpoint, /private-/)
	const [row] = JSON.parse(checkpoint)
	assert.equal(note.parse(row).id, ids[0])
	assert.deepEqual(row.comments, [{ text: '', replies: ['回复 @用户 去吧'] }])
	assert.equal(row.capturedComments, 2)
	assert.equal(row.reportedComments, 3)
	assert.ok(row.flags.includes('部分评论未返回'))
	assert.equal(row.images.length, 2)
	const bytes = await readFile(join(dir, row.images[1].src))
	assert.equal((await sharp(bytes).metadata()).format, 'webp')
	url = cdn
	oversized = true
	await assert.rejects(syncIdeas(env, ['郊游']), /大小限制/)
	assert.equal(await manifest(), checkpoint)
	oversized = false
	assert.deepEqual(await syncIdeas(env, ['郊游', '露营']), { added: 1, existing: 3, skipped: 0, photos: 2, comments: 2 })
	assert.deepEqual(log, [ids[0], ids[1], ids[1], ids[1]])
	assert.deepEqual(JSON.parse(await manifest()).map((r: { id: string }) => r.id), ids)
})
