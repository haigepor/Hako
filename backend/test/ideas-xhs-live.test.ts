import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createXhsLive, noWatermarkImage, XhsLiveError } from '../src/modules/ideas/xhs-live.ts'

const id = 'a'.repeat(24)
const base = 'http://sidecar'

function requestUrl(input: string | URL | Request) {
	const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
	return new URL(href)
}

function reply(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), {
		status, headers: { 'content-type': 'application/json' }
	})
}

const isCode = (expected: string) => (err: unknown) =>
	err instanceof XhsLiveError && err.code === expected

test('搜索剥离 xsecToken，缓存 token 供详情请求携带', async () => {
	const calls: { url: URL; init: RequestInit | undefined }[] = []
	const fetchImpl: typeof fetch = async (input, init) => {
		const url = requestUrl(input)
		calls.push({ url, init })
		if (url.pathname === '/search') {
			return reply({
				ok: true,
				data: {
					items: [{
						id, title: '周末露营', type: 'normal', author: { name: '小满', id: 'u-1' },
						cover: 'https://img.example/cover.webp', likes: 148, xsecToken: 'secret-token'
					}], hasMore: true
				}
			})
		}
		assert.equal(url.pathname, '/note')
		return reply({
			ok: true,
			data: {
				note: {
					id, title: '周末露营', desc: '带好帐篷', type: 'normal',
					author: { name: '小满', id: 'u-1' },
					images: [{ url: 'https://img.example/01.webp', width: 1080, height: 1440 }],
					stats: { likes: 148, collects: 41, comments: 9, shares: 15 },
					tags: ['露营', '周末'], publishedAt: 1766000000000, ipLocation: '上海', video: null
				}
			}
		})
	}
	const live = createXhsLive({ baseUrl: base + '/', timeoutMs: 2000, fetchImpl, now: () => 1000 })
	assert.equal(live.enabled, true)
	const items = await live.search('露营', { limit: 12, sort: 'general' })
	assert.deepEqual(items, [{
		id, title: '周末露营', type: 'normal', author: { name: '小满', id: 'u-1' },
		cover: 'https://img.example/cover.webp', likes: 148
	}])
	assert.ok(!('xsecToken' in items[0]))
	assert.equal(calls[0].url.origin + calls[0].url.pathname, base + '/search')
	assert.equal(calls[0].url.searchParams.get('q'), '露营')
	assert.equal(calls[0].url.searchParams.get('limit'), '12')
	assert.equal(calls[0].url.searchParams.get('sort'), 'general')
	assert.ok(calls[0].init?.signal instanceof AbortSignal)

	const note = await live.note(id)
	assert.equal(calls[1].url.origin + calls[1].url.pathname, base + '/note')
	assert.equal(calls[1].url.searchParams.get('id'), id)
	assert.equal(calls[1].url.searchParams.get('token'), 'secret-token')
	assert.deepEqual(note, {
		id, title: '周末露营', desc: '带好帐篷', type: 'normal', author: { name: '小满', id: 'u-1' },
		images: [{ url: 'https://img.example/01.webp', width: 1080, height: 1440 }],
		stats: { likes: 148, collects: 41, comments: 9, shares: 15 },
		tags: ['露营', '周末'], publishedAt: 1766000000000, ipLocation: '上海', video: null
	})
})

test('逐图实况只接受视频 CDN，地址失效不影响静态图或其他图片', async () => {
	const live = createXhsLive({ baseUrl: base, fetchImpl: async () => reply({
		ok: true, data: { note: {
			id, title: '相册', desc: '', type: 'normal',
			images: ['http://sns-video-v6.xhscdn.com/clip', 'https://example.com/x', 'not-a-url']
				.map((motionUrl, i) => ({ url: 'https://img.example/' + i, motionUrl }))
		} }
	}) })
	const note = await live.note(id)
	assert.deepEqual(note.images.map(image => image.motionUrl),
		['https://sns-video-v6.xhscdn.com/clip', undefined, undefined])
	assert.equal(note.video, null)
})

