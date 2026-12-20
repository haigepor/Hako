import { join } from 'node:path'
import { unlink } from 'node:fs/promises'
import { z } from 'zod'
import { bounded, commentText, openArchive, plain, readManifest, save, SyncError } from './archive.ts'
import { image, noteId } from './source.ts'

const config = z.object({
	HAKO_IDEAS_REVIEW: z.string().min(1),
	HAKO_JUSTONE_MAX_REQUESTS: z.coerce.number().int().min(1).max(5000),
	HAKO_JUSTONE_PAGES: z.coerce.number().int().min(1).max(50).default(1),
	HAKO_JUSTONE_TYPE: z.enum(['normal', 'video']).default('normal'),
	HAKO_JUSTONE_COMMENTS: z.enum(['v4', 'v2']).default('v4'),
	HAKO_XHS_LATEST: z.enum(['0', '1']).default('0')
})

const count = z.number().int().nonnegative()
const searchPage = z.object({ notes: z.array(z.object({ id: noteId })), has_more: z.boolean() })
const media = z.object({
	url: z.string().nullish(), url_size_large: z.string().nullish(), original: z.string().nullish()
}).transform(entry => entry.original || entry.url_size_large || entry.url).pipe(z.string().min(1))
const detail = z.object({
	id: noteId, title: plain, desc: plain, images_list: z.array(media).max(100), comments_count: count.optional()
})
const group = z.object({ note_list: z.array(detail) })
const reply = z.object({ id: z.string().min(1), content: commentText, note_id: noteId.optional() })
const comment = reply.extend({
	sub_comment_count: z.coerce.number().int().nonnegative().optional(),
	sub_comments: z.array(reply).nullish(), sub_comment_has_more: z.boolean().optional()
})
const replyPage = z.object({ comments: z.array(reply), has_more: z.boolean(), cursor: z.string().nullish() })
const commentPage = replyPage.extend({ comments: z.array(comment) })

// 空数组表示还没取第一页，null 表示已读完。历史游标用于拦截重复计费的循环。
const cursors = z.array(z.string().min(1)).nullable()
const thread = z.object({ id: z.string(), text: z.string(), expected: count.optional(), replies: z.array(reply), cursors })
const progress = z.object({
	scope: z.string(), keywordIndex: count, page: count.positive(),
	queue: z.array(noteId).nullable(), more: z.boolean(),
	current: z.object({
		id: noteId, title: z.string(), body: z.string(), images: z.array(image).min(1),
		reportedComments: count.optional(), threads: z.array(thread), cursors
	}).nullable()
})
type Progress = z.infer<typeof progress>

function advance(previous: string[], page: { has_more: boolean; cursor?: string | null }) {
	if (!page.has_more) return null
	if (!page.cursor || previous.includes(page.cursor)) throw new SyncError('上游分页游标为空或未推进，已停止')
	return [...previous, page.cursor]
}

function mergeReplies(note: string, rows: z.infer<typeof reply>[], batch: z.infer<typeof reply>[]) {
	const seen = new Set(rows.map(row => row.id))
	for (const row of batch) {
		if (row.note_id && row.note_id !== note) throw new SyncError('回复与笔记 ID 不一致')
		if (!seen.has(row.id)) rows.push(row)
		seen.add(row.id)
	}
}

class BudgetReached extends Error {}

