import { readdir, readFile, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { ImageError, openArchive, SyncError } from './archive.ts'
import { noteId } from './source.ts'

const identity = z.object({ id: noteId })
const post = z.object({
	title: z.string(),
	body: z.string(),
	topic: z.string().trim().nullish(),
	slides: z.string().trim().nullish(),
	images: z.array(z.string().regex(/^https:\/\/sns-[a-z0-9-]+\.xhscdn\.com\/[^?#\s\\]+$/)).max(100),
	inlineMedia: z.array(z.string()).max(1000).optional(),
	groups: z.array(z.array(z.string())),
	total: z.string().nullish()
})

function complete(slides: string | null | undefined, count: number) {
	if (!slides) return count === 1
	const position = /^(\d+)\s*\/\s*(\d+)$/.exec(slides)
	return position && Number(position[1]) >= 1 && Number(position[1]) <= count && Number(position[2]) === count
}

async function inboxFiles(root: string) {
	const inbox = join(root, 'inbox')
	const path = await realpath(inbox).catch(error => {
		if (error.code !== 'ENOENT') throw error
	})
	if (!path) return []
	if (path !== inbox) throw new SyncError('网页批次目录不能是链接')
	const files = await readdir(inbox, { withFileTypes: true })
	return files.filter(file => file.isFile() && /^posts-.+\.json$/.test(file.name))
		.map(file => join(inbox, file.name))
		.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
}

export async function syncBrowser(env: NodeJS.ProcessEnv) {
	const root = env.HAKO_IDEAS_REVIEW
	if (!root) throw new SyncError('请设置本机绝对目录 HAKO_IDEAS_REVIEW')
	const archive = await openArchive(root)
	const totals = {
		added: 0, existing: 0, skipped: 0, photos: 0, comments: 0,
		failedImages: 0, incomplete: 0, invalid: 0, invalidBatches: 0
	}
	for (const file of await inboxFiles(await realpath(root))) {
		const bytes = await readFile(file)
		let rows: unknown
		try {
			rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
		} catch {
			totals.invalidBatches++
			continue
		}
		if (!Array.isArray(rows)) {
			totals.invalidBatches++
			continue
		}
		for (const raw of rows) {
			// 旧批次可能含已失效的临时图片路径。只查 ID，不读取本地图片。
			const key = identity.safeParse(raw)
			if (key.success && archive.has(key.data.id)) {
				totals.existing++
				continue
			}
			const parsed = post.safeParse(raw)
			if (!key.success || !parsed.success) {
				totals.invalid++
				totals.skipped++
				continue
			}
			const { title, body, images, inlineMedia, slides, groups, total, topic } = parsed.data
			if (!complete(slides, images.length)) {
				totals.incomplete++
				totals.skipped++
				continue
			}
			const reported = total?.match(/共\s*(\d+)\s*条评论/)?.[1]
			const comments = groups.filter(group => group.length).map(([text, ...replies]) => ({ text, replies }))
			try {
				const saved = await archive.add({
					id: key.data.id, title, body, images, inlineMedia, comments, search: topic || '小红书网页',
					reportedComments: reported && Number.isSafeInteger(Number(reported)) ? Number(reported) : undefined
				})
				if (!saved) {
					totals.existing++
					continue
				}
				totals.added++
				totals.photos += saved.images.length
				totals.comments += saved.capturedComments ?? 0
			} catch (error) {
				if (!(error instanceof ImageError)) throw error
				totals.failedImages++
				totals.skipped++
			}
		}
	}
	return totals
}