test('详情响应容忍可选字段缺省，未缓存 token 时不带 token 参数', async () => {
	const requests: URL[] = []
	const fetchImpl: typeof fetch = async input => {
		requests.push(requestUrl(input))
		return reply({
			ok: true,
			data: {
				note: {
					id, title: '露营', desc: '', type: 'normal',
					images: [{ url: 'https://img.example/01.webp' }, { url: 'https://img.example/02.webp', width: 10, height: 20 }]
				}
			}
		})
	}
	const live = createXhsLive({ baseUrl: base, fetchImpl, now: () => 0 })
	const note = await live.note(id)
	assert.equal(requests[0].searchParams.get('token'), null)
	assert.deepEqual(note, {
		id, title: '露营', desc: '', type: 'normal', author: { name: '', id: '' },
		images: [
			{ url: 'https://img.example/01.webp', width: 0, height: 0 },
			{ url: 'https://img.example/02.webp', width: 10, height: 20 }
		],
		stats: { likes: null, collects: null, comments: null, shares: null },
		tags: [], publishedAt: null, ipLocation: null, video: null
	})
})

test('连续失败触发熔断，冷却期间不发请求，30 秒后恢复并在成功后清零', async () => {
	let clock = 1000
	let calls = 0
	let failing = true
	const fetchImpl: typeof fetch = async () => {
		calls++
		if (failing) throw new TypeError('fetch failed')
		return reply({ ok: true, data: { items: [], hasMore: false } })
	}
	const live = createXhsLive({
		baseUrl: base, fetchImpl, now: () => clock,
		failureThreshold: 3, cooldownMs: 30_000
	})
	for (let i = 0; i < 3; i++) {
		await assert.rejects(live.search('露营', { limit: 12, sort: 'general' }), isCode('unreachable'))
	}
	assert.equal(calls, 3)
	assert.equal(live.circuitOpen(), true)
	await assert.rejects(live.search('露营', { limit: 12, sort: 'general' }), isCode('circuit_open'))
	assert.equal(calls, 3)
	clock += 29_999
	assert.equal(live.circuitOpen(), true)
	await assert.rejects(live.note(id), isCode('circuit_open'))
	assert.equal(calls, 3)
	clock += 1
	failing = false
	assert.equal(live.circuitOpen(), false)
	assert.deepEqual(await live.search('露营', { limit: 12, sort: 'general' }), [])
	assert.equal(calls, 4)
	assert.equal(live.circuitOpen(), false)

	// 成功后计数清零：再连续失败两次不足以打开熔断。
	failing = true
	for (let i = 0; i < 2; i++) {
		await assert.rejects(live.search('露营', { limit: 12, sort: 'general' }), isCode('unreachable'))
	}
	assert.equal(live.circuitOpen(), false)
	failing = false
	assert.deepEqual(await live.search('露营', { limit: 12, sort: 'general' }), [])
	assert.equal(live.circuitOpen(), false)
})

test('非 200 错误信封、状态码兜底、超时与非法响应归类', async () => {
	const envelope = createXhsLive({
		baseUrl: base, now: () => 0, failureThreshold: 10,
		fetchImpl: async input => {
			const url = requestUrl(input)
			if (url.pathname === '/search') {
				return reply({ ok: false, error: { code: 'verification_required', message: '需要验证' } }, 503)
			}
			return new Response('bad gateway', { status: 502, headers: { 'content-type': 'text/plain' } })
		}
	})
	await assert.rejects(envelope.search('露营', { limit: 12, sort: 'general' }), isCode('verification_required'))
	await assert.rejects(envelope.note(id), isCode('http_502'))

	const broken = createXhsLive({
		baseUrl: base, now: () => 0, failureThreshold: 10,
		fetchImpl: async input => requestUrl(input).pathname === '/search'
			? new Response('not json', { status: 200 })
			: reply({ ok: true, data: { note: { id } } })
	})
	await assert.rejects(broken.search('露营', { limit: 12, sort: 'general' }), isCode('invalid_response'))
	await assert.rejects(broken.note(id), isCode('invalid_response'))

	const timedOut = createXhsLive({
		baseUrl: base, now: () => 0, failureThreshold: 10,
		fetchImpl: async () => {
			throw new DOMException('timed out', 'TimeoutError')
		}
	})
	await assert.rejects(timedOut.search('露营', { limit: 12, sort: 'general' }), isCode('timeout'))
})

