import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import sharp from 'sharp'
import { syncJustOne } from '../src/modules/ideas/justone.ts'

async function settings(t: TestContext) {
	const dir = await mkdtemp(join(tmpdir(), 'hako-justone-'))
	t.after(async () => {
		assert.equal(dirname(dir), tmpdir())
		await rm(dir, { recursive: true })
	})
	return { HAKO_IDEAS_REVIEW: dir, JUSTONEAPI_TOKEN: 'fixture-secret', HAKO_JUSTONE_MAX_REQUESTS: '3' }
}

test('JustOneAPI 没有显式凭据或请求预算时不发出任何请求', async t => {
	const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail())
	const env = await settings(t)
	await assert.rejects(syncJustOne({ ...env, JUSTONEAPI_TOKEN: '' }, ['露营']), /TOKEN/)
	for (const cap of ['', '0', '2.5', '5001']) {
		await assert.rejects(syncJustOne({ ...env, HAKO_JUSTONE_MAX_REQUESTS: cap }, ['露营']), /MAX_REQUESTS/)
	}
	assert.equal(fetch.mock.callCount(), 0)
})

test('JustOneAPI 逐页续传：多页搜索、评论、楼中楼及去重，无身份、鉴权或图片地址落盘', async t => {
	const env = { ...await settings(t), HAKO_JUSTONE_PAGES: '2', HAKO_XHS_LATEST: '1', HAKO_JUSTONE_TYPE: 'video' }
	const file = (name: string) => readFile(join(env.HAKO_IDEAS_REVIEW, name), 'utf8')
	const id = 'c'.repeat(24)
	const cdn = 'https://sns-img-qc.xhscdn.com/img?sign=fixture-url'
	const png = await sharp({ create: { width: 16, height: 24, channels: 3, background: '#ABC' } }).png().toBuffer()
	const base = 'https://api.justoneapi.com/api/xiaohongshu/'
	const log: string[] = []
	const inline = { id: 'reply1', content: '可以', user: { name: 'fixture-user' } }
	const first = { id: 'comment1', note_id: id, content: '在哪？', sub_comment_count: 2, sub_comments: [inline] }
	t.mock.method(globalThis, 'fetch', async (input: string, options: RequestInit) => {
		assert.equal(options.redirect, 'error')
		if (input === cdn) return new Response(png)
		assert.ok(input.startsWith(base))
		const params = new URL(input).searchParams
		assert.equal(params.get('token'), env.JUSTONEAPI_TOKEN)
		const respond = (data: object) => Response.json({ code: 0, data, requestParams: { query: { token: env.JUSTONEAPI_TOKEN } } })
		const action = input.slice(base.length).split('?')[0]
		const cursor = params.get('lastCursor') || ''
		log.push(action + ':' + (params.get('page') || cursor))
		if (action === 'search-note/v4') {
			assert.equal(params.get('sortType'), 'time_descending')
			assert.equal(params.get('noteType'), 'VIDEO_NOTE')
			return respond({ notes: [{ id }], has_more: params.get('page') === '1' })
		}
		assert.equal(params.get('noteId'), id)
		if (action === 'get-note-detail/v6') return respond([{
			id, title: '露营', desc: '一起去！', comments_count: 4, images_list: [{ url: cdn }]
		}])
		if (action === 'get-note-comment/v4') return respond(cursor ? {
			comments: [first, { id: 'comment2', content: '' }], has_more: false
		} : { comments: [first], cursor: 'next', has_more: true })
		assert.equal(action, 'get-note-sub-comment/v2')
		assert.equal(params.get('commentId'), first.id)
		return respond(cursor ? {
			comments: [{ id: 'reply2', content: '@fixture-user 湖边' }], has_more: false
		} : { comments: [inline], cursor: 'nextReply', has_more: true })
	})
	const run = () => syncJustOne(env, ['情侣周末'])
	const firstPass = await run()
	assert.ok(firstPass.budgetReached)
	assert.equal(firstPass.requests, 3)
	assert.doesNotMatch(await file('.justone-progress.json'), /fixture-/)
	assert.ok(!(await readdir(env.HAKO_IDEAS_REVIEW)).includes('sources.json'))
	assert.ok((await run()).budgetReached)
	const last = await run()
	assert.equal(last.budgetReached, false)
	assert.equal(last.existing, 1)
	assert.deepEqual(log, [
		'search-note/v4:1', 'get-note-detail/v6:', 'get-note-comment/v4:', 'get-note-comment/v4:next',
		'get-note-sub-comment/v2:', 'get-note-sub-comment/v2:nextReply', 'search-note/v4:2'
	])
	const raw = await file('sources.json')
	assert.doesNotMatch(raw, /fixture-|comment1|reply1/)
	const [saved] = JSON.parse(raw)
	assert.equal(saved.capturedComments, 4)
	assert.deepEqual(saved.comments, [{ text: '在哪？', replies: ['可以', '@用户 湖边'] }, { text: '', replies: [] }])
	assert.ok(!(await readdir(env.HAKO_IDEAS_REVIEW)).includes('.justone-progress.json'))
})

test('图文使用详情 v1；业务失败不泄露查询参数、不重试、下次直接恢复详情', async t => {
	const env = await settings(t)
	const id = 'd'.repeat(24)
	const actions: string[] = []
	const cdn = 'https://sns-img-qc.xhscdn.com/clip'
	const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#CCC' } }).png().toBuffer()
	t.mock.method(globalThis, 'fetch', async (input: string) => {
		if (input === cdn) return new Response(png)
		actions.push(new URL(input).pathname)
		if (actions.length === 1) return Response.json({ code: 0, data: { notes: [{ id }], has_more: false } })
		if (actions.length === 2) return Response.json({ code: 601, data: null, message: input })
		return Response.json({ code: 0, data: [{
			note_list: [{ id, title: '', desc: '搭帐篷', images_list: [{ original: cdn }], comments_count: 0 }]
		}] })
	})
	await assert.rejects(syncJustOne(env, ['露营']), { message: 'get-note-detail/v1 业务失败，code=601' })
	assert.equal(actions.length, 2)
	assert.equal((await syncJustOne(env, ['露营'])).added, 1)
	assert.deepEqual(actions.slice(1), Array(2).fill('/api/xiaohongshu/get-note-detail/v1'))
})

test('显式评论 v2 遇到重复游标时停止，不消耗后续预算', async t => {
	const env = { ...await settings(t), HAKO_JUSTONE_COMMENTS: 'v2', HAKO_JUSTONE_MAX_REQUESTS: '10' }
	const id = 'e'.repeat(24)
	const cdn = 'https://sns-img-qc.xhscdn.com/clip'
	const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#CCC' } }).png().toBuffer()
	let pages = 0
	t.mock.method(globalThis, 'fetch', async (input: string) => {
		if (input === cdn) return new Response(png)
		const path = new URL(input).pathname
		if (path.endsWith('search-note/v4')) return Response.json({ code: 0, data: { notes: [{ id }], has_more: false } })
		if (path.endsWith('get-note-detail/v1')) return Response.json({ code: 0, data: [{
			note_list: [{ id, title: '湖边散步', desc: '', images_list: [{ url: cdn }], comments_count: 4 }]
		}] })
		assert.ok(path.endsWith('get-note-comment/v2'))
		pages++
		return Response.json({ code: 0, data: { comments: [], has_more: true, cursor: 'same' } })
	})
	await assert.rejects(syncJustOne(env, ['散步']), /游标/)
	assert.equal(pages, 2)
	assert.ok(!(await readdir(env.HAKO_IDEAS_REVIEW)).includes('sources.json'))
})
