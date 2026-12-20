import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { z } from 'zod'
import { ImageError, openArchive, SyncError } from './archive.ts'
import { localDirectory, noteId } from './source.ts'

const picture = z.object({
	local_path: z.string().optional(),
	url_default: z.string().optional(),
	url: z.string().optional(),
	info_list: z.array(z.object({ url: z.string() })).optional(),
	url_pre: z.string().optional()
})
const count = z.union([z.number(), z.string()]).optional().transform(value => {
	if (value !== undefined && /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value))) return Number(value)
})
export const exportDetail = z.object({
	id: noteId,
	note_card: z.object({
		note_id: noteId, type: z.enum(['normal', 'video']), title: z.string(), desc: z.string(),
		interact_info: z.object({ comment_count: count }).optional(),
		image_list: z.array(picture).min(1).max(100)
	})
}).refine(item => item.id === item.note_card.note_id)
const reply = z.object({
	id: z.string().min(1), note_id: noteId, content: z.string(),
	target_comment: z.object({ id: z.string().min(1) }).nullish()
})
export const exportComment = reply.extend({
	sub_comments: z.array(reply).nullish(), sub_comment_count: count
})
const envelope = z.object({
	success: z.literal(true).optional(),
	data: z.object({
		items: z.array(z.unknown()).optional(),
		comments: z.array(z.unknown()).optional(),
		has_more: z.boolean().optional()
	})
})
type Card = z.infer<typeof exportDetail>['note_card']
type Comment = z.infer<typeof exportComment>

export class Discussion {
	roots = new Map<string, Comment>()
	replies = new Map<string, { target: string; text: string }>()
	hasLastPage = false
	hasMore = false

	include(c: Comment, more?: boolean) {
		if (c.target_comment) {
			if (!this.replies.has(c.id)) this.replies.set(c.id, { target: c.target_comment.id, text: c.content })
			return
		}
		if (more === false) this.hasLastPage = true
		if (more === true) this.hasMore = true
		this.roots.set(c.id, c)
		// 内联位置能确定根楼层，即使中间回复所在的分页缺失。
		for (const r of c.sub_comments ?? []) {
			if (r.note_id === c.note_id) this.replies.set(r.id, { target: c.id, text: r.content })
		}
	}

	threads() {
		const groups = new Map<string, { text: string; replies: string[] }>()
		for (const [id, c] of this.roots) groups.set(id, { text: c.content, replies: [] })
		let orphaned = 0
		for (const [id, r] of this.replies) {
			if (groups.has(id)) continue
			let target = r.target
			const visited = new Set([id])
			while (!groups.has(target) && !visited.has(target)) {
				const parent = this.replies.get(target)
				if (!parent) break
				visited.add(target)
				target = parent.target
			}
			const group = groups.get(target)
			if (group) group.replies.push(r.text)
			else orphaned++
		}
		const incomplete = (this.hasMore && !this.hasLastPage) || orphaned > 0 ||
			[...this.roots].some(([id, c]) => (c.sub_comment_count ?? 0) > groups.get(id)!.replies.length)
		return { comments: [...groups.values()], incomplete, orphaned }
	}
}

async function* jsonFiles(folder: string): AsyncGenerator<string> {
	const entries = await readdir(folder, { withFileTypes: true })
	entries.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
	for (const file of entries) {
		const path = join(folder, file.name)
		if (file.isDirectory()) yield* jsonFiles(path)
		else if (file.isFile() && /\.json$/i.test(file.name)) yield path
	}
}

async function imageInput(dir: string, image: z.infer<typeof picture>) {
	const src = image.local_path || image.url_default || image.url || image.info_list?.[0]?.url || image.url_pre
	if (!src) throw new ImageError('图片缺少地址')
	if (!image.local_path && /^https?:\/\//i.test(src)) return src
	const parts = src.split(/[\\/]/)
	if (parts.some(p => !p || p === '..' || /[:\0]/.test(p)) || !/\.(jpe?g|png|webp|heic|avif)$/i.test(src)) {
		throw new ImageError('请使用导出文件旁的相对图片路径')
	}
	const file = join(dir, ...parts)
	const resolved = await realpath(file).catch(() => null)
	if (resolved !== file) throw new ImageError('本地图片不存在或路径包含链接')
	const info = await stat(file)
	if (!info.isFile() || info.size > 16 * 1024 * 1024) throw new ImageError('本地图片不可用')
	return readFile(file)
}

export async function syncExport(env: NodeJS.ProcessEnv, folder: string) {
	if (!folder || !localDirectory(resolve(folder))) throw new SyncError('请指定本机导出目录')
	const directory = await realpath(folder)
	const totals = { added: 0, existing: 0, skipped: 0, photos: 0, comments: 0, orphaned: 0, failedImages: 0 }
	const cards = new Map<string, { card: Card; dir: string }>()
	const discussions = new Map<string, Discussion>()

	// 先归并全部分页再写清单；同一笔记在存档后不会被后来的分页覆盖。
	for await (const file of jsonFiles(directory)) {
		let payload: unknown
		try {
			payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readFile(file)))
		} catch {
			throw new SyncError('导出目录含无法读取的 UTF-8 JSON，请检查文件是否完整')
		}
		for (const row of Array.isArray(payload) ? payload : [payload]) {
			const response = envelope.safeParse(row)
			const data = response.success ? response.data.data : undefined
			for (const raw of data?.comments ?? []) {
				const parsed = exportComment.safeParse(raw)
				if (!parsed.success) throw new SyncError('评论分页格式不符，请检查评论 ID、笔记 ID 和正文')
				const c = parsed.data
				const group = discussions.get(c.note_id) ?? new Discussion()
				group.include(c, data?.has_more)
				discussions.set(c.note_id, group)
			}
			for (const raw of data ? data.items ?? [] : [row]) {
				const item = exportDetail.safeParse(raw)
				if (!item.success) {
					totals.skipped++
					continue
				}
				const { id, note_card } = item.data
				cards.set(id, { card: note_card, dir: dirname(file) })
			}
		}
	}

	const archive = await openArchive(env.HAKO_IDEAS_REVIEW)
	for (const [id, { card, dir }] of cards) {
		if (archive.has(id)) {
			totals.existing++
			continue
		}
		const { comments, incomplete, orphaned } = (discussions.get(id) ?? new Discussion()).threads()
		const video = card.type === 'video'
		const flags = []
		if (video) flags.push('视频笔记仅保存封面')
		if (incomplete) flags.push('部分评论未返回')
		try {
			const images = []
			for (const image of video ? card.image_list.slice(0, 1) : card.image_list) {
				images.push(await imageInput(dir, image))
			}
			const saved = await archive.add({
				id, title: card.title.trim() || (video ? '视频笔记' : '图文笔记'), body: card.desc, images, comments,
				reportedComments: card.interact_info?.comment_count, flags, search: '小红书离线导出'
			})
			if (!saved) {
				totals.existing++
				continue
			}
			totals.added++
			totals.photos += saved.images.length
			totals.comments += saved.capturedComments ?? 0
			totals.orphaned += orphaned
		} catch (err) {
			if (!(err instanceof ImageError)) throw err
			totals.failedImages++
			totals.skipped++
		}
	}
	return totals
}

if (import.meta.main) {
	try {
		if (process.argv.length !== 3) throw new SyncError('请指定一个导出目录')
		console.log(await syncExport(process.env, process.argv[2]))
	} catch (err) {
		console.error(err instanceof SyncError ? err.message : '导入中止，请检查导出目录和本机审阅库。')
		process.exitCode = 1
	}
}