test('未配置 sidecar 地址时禁用实时通道', async () => {
	let calls = 0
	const fetchImpl: typeof fetch = async () => {
		calls++
		return reply({ ok: true, data: { items: [] } })
	}
	const live = createXhsLive({ fetchImpl })
	assert.equal(live.enabled, false)
	await assert.rejects(live.search('露营', { limit: 12, sort: 'general' }), isCode('live_not_configured'))
	await assert.rejects(live.note(id), isCode('live_not_configured'))
	await assert.rejects(live.comments(id), isCode('live_not_configured'))
	await assert.rejects(live.replies(id, 'b'.repeat(24)), isCode('live_not_configured'))
	const blank = createXhsLive({ baseUrl: '  ', fetchImpl, now: () => 0 })
	assert.equal(blank.enabled, false)
	await assert.rejects(blank.search('露营', { limit: 12, sort: 'general' }), isCode('live_not_configured'))
	assert.equal(calls, 0)
})

test('token 缓存最多保留 500 条并按 30 分钟过期', async () => {
	let clock = 0
	const requests: URL[] = []
	const fetchImpl: typeof fetch = async input => {
		const url = requestUrl(input)
		requests.push(url)
		if (url.pathname === '/search') {
			const items = Array.from({ length: 501 }, (_, index) => ({
				id: index.toString(16).padStart(24, '0'), title: '笔记' + index, type: 'normal',
				author: { name: '', id: '' }, cover: null, likes: null, xsecToken: 'token-' + index
			}))
			return reply({ ok: true, data: { items, hasMore: false } })
		}
		return reply({
			ok: true,
			data: {
				note: {
					id: url.searchParams.get('id'), title: '笔记', desc: '', type: 'normal',
					images: [], tags: []
				}
			}
		})
	}
	const live = createXhsLive({ baseUrl: base, fetchImpl, now: () => clock })
	await live.search('露营', { limit: 20, sort: 'latest' })
	const oldest = (0).toString(16).padStart(24, '0')
	const second = (1).toString(16).padStart(24, '0')
	await live.note(oldest)
	assert.equal(requests.at(-1)?.searchParams.get('token'), null)
	await live.note(second)
	assert.equal(requests.at(-1)?.searchParams.get('token'), 'token-1')
	clock += 30 * 60 * 1000
	await live.note(second)
	assert.equal(requests.at(-1)?.searchParams.get('token'), null)
})

test('评论分页携带缓存 token，映射回复并规范化 cursor', async () => {
	const requests: URL[] = []
	const fetchImpl: typeof fetch = async input => {
		const url = requestUrl(input)
		requests.push(url)
		if (url.pathname === '/search') {
			return reply({
				ok: true,
				data: {
					items: [{
						id, title: '周末露营', type: 'normal', author: { name: '小满', id: 'u-1' },
						cover: null, likes: 2, xsecToken: 'note-token'
					}], hasMore: false
				}
			})
		}
		assert.equal(url.pathname, '/comments')
		if (url.searchParams.get('cursor') === 'page-2') {
			return reply({
				ok: true,
				data: { comments: [{ id: 'c2', content: '周六见' }], cursor: 'ignored', hasMore: false }
			})
		}
		return reply({
			ok: true,
			data: {
				comments: [{
					id: 'c1', author: { name: '阿青', id: 'u-1', avatar: 'http://sns-avatar-qc.xhscdn.com/a' }, content: '在哪', createdAt: 1766000000000,
					likes: 3, ipLocation: '上海', repliesCount: 2, repliesHasMore: true, repliesCursor: 'r-next',
					replies: [{
						id: 'r1', author: { name: '阿青', id: 'u-1' }, content: '公园',
						createdAt: null, likes: null, ipLocation: null, replyTo: '小满'
					}]
				}],
				cursor: 'page-2', hasMore: true
			}
		})
	}
	const live = createXhsLive({ baseUrl: base, fetchImpl, now: () => 0 })
	await live.search('露营', { limit: 12, sort: 'general' })
	const first = await live.comments(id)
	assert.equal(requests[1].searchParams.get('noteId'), id)
	assert.equal(requests[1].searchParams.get('token'), 'note-token')
	assert.equal(requests[1].searchParams.has('cursor'), false)
	assert.deepEqual(first, {
		items: [{
			id: 'c1', author: { name: '阿青', id: 'u-1', avatar: 'https://sns-avatar-qc.xhscdn.com/a' }, content: '在哪', createdAt: 1766000000000,
			likes: 3, ipLocation: '上海', repliesCount: 2, repliesHasMore: true, repliesCursor: 'r-next',
			replies: [{
				id: 'r1', author: { name: '阿青', id: 'u-1' }, content: '公园',
				createdAt: null, likes: null, ipLocation: null, replyTo: '小满'
			}]
		}],
		cursor: 'page-2', hasMore: true
	})
	const second = await live.comments(id, 'page-2')
	assert.equal(requests[2].searchParams.get('cursor'), 'page-2')
	assert.equal(requests[2].searchParams.get('token'), 'note-token')
	assert.deepEqual(second, {
		items: [{
			id: 'c2', author: { name: '', id: '' }, content: '周六见', createdAt: null, likes: null, ipLocation: null,
			repliesCount: 0, repliesHasMore: false, repliesCursor: null, replies: []
		}],
		cursor: null, hasMore: false
	})
})