export async function syncJustOne(env: NodeJS.ProcessEnv, args: string[]) {
	const token = env.JUSTONEAPI_TOKEN?.trim() ?? ''
	if (!token) throw new SyncError('请为本次同步安全注入 JUSTONEAPI_TOKEN')
	const settings = config.safeParse(env)
	if (!settings.success) throw new SyncError('请检查配置与单次请求上限 HAKO_JUSTONE_MAX_REQUESTS（1~5000）')
	const { HAKO_IDEAS_REVIEW: root, HAKO_JUSTONE_MAX_REQUESTS: maxRequests, HAKO_JUSTONE_PAGES: pages,
		HAKO_JUSTONE_TYPE: type, HAKO_JUSTONE_COMMENTS: version, HAKO_XHS_LATEST: latest } = settings.data
	const keywords = [...new Set(args.map(word => word.trim()).filter(Boolean))]
	if (!keywords.length) throw new SyncError('请指定一个或多个搜索词')
	if (keywords.some(word => word.includes(token))) throw new SyncError('搜索词中不能包含凭据')
	const archive = await openArchive(root)
	const scope = JSON.stringify({ keywords, type, pages, version, latest })
	const file = join(root, '.justone-progress.json')
	const saved = await readManifest(file)
	const state: Progress = saved === null
		? { scope, keywordIndex: 0, page: 1, queue: null, more: false, current: null }
		: progress.parse(JSON.parse(saved))
	if (state.scope !== scope) throw new SyncError('本机有未完成的 JustOneAPI 任务，请先按原关键词与筛选条件继续')
	const totals = { added: 0, existing: 0, skipped: 0, photos: 0, comments: 0, requests: 0, budgetReached: false }
	const video = type === 'video'
	const paths = {
		search: 'search-note/v4', detail: video ? 'get-note-detail/v6' : 'get-note-detail/v1',
		comments: 'get-note-comment/' + version, replies: 'get-note-sub-comment/v2'
	}

	async function request(action: keyof typeof paths, params: Record<string, string>, previous?: string[]) {
		if (totals.requests >= maxRequests) throw new BudgetReached()
		const url = new URL('https://api.justoneapi.com/api/xiaohongshu/' + paths[action])
		for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
		const cursor = previous?.at(-1)
		if (cursor) url.searchParams.set('lastCursor', cursor)
		url.searchParams.set('token', token)
		totals.requests++
		try {
			const bytes = await bounded(url.href, { signal: AbortSignal.timeout(120_000) }, 8)
			const result = z.object({ code: z.number().int(), data: z.unknown() }).parse(JSON.parse(bytes.toString('utf8')))
			if (result.code !== 0) throw new SyncError(paths[action] + ' 业务失败，code=' + result.code)
			// 仅解析 data，排除包含鉴权参数的 requestParams 和错误详情。
			if (JSON.stringify(result.data)?.includes(token)) throw new SyncError('接口数据包含凭据，已停止')
			return result.data
		} catch (err) {
			if (err instanceof SyncError) throw err
			throw new SyncError(paths[action] + ' 请求失败，请检查网络和账号状态')
		}
	}

	async function step(keyword: string) {
		if (state.queue === null) {
			const page = searchPage.parse(await request('search', {
				keyword, page: String(state.page), noteType: video ? 'VIDEO_NOTE' : 'NORMAL_NOTE',
				sortType: latest === '1' ? 'time_descending' : 'general'
			}))
			state.queue = [...new Set(page.notes.map(row => row.id))]
			state.more = page.has_more && page.notes.length > 0 && state.page < pages
			return
		}
		while (state.queue.length && archive.has(state.queue[0])) {
			totals.existing++
			state.queue.shift()
			state.current = null
		}
		if (!state.queue.length) {
			if (state.more) state.page++
			else {
				state.page = 1
				state.keywordIndex++
			}
			state.queue = null
			return
		}
		const id = state.queue[0]
		if (!state.current) {
			const data = await request('detail', { noteId: id })
			const notes = video ? z.array(detail).parse(data) : z.array(group).parse(data ?? []).flatMap(g => g.note_list)
			const row = notes.find(item => item.id === id)
			if (!row || !row.images_list.length) {
				if (!row && notes.length) throw new SyncError('详情与检索 ID 不一致')
				totals.skipped++
				state.queue.shift()
				return
			}
			const { images } = await archive.prepare({
				id, title: row.title, body: row.desc, search: keyword, images: row.images_list, comments: []
			})
			state.current = {
				id, title: row.title, body: row.desc, images, reportedComments: row.comments_count,
				threads: [], cursors: row.comments_count === 0 ? null : []
			}
			return
		}
		const item = state.current
		if (item.id !== id) throw new SyncError('断点与当前笔记不一致')
		if (item.cursors) {
			const page = commentPage.parse(await request('comments', { noteId: id }, item.cursors))
			item.cursors = advance(item.cursors, page)
			const seen = new Set(item.threads.map(row => row.id))
			for (const row of page.comments) {
				if (row.note_id && row.note_id !== id) throw new SyncError('评论与笔记 ID 不一致')
				if (seen.has(row.id)) continue
				seen.add(row.id)
				const replies: z.infer<typeof reply>[] = []
				mergeReplies(id, replies, row.sub_comments ?? [])
				const more = row.sub_comment_has_more || (row.sub_comment_count ?? 0) > replies.length
				item.threads.push({
					id: row.id, text: row.content, expected: row.sub_comment_count, replies, cursors: more ? [] : null
				})
			}
			return
		}
		const pending = item.threads.find(row => row.cursors)
		if (pending?.cursors) {
			const payload = await request('replies', { noteId: id, commentId: pending.id }, pending.cursors)
			// 回复 v2 允许 data 为 null；上游标称的回复数仍用于标记缺口。
			const page = payload === null ? { has_more: false, comments: [] } : replyPage.parse(payload)
			pending.cursors = advance(pending.cursors, page)
			mergeReplies(id, pending.replies, page.comments)
			return
		}
		const flags = video ? ['视频笔记仅保存封面与文字'] : []
		if (item.threads.some(row => (row.expected ?? 0) > row.replies.length)) flags.push('部分评论未返回')
		const record = await archive.commit({
			...item, search: keyword, flags,
			comments: item.threads.map(row => ({ text: row.text, replies: row.replies.map(r => r.content) }))
		})
		if (record) {
			totals.added++
			totals.photos += record.images.length
			totals.comments += record.capturedComments ?? 0
		}
		state.current = null
		state.queue.shift()
	}

	try {
		while (state.keywordIndex < keywords.length) {
			await step(keywords[state.keywordIndex])
			await save(file, JSON.stringify(state))
		}
		await unlink(file)
	} catch (err) {
		if (err instanceof BudgetReached) totals.budgetReached = true
		else if (err instanceof z.ZodError) throw new SyncError('JustOneAPI 响应字段不匹配，已停止，请核对接口版本')
		else throw err
	}
	return totals
}

if (import.meta.main) {
	try {
		console.log(await syncJustOne(process.env, process.argv.slice(2)))
	} catch (err) {
		console.error(err instanceof SyncError ? err.message : '同步中止，请检查本机审阅目录与任务断点。')
		process.exitCode = 1
	}
}
