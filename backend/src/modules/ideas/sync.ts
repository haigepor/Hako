import { z } from 'zod'
import { bounded, openArchive, SyncError } from './archive.ts'
import { localDirectory, noteId } from './source.ts'

// 只处理图文详情与评论正文。上游的用户信息、签名地址等均不在落盘结构中。
const feed = z.object({
	id: noteId, xsecToken: z.string().min(1), modelType: z.literal('note'),
	noteCard: z.object({ type: z.literal('normal'), displayTitle: z.string() })
})
const search = z.object({ feeds: z.array(z.unknown()).nullable() })
const comment = z.object({ content: z.string() })
const detail = z.object({
	feed_id: noteId,
	data: z.object({
		note: z.object({
			noteId, type: z.literal('normal'), title: z.string(), desc: z.string(),
			interactInfo: z.object({ commentCount: z.string() }),
			imageList: z.array(z.object({ urlDefault: z.string().min(1) })).min(1).max(100)
		}),
		comments: z.object({
			hasMore: z.boolean(), list: z.array(comment.extend({
				subComments: z.array(comment).nullish(), subCommentCount: z.string().optional()
			})).nullable()
		})
	})
})
const envelope = z.object({ success: z.literal(true), data: z.unknown() })

function capture(keyword: string, item: z.infer<typeof feed>, payload: unknown) {
	const { id } = item
	const { feed_id, data } = detail.parse(payload)
	if (id !== feed_id || id !== data.note.noteId) throw new SyncError('详情与搜索结果 ID 不一致')
	const { title, desc, imageList, interactInfo } = data.note
	const groups = data.comments.list ?? []
	const comments = groups.map(c => ({ text: c.content, replies: (c.subComments ?? []).map(r => r.content) }))
	const partial = data.comments.hasMore || groups.some(c => Number(c.subCommentCount) > (c.subComments?.length ?? 0))
	return {
		id, title: title.trim() || item.noteCard.displayTitle, body: desc, search: keyword,
		images: imageList.map(image => image.urlDefault), comments, flags: partial ? ['部分评论未返回'] : [],
		reportedComments: /^\d+$/.test(interactInfo.commentCount) ? Number(interactInfo.commentCount) : undefined
	}
}

export async function syncIdeas(env: NodeJS.ProcessEnv, args: string[]) {
	const { HAKO_XHS_ORIGIN: origin, HAKO_IDEAS_REVIEW: root, HAKO_XHS_TOKEN: token } = env
	if (!origin || !/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(origin) ||
		!root || !localDirectory(root)) {
		throw new SyncError('请设置本机 HAKO_XHS_ORIGIN 和绝对目录 HAKO_IDEAS_REVIEW')
	}
	const keywords = new Set(args.map(word => word.trim()).filter(Boolean))
	if (!keywords.size) throw new SyncError('请指定一个或多个搜索词')
	const post = async (action: 'search' | 'detail', payload: object) => {
		const headers = new Headers({ 'Content-Type': 'application/json' })
		if (token) headers.set('Authorization', 'Bearer ' + token)
		const bytes = await bounded(origin + '/api/v1/feeds/' + action, {
			method: 'POST', headers, body: JSON.stringify(payload), signal: AbortSignal.timeout(300_000)
		}, 8)
		return envelope.parse(JSON.parse(bytes.toString('utf8'))).data
	}

	const archive = await openArchive(root)
	const filters = { note_type: '图文', sort_by: env.HAKO_XHS_LATEST === '1' ? '最新' : '综合' }
	const totals = { added: 0, existing: 0, skipped: 0, photos: 0, comments: 0 }
	for (const keyword of keywords) {
		const { feeds } = search.parse(await post('search', { keyword, filters }))
		for (const candidate of feeds ?? []) {
			const result = feed.safeParse(candidate)
			if (!result.success) {
				totals.skipped++
				continue
			}
			const item = result.data
			if (archive.has(item.id)) {
				totals.existing++
				continue
			}
			const payload = await post('detail', {
				feed_id: item.id, xsec_token: item.xsecToken, load_all_comments: true,
				comment_config: { click_more_replies: true, max_replies_threshold: 0, max_comment_items: 0, scroll_speed: 'normal' }
			})
			const record = await archive.add(capture(keyword, item, payload))
			if (!record) continue
			totals.added++
			totals.photos += record.images.length
			totals.comments += record.capturedComments ?? 0
		}
	}
	return totals
}

if (import.meta.main) {
	try {
		console.log(await syncIdeas(process.env, process.argv.slice(2)))
	} catch (err) {
		// 上游错误和 URL 可能包含认证信息，不输出原始异常。
		console.error(err instanceof SyncError ? err.message : '同步中止，请检查本机服务、登录状态、图片或审阅目录。')
		process.exitCode = 1
	}
}