test('回复分页携带 noteId、rootId、cursor 与缓存 token', async () => {
	const rootId = 'b'.repeat(24)
	const requests: URL[] = []
	const fetchImpl: typeof fetch = async input => {
		const url = requestUrl(input)
		requests.push(url)
		if (url.pathname === '/search') {
			return reply({
				ok: true,
				data: {
					items: [{
						id, title: '周末露营', type: 'normal', author: { name: '小满', id: 'u-1' },
						cover: null, likes: 2, xsecToken: 'reply-token'
					}], hasMore: false
				}
			})
		}
		assert.equal(url.pathname, '/replies')
		if (!url.searchParams.has('cursor')) {
			return reply({
				ok: true,
				data: { replies: [{ id: 'r2', content: '好' }], cursor: 'ignored', hasMore: false }
			})
		}
		return reply({
			ok: true,
			data: {
				replies: [
					{
						id: 'r1', author: { name: '小满', id: 'u-2' }, content: '一起去', createdAt: 1766000001000,
						likes: 5, ipLocation: '杭州', replyTo: '阿青'
					},
					{ id: 'r2', content: '好' }
				],
				cursor: 'r-page-2', hasMore: true
			}
		})
	}
	const live = createXhsLive({ baseUrl: base, fetchImpl, now: () => 0 })
	await live.search('露营', { limit: 12, sort: 'general' })
	const page = await live.replies(id, rootId, 'r-page-1')
	assert.equal(requests[1].searchParams.get('noteId'), id)
	assert.equal(requests[1].searchParams.get('rootId'), rootId)
	assert.equal(requests[1].searchParams.get('cursor'), 'r-page-1')
	assert.equal(requests[1].searchParams.get('token'), 'reply-token')
	assert.deepEqual(page, {
		items: [
			{
				id: 'r1', author: { name: '小满', id: 'u-2' }, content: '一起去', createdAt: 1766000001000,
				likes: 5, ipLocation: '杭州', replyTo: '阿青'
			},
			{ id: 'r2', author: { name: '', id: '' }, content: '好', createdAt: null, likes: null, ipLocation: null, replyTo: null }
		],
		cursor: 'r-page-2', hasMore: true
	})
	const second = await live.replies(id, rootId)
	assert.equal(requests[2].searchParams.has('cursor'), false)
	assert.equal(requests[2].searchParams.get('token'), 'reply-token')
	assert.deepEqual(second, {
		items: [{ id: 'r2', author: { name: '', id: '' }, content: '好', createdAt: null, likes: null, ipLocation: null, replyTo: null }],
		cursor: null, hasMore: false
	})
})

