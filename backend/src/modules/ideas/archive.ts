import { randomUUID } from 'node:crypto'
import { mkdir, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { z } from 'zod'
import { localDirectory, note, noteId } from './source.ts'

export type ArchiveInput = {
	id: string
	title: string
	body: string
	search: string
	images: (string | Buffer)[]
	inlineMedia?: string[]
	comments: { text: string; replies: string[] }[]
	reportedComments?: number
	flags?: string[]
	capturedOn?: string
}

export type Prepared = Omit<ArchiveInput, 'images' | 'inlineMedia'> & Pick<z.infer<typeof note>, 'images' | 'inlineMedia'>

export const plain = z.string().transform(value => value.replaceAll('\0', '')
	.replace(/([?&](?:xsec_token|token)=)[^&\s]*/gi, '$1[已移除]'))
export const commentText = plain.transform(value => value.replace(/@[^\s，。！？：:、]+/g, '@用户'))

export class SyncError extends Error {}
export class ImageError extends SyncError {}

export async function bounded(url: string, options: RequestInit, maxMiB: number) {
	const response = await fetch(url, { ...options, redirect: 'error' })
	const max = maxMiB * 1024 * 1024
	if (!response.ok || !response.body || Number(response.headers.get('content-length')) > max) {
		await response.body?.cancel()
		throw new SyncError('响应不可用或超过大小限制，HTTP ' + response.status)
	}
	const chunks: Uint8Array[] = []
	let size = 0
	for await (const chunk of response.body) {
		size += chunk.byteLength
		if (size > max) throw new SyncError('响应超过大小限制')
		chunks.push(chunk)
	}
	return Buffer.concat(chunks, size)
}

function imageUrl(src: string) {
	if (!URL.canParse(src)) throw new ImageError('图片地址无效')
	const url = new URL(src)
	if (!/^https?:$/.test(url.protocol) || url.port || url.username || url.password ||
		!/^sns-[a-z0-9-]+\.xhscdn\.com$/.test(url.hostname)) {
		throw new ImageError('详情包含非受信图片地址')
	}
	url.protocol = 'https:'
	return url.href
}

export async function save(file: string, content: string | Buffer) {
	const temp = file + '.' + randomUUID() + '.tmp'
	try {
		await writeFile(temp, content, { flag: 'wx', mode: 0o600 })
		await rename(temp, file)
	} catch (err) {
		await unlink(temp).catch(() => {})
		throw err
	}
}

async function decode(url: string | Buffer) {
	const data = typeof url === 'string' ? await bounded(url, { signal: AbortSignal.timeout(30_000) }, 16) : url
	if (!data.length || data.length > 16 * 1024 * 1024) throw new SyncError('图片为空或超过 16 MiB')
	const decoder = sharp(data, { limitInputPixels: 40_000_000 })
	const meta = await decoder.metadata()
	if (!['jpeg', 'png', 'webp', 'heif'].includes(meta.format) || (meta.pages ?? 1) > 1) {
		throw new SyncError('图片格式不支持')
	}
	return decoder.autoOrient().webp({ quality: 88 }).toBuffer({ resolveWithObject: true })
}

async function picture(root: string, src: string, url: string | Buffer) {
	const output = await decode(url).catch(err => {
		throw new ImageError(err instanceof SyncError ? err.message : '图片未能下载或解码')
	})
	await save(join(root, src), output.data)
	return { src, width: output.info.width, height: output.info.height }
}

export async function readManifest(file: string): Promise<string | null> {
	try {
		return await readFile(file, 'utf8')
	} catch (err) {
		if (err instanceof Error && 'code' in err && err.code === 'ENOENT') return null
		throw err
	}
}

type RecordNote = z.infer<typeof note>

function sanitizeThreads(input: ArchiveInput['comments']) {
	const comments = input.map(c => ({
		text: commentText.parse(c.text), replies: c.replies.map(r => commentText.parse(r))
	}))
	const capturedComments = comments.reduce((sum, c) => sum + 1 + c.replies.length, 0)
	return { comments, capturedComments }
}

function needsComments(item: RecordNote) {
	return item.flags.includes('部分评论未返回') ||
		(item.capturedComments ?? sanitizeThreads(item.comments).capturedComments) < item.reportedComments
}

// 旧网页批次没有评论 ID。按楼层及回复内容的出现次数核对，不能以新页替换掉旧评论。
function retainsThreads(before: RecordNote['comments'], after: RecordNote['comments']) {
	const keys = (threads: RecordNote['comments']) => threads.flatMap(c =>
		[JSON.stringify([c.text]), ...c.replies.map(r => JSON.stringify([c.text, r]))])
	const remaining = new Map<string, number>()
	for (const key of keys(after)) remaining.set(key, (remaining.get(key) ?? 0) + 1)
	for (const key of keys(before)) {
		const n = remaining.get(key)
		if (!n) return false
		remaining.set(key, n - 1)
	}
	return true
}

export async function openArchive(directory: string | undefined) {
	if (!directory || !localDirectory(directory)) throw new SyncError('请设置本机绝对目录 HAKO_IDEAS_REVIEW')
	const root = directory
	const dir = join(root, 'images')
	await mkdir(dir, { recursive: true })
	if (await realpath(dir) !== join(await realpath(root), 'images')) throw new SyncError('图片目录不能是链接')
	const file = join(root, 'sources.json')
	let previous = await readManifest(file)
	const rows: z.infer<typeof note>[] = previous === null ? [] : JSON.parse(previous)
	const seen = new Map(z.array(note).parse(rows).map((row, index) => [row.id, index]))
	if (seen.size !== rows.length) throw new SyncError('原清单中存在重复 ID')

	async function prepare(input: ArchiveInput): Promise<Prepared> {
		const id = noteId.parse(input.id)
		if (seen.has(id)) throw new SyncError('该笔记已存档')
		if (!input.images.length) throw new ImageError('图片列表为空')
		const urls = input.images.map(image => typeof image === 'string' ? imageUrl(image) : image)
		const images = []
		for (const [index, url] of urls.entries()) {
			const src = 'images/' + id + '-' + String(index + 1).padStart(2, '0') + '.webp'
			images.push(await picture(root, src, url))
		}
		const inlineMedia = []
		for (const [index, url] of (input.inlineMedia ?? []).entries()) {
			const src = 'images/' + id + '-inline-' + String(index + 1).padStart(2, '0') + '.webp'
			const emoji = /^https:\/\/picasso-static\.xiaohongshu\.com\/fe-platform\/[a-zA-Z0-9_-]+\.png$/.test(url)
			inlineMedia.push(await picture(root, src, emoji ? url : imageUrl(url)))
		}
		return { ...input, images, inlineMedia: inlineMedia.length ? inlineMedia : undefined }
	}

	async function commit(input: Prepared) {
		const { id, reportedComments, images } = input
		if (seen.has(id)) return null
		const { comments, capturedComments } = sanitizeThreads(input.comments)
		const flags = new Set(input.flags)
		if (reportedComments === undefined) flags.add('评论总数未提供精确值')
		else if (reportedComments > capturedComments) flags.add('部分评论未返回')
		const record = note.parse({
			id, source: '小红书', url: 'https://www.xiaohongshu.com/explore/' + id,
			title: plain.parse(input.title).trim() || '图文笔记', body: plain.parse(input.body), images, inlineMedia: input.inlineMedia, comments,
			flags: [...flags], reportedComments: reportedComments ?? capturedComments, capturedComments,
			search: plain.parse(input.search), capturedOn: input.capturedOn ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }),
			rights: { text: 'unverified', images: 'unverified', comments: 'unverified' }, status: 'local_review'
		})
		await persist(record, rows.length)
		return record
	}

	async function persist(record: RecordNote, index: number) {
		if (await readManifest(file) !== previous) throw new SyncError('审阅清单已被其他程序修改，请重新同步')
		rows[index] = record
		previous = JSON.stringify(rows, null, '\t') + '\n'
		await save(file, previous)
		seen.set(record.id, index)
	}

	async function supplement(id: string, input: ArchiveInput['comments'], reported: number | undefined, incomplete: boolean) {
		const index = seen.get(id)
		if (index === undefined) return null
		const old = rows[index]
		const { comments, capturedComments } = sanitizeThreads(input)
		if (!needsComments(old) || capturedComments <= (old.capturedComments ?? sanitizeThreads(old.comments).capturedComments)
			|| !retainsThreads(old.comments, comments)) return null
		const reportedComments = Math.max(old.reportedComments, reported ?? 0)
		const flags = old.flags.filter(f => f !== '部分评论未返回')
		if (incomplete || reportedComments > capturedComments) flags.push('部分评论未返回')
		const record = { ...old, comments, capturedComments, reportedComments, flags, commentsRepaired: true }
		await persist(record, index)
		return record
	}

	return {
		has: (id: string) => seen.has(id),
		missingComments(id: string) {
			const index = seen.get(id)
			return index !== undefined && needsComments(rows[index])
		},
		supplement,
		prepare, commit,
		async add(input: ArchiveInput) {
			if (seen.has(input.id)) return null
			return commit(await prepare(input))
		}
	}
}
