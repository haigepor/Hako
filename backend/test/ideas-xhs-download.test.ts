import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import Fastify from 'fastify'
import { xhsRoutes } from '../src/modules/ideas/xhs-routes.ts'
import { BusinessError } from '../src/errors.ts'

const app = Fastify()
app.setErrorHandler((error, req, reply) => {
	if (error instanceof BusinessError) return reply.code(error.statusCode).send({ error: error.message, requestId: req.id })
	throw error
})
await app.register(xhsRoutes)
after(() => app.close())
const path = '/api/ideas/xhs/download'
const link = (url: string) => path + '?url=' + encodeURIComponent(url)

test('仅允许 HTTPS 媒体域名，拒绝缺失、畸长和非法参数', async t => {
	const upstream = t.mock.method(globalThis, 'fetch')
	for (const value of ['', 'abc', 'http://xhscdn.com/a', 'https://xhscdn.com.evil.org/a',
		'https://otherxiaohongshu.com', 'https://evilxhscdn.com', 'https://user@xhscdn.com/',
		'https://xhscdn.com:999/a', 'https://xhscdn.com/' + 'a'.repeat(4096)]) {
		const r = await app.inject(value ? link(value) : path)
		assert.equal(r.statusCode, 400)
		assert.equal(r.json().error, 'invalid_request')
	}
	assert.equal(upstream.mock.callCount(), 0)
})

test('转发图片字节、长度，文件名与查询参数无关', async t => {
	t.mock.method(globalThis, 'fetch', async () => new Response('abc', {
		headers: { 'Content-Type': 'image/jpeg', 'Content-Length': '3' }
	}))
	for (const host of ['ci.xiaohongshu.com', 'xhscdn.com']) {
		const r = await app.inject(link('https://' + host + '/test?name=foo'))
		assert.equal(r.statusCode, 200)
		assert.equal(r.body, 'abc')
		assert.equal(r.headers['content-length'], '3')
		assert.equal(r.headers['content-type'], 'image/jpeg')
		assert.equal(r.headers['cache-control'], 'no-store')
		assert.equal(r.headers['content-disposition'], 'attachment; filename="hako.jpg"')
	}
})

test('视频透传 Range 与 206 分段响应', async t => {
	t.mock.method(globalThis, 'fetch', async (_: URL, init: RequestInit) => {
		assert.equal(new Headers(init.headers).get('range'), 'bytes=1-3')
		return new Response('123', { status: 206, headers: { 'Content-Type': 'video/mp4', 'Content-Range': 'bytes 1-3/8' } })
	})
	const r = await app.inject({ url: link('https://sns-video-v4.xhscdn.com/a'), headers: { range: 'bytes=1-3' } })
	assert.equal(r.statusCode, 206)
	assert.equal(r.headers['content-range'], 'bytes 1-3/8')
	assert.equal(r.headers['content-disposition'], 'attachment; filename="hako.mp4"')
	assert.equal(r.body, '123')
})

test('同域预览只内联可展示的媒体，拒绝 SVG 和通用二进制', async t => {
	let type = 'image/webp'
	t.mock.method(globalThis, 'fetch', async () => new Response('abc', { headers: { 'content-type': type } }))
	const url = link('https://sns-webpic-qc.xhscdn.com/cover').replace('/download?', '/preview?')
	const ok = await app.inject(url)
	assert.equal(ok.statusCode, 200)
	assert.equal(ok.headers['content-disposition'], 'inline')
	assert.equal(ok.headers['x-content-type-options'], 'nosniff')
	for (type of ['image/svg+xml', 'application/octet-stream']) {
		assert.equal((await app.inject(url)).statusCode, 502)
	}
})

test('不跟随跨站重定向，非媒体、超限和上游错误均为 502', async t => {
	const responses = [Response.redirect('https://example.org'), new Response('text'),
		new Response('a', { headers: { 'content-type': 'image/png', 'content-length': '300000000' } }),
		new Response(null, { status: 404 })]
	const upstream = t.mock.method(globalThis, 'fetch', async (_: URL, init: RequestInit) => {
		if (!responses.length) throw new Error('unreachable')
		return responses.shift()
	})
	for (let i = 0; i < 5; i++) {
		const r = await app.inject(link('https://xhscdn.com/a'))
		assert.equal(r.statusCode, 502)
		assert.equal(r.json().error, 'xhs_download_failed')
	}
	assert.equal(upstream.mock.calls[0].arguments[1]?.redirect, 'manual')
	assert.equal(upstream.mock.callCount(), 5)
})