test('评论与回复失败映射错误码并计入熔断', async () => {
	const rootId = 'b'.repeat(24)
	let commentCalls = 0
	const failed = createXhsLive({
		baseUrl: base, now: () => 0, failureThreshold: 10,
		fetchImpl: async input => {
			const url = requestUrl(input)
			if (url.pathname === '/comments') {
				if (commentCalls++ === 0) {
					return reply({ ok: false, error: { code: 'verification_required' } }, 503)
				}
				return reply({ ok: true, data: { hasMore: true } })
			}
			assert.equal(url.pathname, '/replies')
			return reply({ ok: false, error: { code: 'ip_blocked' } }, 429)
		}
	})
	await assert.rejects(failed.comments(id), isCode('verification_required'))
	await assert.rejects(failed.comments(id, 'page-2'), isCode('invalid_response'))
	await assert.rejects(failed.replies(id, rootId), isCode('ip_blocked'))

	let calls = 0
	const limited = createXhsLive({
		baseUrl: base, now: () => 0, failureThreshold: 2,
		fetchImpl: async () => {
			calls++
			return reply({ ok: false, error: { code: 'schema_error' } }, 502)
		}
	})
	await assert.rejects(limited.comments(id), isCode('schema_error'))
	assert.equal(limited.circuitOpen(), false)
	await assert.rejects(limited.replies(id, rootId, 'next'), isCode('schema_error'))
	assert.equal(limited.circuitOpen(), true)
	assert.equal(calls, 2)
	await assert.rejects(limited.comments(id), isCode('circuit_open'))
	await assert.rejects(limited.replies(id, rootId), isCode('circuit_open'))
	assert.equal(calls, 2)
})

test('搜索联想、热搜、用户搜索与用户资料字段映射', async () => {
	const userId = 'f'.repeat(24)
	const requests: URL[] = []
	const fetchImpl: typeof fetch = async input => {
		const url = requestUrl(input)
		requests.push(url)
		switch (url.pathname) {
			case '/suggest':
				return reply({ ok: true, data: { items: [
					{ text: '咖啡店', type: '1', searchType: 'notes' },
					{ type: '2' }
				] } })
			case '/trending':
				return reply({ ok: true, data: {
					title: '热搜',
					queries: [{ title: '咖啡', desc: '探店', searchWord: '咖啡', type: 'hot' }],
					aiWords: [{ title: '咖啡搭配', desc: '推荐', searchWord: '咖啡 搭配', icon: 'https://img.example/icon.png' }]
				} })
			case '/user/search':
				return reply({ ok: true, data: {
					items: [
						{
							id: userId, name: '咖啡师', avatar: 'https://img.example/avatar.webp', redId: 'red-1',
							fans: 455000, noteCount: 59, verified: true, subtitle: '咖啡博主'
						},
						{ id: 'e'.repeat(24), name: '路人' }
					],
					hasMore: true
				} })
			case '/user/info':
				return reply({ ok: true, data: { user: {
					id: userId, name: '咖啡师', avatar: 'https://img.example/avatar.webp', desc: '喜欢手冲',
					redId: 'red-1', gender: 1, ipLocation: '上海', tags: ['咖啡', '探店'],
					stats: { follows: 12, fans: 455000, likes: null, notes: 59 }
				} } })
			default:
				assert.fail('unexpected ' + url.pathname)
		}
	}
	const live = createXhsLive({ baseUrl: base, fetchImpl, now: () => 0 })
	assert.deepEqual(await live.suggest('咖啡'), {
		items: [
			{ text: '咖啡店', type: '1', searchType: 'notes' },
			{ text: '', type: '2', searchType: '' }
		]
	})
	assert.equal(requests[0].searchParams.get('q'), '咖啡')
	assert.deepEqual(await live.trending(), {
		title: '热搜',
		queries: [{ title: '咖啡', desc: '探店', searchWord: '咖啡', type: 'hot' }],
		aiWords: [{ title: '咖啡搭配', desc: '推荐', searchWord: '咖啡 搭配', icon: 'https://img.example/icon.png' }]
	})
	assert.equal(requests[1].href, base + '/trending')
	assert.deepEqual(await live.searchUsers('咖啡', 2), {
		items: [
			{
				id: userId, name: '咖啡师', avatar: 'https://img.example/avatar.webp', redId: 'red-1',
				fans: 455000, noteCount: 59, verified: true, subtitle: '咖啡博主'
			},
			{
				id: 'e'.repeat(24), name: '路人', avatar: '', redId: '',
				fans: null, noteCount: null, verified: false, subtitle: ''
			}
		],
		hasMore: true
	})
	assert.equal(requests[2].searchParams.get('q'), '咖啡')
	assert.equal(requests[2].searchParams.get('page'), '2')
	assert.deepEqual(await live.userInfo(userId), {
		id: userId, name: '咖啡师', avatar: 'https://img.example/avatar.webp', desc: '喜欢手冲',
		redId: 'red-1', gender: 1, ipLocation: '上海', tags: ['咖啡', '探店'],
		stats: { follows: 12, fans: 455000, likes: null, notes: 59 }
	})
	assert.equal(requests[3].pathname, '/user/info')
	assert.equal(requests[3].searchParams.get('userId'), userId)
})

