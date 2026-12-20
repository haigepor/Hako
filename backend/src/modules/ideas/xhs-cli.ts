import { execFile } from 'node:child_process'
import { isAbsolute, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { z } from 'zod'
import { ImageError, openArchive, readManifest, save, SyncError } from './archive.ts'
import { readCandidates } from './candidates.ts'
import { noteId } from './source.ts'
import { Discussion, exportComment, exportDetail } from './xhs-export.ts'

const settings = z.object({
	HAKO_IDEAS_REVIEW: z.string().refine(isAbsolute),
	HAKO_XHS_BACKFILL: z.coerce.number().int().min(0).max(20).default(0),
	HAKO_XHS_CLI: z.string().refine(isAbsolute),
	HAKO_XHS_PER_KEYWORD: z.coerce.number().int().min(1).max(20).default(5)
})
const status = z.object({ user: z.object({ guest: z.boolean() }) })
const result = z.object({ items: z.array(z.unknown()) })
const candidateHit = z.object({ model_type: z.literal('note'), id: noteId })
const hit = candidateHit.extend({
	note_card: z.object({ type: z.literal('normal'), display_title: z.string().optional() })
})
const page = z.object({
	comments: z.array(exportComment.extend({ sub_comment_has_more: z.boolean().optional() })),
	has_more: z.boolean(), cursor: z.string().max(2048).nullish()
})
const envelope = z.discriminatedUnion('ok', [
	z.object({ ok: z.literal(true), data: z.unknown() }),
	z.object({ ok: z.literal(false), error: z.object({ code: z.string(), message: z.string().optional() }) })
])
type Command = 'status' | 'search' | 'read' | 'comments' | 'sub-comments'
type Call = (command: Command, ...args: string[]) => Promise<unknown>

export class CliPaused extends SyncError {}

function verifyTypeSuffix(message?: string) {
	const match = message?.match(/(?:^|[\s,;])type=([A-Za-z0-9_-]+)/)
	return match && match[1] !== 'unknown' ? '（验证类型 ' + match[1] + '）' : ''
}

export function parseCliOutput(cmd: string, output: string, stderr: string, failed: boolean): unknown {
	let value: z.infer<typeof envelope>
	try {
		value = envelope.parse(JSON.parse(output))
	} catch {
		// CLI 在抛出验证错误前会把警告写到 stderr；没有可解析 JSON 时才使用它。
		if (/Captcha triggered|Captcha required/i.test(stderr)) {
			throw new CliPaused('xhs ' + cmd + ' 已暂停：verification_required')
		}
		throw new SyncError('xhs ' + cmd + ' 无有效响应，请检查 CLI 路径、版本或网络')
	}
	if (!value.ok) {
		const code = value.error.code
		if (['verification_required','not_authenticated','ip_blocked','signature_error'].includes(code)) {
			throw new CliPaused('xhs ' + cmd + ' 已暂停：' + code +
				(code === 'verification_required' ? verifyTypeSuffix(value.error.message) : ''))
		}
		throw new SyncError('xhs ' + cmd + ' 请求未成功')
	}
	if (failed) throw new SyncError('xhs ' + cmd + ' 退出异常')
	return value.data
}

function client(file: string, env: NodeJS.ProcessEnv): Call {
	// CLI 只使用自己已保存的扫码会话，不继承数据库、应用密钥或第三方接口凭据。
	const child: NodeJS.ProcessEnv = { PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' }
	for (const key of ['PATH','HOME','USERPROFILE','SYSTEMROOT','LOCALAPPDATA','APPDATA','TEMP','TMP','LANG']) {
		if (env[key]) child[key] = env[key]
	}
	let last = 0
	return async (cmd, ...args) => {
		await wait(Math.max(0, last + 1200 - Date.now()))
		const { output, failed, stderr } = await new Promise<{ output: string; failed: boolean; stderr: string }>((resolve) => {
			execFile(file, ['--cookie-source', 'none', cmd, ...args, '--json'],
				{ env: child, windowsHide: true, timeout: 90_000, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8' },
				(err, stdout, stderr) => resolve({ output: stdout, failed: !!err, stderr }))
		})
		last = Date.now()
		return parseCliOutput(cmd, output, stderr, failed)
	}
}

export async function readThreads(call: Call, id: string) {
	const discussion = new Discussion()
	const pending = new Set<string>()
	async function pages(root?: string) {
		const visited = new Set<string>()
		let cursor = ''
		do {
			const args = cursor ? ['--cursor=' + cursor] : []
			const data = root ? await call('sub-comments', id, root, ...args) : await call('comments', id, ...args)
			const batch = page.parse(data)
			for (const row of batch.comments) {
				if (row.note_id !== id || row.sub_comments?.some(c => c.note_id !== id)) {
					throw new SyncError('评论与笔记 ID 不一致')
				}
				if (root) {
					// 子回复可以指向另一条回复，所属楼层以本次查询的根评论为准。
					discussion.replies.set(row.id, { target: root, text: row.content })
				} else {
					discussion.include(row, batch.has_more)
					if (row.sub_comment_has_more || (row.sub_comment_count ?? 0) > (row.sub_comments?.length ?? 0)) {
						pending.add(noteId.parse(row.id))
					}
				}
			}
			if (!batch.has_more) return
			if (!batch.cursor || visited.has(batch.cursor) || visited.size >= 99) {
				throw new SyncError('评论分页未推进或超出单组页数限制，未提交该笔记')
			}
			cursor = batch.cursor
			visited.add(cursor)
		} while (cursor)
	}
	await pages()
	for (const root of pending) await pages(root)
	return discussion.threads()
}

type Archive = Awaited<ReturnType<typeof openArchive>>
const attempts = z.record(noteId, z.object({
	at: z.number().int().nonnegative(), reason: z.enum(['unmatched', 'empty', 'image', 'partial', 'error'])
}))
type Reason = z.infer<typeof attempts>[string]['reason']

export async function planBackfill(directory: string, archive: Archive, limit: number) {
	const file = join(directory, 'candidate-attempts.json')
	const previous = await readManifest(file)
	const history = attempts.parse(previous === null ? {} : JSON.parse(previous))
	const queue = await readCandidates(join(directory, 'inbox'))
	const pending = queue.filter(({ noteId }) => !archive.has(noteId) || archive.missingComments(noteId))
	const cutoff = Date.now() - 7 * 86400_000
	const due = pending.filter(({ noteId }) => !history[noteId] || history[noteId].at <= cutoff)
	due.sort((a, b) => (history[a.noteId]?.at ?? 0) - (history[b.noteId]?.at ?? 0) ||
		Number(archive.has(b.noteId)) - Number(archive.has(a.noteId)))
	return {
		pending: pending.length, deferred: pending.length - due.length, batch: due.slice(0, limit),
		async defer(id: string, reason: Reason) {
			history[id] = { at: Date.now(), reason }
			await save(file, JSON.stringify(history) + '\n')
		}
	}
}

export async function syncCli(env: NodeJS.ProcessEnv, args: string[]) {
	const config = settings.safeParse(env)
	if (!config.success) throw new SyncError('请检查 HAKO_XHS_CLI 绝对路径、每词上限 1–20 和候选批量 0–20')
	const words = [...new Set(args.map(a => a.trim()).filter(Boolean))]
	if (!words.length || words.some(w => w.startsWith('-') || w.length > 64)) throw new SyncError('请指定有效搜索词')
	const archive = await openArchive(env.HAKO_IDEAS_REVIEW)
	const call = client(config.data.HAKO_XHS_CLI, env)
	await checkSession(call)
	const plan = config.data.HAKO_XHS_BACKFILL
		? await planBackfill(config.data.HAKO_IDEAS_REVIEW, archive, config.data.HAKO_XHS_BACKFILL) : null
	return collectNotes(call, archive, words, config.data.HAKO_XHS_PER_KEYWORD, plan)
}

export async function collectNotes(call: Call, archive: Archive, words: string[], perWord: number,
	plan: Awaited<ReturnType<typeof planBackfill>> | null) {
	const stats = {
		added: 0, existing: 0, skipped: 0, photos: 0, comments: 0, replies: 0, partial: 0, failedImages: 0,
		candidatesTried: 0, candidatesAdded: 0, repaired: 0, unmatched: 0
	}
	const seen = new Set<string>()

	async function collect(id: string, title: string, word: string): Promise<Reason | null> {
		const response = result.parse(await call('read', id))
		if (!response.items.length) {
			stats.skipped++
			return 'empty'
		}
		const item = exportDetail.parse(response.items[0])
		if (item.id !== id) throw new SyncError('详情与搜索结果 ID 不一致')
		const card = item.note_card
		const reportedComments = card.interact_info?.comment_count
		const { comments, incomplete } = reportedComments === 0
			? { comments: [], incomplete: false } : await readThreads(call, id)
		if (archive.has(id)) {
			const saved = await archive.supplement(id, comments, reportedComments, incomplete)
			if (saved) stats.repaired++
			return archive.missingComments(id) ? 'partial' : null
		}
		const flags = incomplete ? ['部分评论未返回'] : []
		const video = card.type === 'video'
		if (video) flags.push('视频笔记仅保存封面')
		const images = video ? card.image_list.slice(0, 1) : card.image_list
		try {
			const saved = await archive.add({
				id, search: word, title: card.title.trim() || title, body: card.desc,
				images: images.map(img => img.url_default || img.url || img.info_list?.[0]?.url || img.url_pre || ''),
				comments, reportedComments, flags
			})
			if (!saved) return null
			stats.added++
			stats.photos += saved.images.length
			stats.comments += comments.length
			stats.replies += comments.reduce((n, c) => n + c.replies.length, 0)
			if (saved.flags.includes('部分评论未返回')) {
				stats.partial++
				return 'partial'
			}
			return null
		} catch (err) {
			if (!(err instanceof ImageError)) throw err
			stats.failedImages++
			return 'image'
		}
	}

	if (plan) {
		for (const { noteId: id, title, topic } of plan.batch) {
			seen.add(id)
			stats.candidatesTried++
			// 旧清单只有标题和 ID。使用搜索返回的正常访问上下文，不能把同名笔记当成候选。
			if (title.startsWith('-') || title.length > 64 || title.includes('\0')) {
				stats.skipped++
				await plan.defer(id, 'unmatched')
				continue
			}
			const matches = result.parse(await call('search', title, '--type', 'all'))
			if (!matches.items.some(item => candidateHit.safeParse(item).data?.id === id)) {
				stats.unmatched++
				await plan.defer(id, 'unmatched')
				continue
			}
			const stored = archive.has(id)
			let reason: Reason | null
			try {
				reason = await collect(id, title, topic)
			} catch (err) {
				if (!(err instanceof CliPaused)) await plan.defer(id, 'error')
				throw err
			}
			if (reason) await plan.defer(id, reason)
			if (!stored && archive.has(id)) stats.candidatesAdded++
		}
	}
	for (const word of words) {
		const hits = result.parse(await call('search', word, '--sort', 'latest', '--type', 'image'))
		let count = 0
		for (const raw of hits.items) {
			const parsed = hit.safeParse(raw)
			if (!parsed.success) {
				stats.skipped++
				continue
			}
			const { id, note_card } = parsed.data
			if (archive.has(id) || seen.has(id)) {
				stats.existing++
				continue
			}
			if (count >= perWord) break
			count++
			seen.add(id)
			await collect(id, note_card.display_title ?? '', word)
		}
	}
	return stats
}

async function checkSession(call: Call) {
	if (status.parse(await call('status')).user.guest) throw new CliPaused('xhs 会话为游客，请重新扫码登录')
}

// 在服务器上与数据库分开运行。登录态只装载到这个进程所在的采集容器。
if (import.meta.main) {
	try {
		const args = process.argv.slice(2)
		if (args.length === 1 && args[0] === '--status') {
			await checkSession(client(settings.parse(process.env).HAKO_XHS_CLI, process.env))
			console.log('xhs 登录有效')
		} else {
			const totals = await syncCli(process.env, args)
			console.log('采集', totals)
			if (totals.failedImages) process.exitCode = 1
		}
	} catch (err) {
		console.error(err instanceof SyncError ? err.message : '采集中止，请检查 CLI 响应格式、配置和审阅目录')
		process.exitCode = err instanceof CliPaused ? 20 : 1
	}
}