test('用户笔记与相关推荐剥离并缓存 token，related 请求带 noteId、limit 与 token', async () => {
	const userId = 'f'.repeat(24)
	const relatedId = 'c'.repeat(24)
	const requests: URL[] = []
	const fetchImpl: typeof fetch = async input => {
		const url = requestUrl(input)
		requests.push(url)
		switch (url.pathname) {
			case '/user/notes':
				if (!url.searchParams.has('cursor')) {
					return reply({ ok: true, data: { items: [], cursor: 'ignored', hasMore: false } })
				}
				return reply({ ok: true, data: {
					items: [{
						id, title: '用户笔记', type: 'normal', author: { name: '博主', id: userId },
						cover: 'https://img.example/cover.webp', likes: 12, xsecToken: 'token-user-notes'
					}],
					cursor: 'user-next', hasMore: true
				} })
			case '/related':
				return reply({ ok: true, data: {
					keyword: '咖啡',
					items: [{
						id: relatedId, title: '相关笔记', type: 'normal', author: { name: '作者', id: 'u-1' },
						cover: null, likes: null, xsecToken: 'token-related'
					}]
				} })
			case '/note':
				return reply({ ok: true, data: { note: {
					id: url.searchParams.get('id'), title: '笔记', desc: '', type: 'normal', images: [],
					author: { name: '', id: '' }, stats: null, tags: [], video: null
				} } })
			default:
				assert.fail('unexpected ' + url.pathname)
		}
	}
	const live = createXhsLive({ baseUrl: base, fetchImpl, now: () => 0 })
	const page = await live.userNotes(userId, 'cursor-0')
	assert.equal(requests[0].pathname, '/user/notes')
	assert.equal(requests[0].searchParams.get('userId'), userId)
	assert.equal(requests[0].searchParams.get('cursor'), 'cursor-0')
	assert.deepEqual(page, {
		items: [{
			id, title: '用户笔记', type: 'normal', author: { name: '博主', id: userId },
			cover: 'https://img.example/cover.webp', likes: 12
		}],
		cursor: 'user-next', hasMore: true
	})
	assert.ok(!('xsecToken' in page.items[0]))
	const second = await live.userNotes(userId)
	assert.equal(requests[1].searchParams.has('cursor'), false)
	assert.deepEqual(second, { items: [], cursor: null, hasMore: false })

	const note = await live.note(id)
	assert.equal(requests[2].pathname, '/note')
	assert.equal(requests[2].searchParams.get('token'), 'token-user-notes')
	assert.equal(note.id, id)

	const related = await live.related(id, 6)
	assert.equal(requests[3].pathname, '/related')
	assert.equal(requests[3].searchParams.get('noteId'), id)
	assert.equal(requests[3].searchParams.get('limit'), '6')
	assert.equal(requests[3].searchParams.get('token'), 'token-user-notes')
	assert.deepEqual(related, {
		keyword: '咖啡',
		items: [{
			id: relatedId, title: '相关笔记', type: 'normal', author: { name: '作者', id: 'u-1' },
			cover: null, likes: null
		}]
	})
	assert.ok(!('xsecToken' in related.items[0]))
	const relatedNote = await live.note(relatedId)
	assert.equal(requests[4].pathname, '/note')
	assert.equal(requests[4].searchParams.get('token'), 'token-related')
	assert.equal(relatedNote.id, relatedId)
})

test('详情 video 字段解析 null 与视频流缺省字段', async () => {
	const videoId = 'e'.repeat(24)
	const fetchImpl: typeof fetch = async input => {
		const url = requestUrl(input)
		const requested = url.searchParams.get('id')
		const video = requested === id ? null : {
			duration: 12,
			streams: [
				{
					url: 'https://v.xhscdn.com/1.mp4', width: 1080, height: 1920,
					format: 'mp4', codec: 'h264', quality: '高清', default: true
				},
				{ url: 'http://v.xhscdn.com/2.mp4' }
			]
		}
		return reply({ ok: true, data: { note: {
			id: requested, title: '视频笔记', desc: '', type: 'video', images: [],
			author: { name: '', id: '' }, stats: null, tags: [], video
		} } })
	}
	const live = createXhsLive({ baseUrl: base, fetchImpl, now: () => 0 })
	const plain = await live.note(id)
	assert.equal(plain.video, null)
	const videoNote = await live.note(videoId)
	assert.deepEqual(videoNote.video, {
		duration: 12,
		streams: [
			{
				url: 'https://v.xhscdn.com/1.mp4', width: 1080, height: 1920,
				format: 'mp4', codec: 'h264', quality: '高清', default: true
			},
			{
				url: 'https://v.xhscdn.com/2.mp4', width: null, height: null,
				format: null, codec: null, quality: null, default: false
			}
		]
	})
})

test('去水印图片地址推导遵循分支顺序与域名白名单', () => {
	assert.equal(
		noWatermarkImage('https://sns-webpic-qc.xhscdn.com/202612/xyz/note_pre_post_uhdr/abc!webp'),
		'https://ci.xiaohongshu.com/note_pre_post_uhdr/abc?imageView2/format/jpeg'
	)
	assert.equal(
		noWatermarkImage('https://sns-webpic-qc.xhscdn.com/202404/notes_pre_post/1040g3k831abc!nd_dft_wlteh_webp_3?imageView2/format/webp'),
		'https://ci.xiaohongshu.com/notes_pre_post/1040g3k831abc?imageView2/format/jpeg'
	)
	assert.equal(
		noWatermarkImage('https://sns-webpic-qc.xhscdn.com/202404/xyz/spectrum/1040g2sg31def!nd_dft?foo=bar'),
		'https://ci.xiaohongshu.com/spectrum/1040g2sg31def?imageView2/format/jpeg'
	)
	assert.equal(
		noWatermarkImage('https://sns-webpic-qc.xhscdn.com/202404/abc/photo.jpg!nd_dft?x=1'),
		'https://ci.xiaohongshu.com/202404/abc/photo.jpg?imageView2/format/jpeg'
	)
	assert.equal(
		noWatermarkImage('https://sns-webpic-qc.xhscdn.com/202404/abc/token123?sign=x'),
		'https://ci.xiaohongshu.com/token123?imageView2/format/jpeg'
	)
	assert.equal(
		noWatermarkImage('https://xhscdn.com/image123'),
		'https://ci.xiaohongshu.com/image123?imageView2/format/jpeg'
	)
	for (const invalid of [
		'https://example.com/202404/photo.jpg',
		'https://xhscdn.com.evil.com/202404/photo.jpg',
		'https://notxhscdn.com/202404/photo.jpg',
		'ftp://sns-webpic-qc.xhscdn.com/202404/photo.jpg',
		'not a url'
	]) assert.equal(noWatermarkImage(invalid), null)
	assert.equal(noWatermarkImage('https://sns-webpic-qc.xhscdn.com/'), null)
	assert.equal(noWatermarkImage('https://sns-webpic-qc.xhscdn.com'), null)
	assert.equal(noWatermarkImage('https://sns-webpic-qc.xhscdn.com/notes_pre_post/'), null)
})
