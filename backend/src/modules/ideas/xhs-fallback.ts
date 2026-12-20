import { review } from './storage.ts'
import { db } from '../../db.ts'

export type ArchiveCard = {
	id: string
	title: string
	type: string
	author: { name: string; id: string }
	cover: string | null
	likes: null
	archiveId: string
	tags: string[]
}
export type ArchiveNote = {
	id: string
	title: string
	desc: string
	type: string
	author: { name: string; id: string }
	images: { url: string; width: number; height: number }[]
	stats: { likes: null; collects: null; comments: number; shares: null }
	tags: string[]
	publishedAt: string | null
	ipLocation: null
	video: null
	archiveId: string
}
export type ArchiveRelated = { keyword: string; items: ArchiveCard[] }
export type ArchiveReply = {
	id: string
	author: { name: string; id: string }
	content: string
	createdAt: number | null
	likes: number | null
	ipLocation: string | null
	replyTo: string | null
}
export type ArchiveComment = {
	id: string
	author: { name: string; id: string }
	content: string
	createdAt: number | null
	likes: number | null
	ipLocation: string | null
	repliesCount: number
	repliesHasMore: boolean
	repliesCursor: string | null
	replies: ArchiveReply[]
}
export type ArchiveCommentPage = { items: ArchiveComment[]; cursor: string | null; hasMore: boolean }
export type ArchiveReplyPage = { items: ArchiveReply[]; cursor: string | null; hasMore: boolean }

type Row = {
	id: string
	title: string
	tags: unknown
	images: unknown
	detail: unknown
	provenance: unknown
}
type ThreadRow = { position: number; content: string; replies: unknown }

const unknownAuthor = { name: '', id: '' }

function record(value: unknown): Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? value as Record<string, unknown> : {}
}

function strings(value: unknown) {
	return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function mediaUrl(hex: string, index: number | 'thumb') {
	return '/api/ideas/xhs/media/' + hex + '/' + index
}

// 入库时视频笔记带有“视频”标记，卡片只需要区分是否是视频封面。
function noteType(provenance: Record<string, unknown>) {
	return Array.isArray(provenance.flags) &&
		provenance.flags.some(flag => typeof flag === 'string' && flag.includes('视频')) ? 'video' : 'normal'
}

function likePattern(query: string) {
	return '%' + query.replace(/[\\%_]/g, char => '\\' + char) + '%'
}

function toCard(row: Row): ArchiveCard {
	const hex = row.id.slice(4)
	const images = Array.isArray(row.images) ? row.images : []
	return {
		id: hex,
		title: row.title,
		type: noteType(record(row.provenance)),
		author: { ...unknownAuthor },
		cover: images.length ? mediaUrl(hex, 'thumb') : null,
		likes: null,
		archiveId: row.id,
		tags: strings(row.tags)
	}
}

export async function archiveSearch(query: string, limit: number): Promise<ArchiveCard[]> {
	if (!review) return []
	const result = await db.query<Row>(
		`SELECT id, title, tags, images, detail, provenance FROM ideas
		WHERE kind = 'note' AND status = 'local_review'
			AND (title ILIKE $1 OR coalesce(detail->>'body', '') ILIKE $1)
		ORDER BY updated_at DESC, id LIMIT $2`,
		[likePattern(query), limit]
	)
	return result.rows.map(toCard)
}

export async function archiveNote(id: string): Promise<ArchiveNote | null> {
	if (!review) return null
	const result = await db.query<Row>(
		`SELECT id, title, tags, images, detail, provenance FROM ideas
		WHERE id = $1 AND kind = 'note' AND status = 'local_review' LIMIT 1`,
		['xhs-' + id]
	)
	const row = result.rows[0]
	if (!row) return null
	const hex = row.id.slice(4)
	const detail = record(row.detail)
	const provenance = record(row.provenance)
	const images = Array.isArray(row.images) ? row.images.map((value, index) => {
		const picture = record(value)
		return {
			url: mediaUrl(hex, index),
			width: typeof picture.width === 'number' && Number.isFinite(picture.width) ? picture.width : 0,
			height: typeof picture.height === 'number' && Number.isFinite(picture.height) ? picture.height : 0
		}
	}) : []
	const comments = typeof detail.commentCount === 'number' && Number.isFinite(detail.commentCount)
		? detail.commentCount : 0
	return {
		id: hex,
		title: row.title,
		desc: typeof detail.body === 'string' ? detail.body : '',
		type: noteType(provenance),
		author: { ...unknownAuthor },
		images,
		stats: { likes: null, collects: null, comments, shares: null },
		tags: strings(row.tags),
		publishedAt: typeof provenance.capturedOn === 'string' ? provenance.capturedOn : null,
		ipLocation: null,
		video: null,
		archiveId: row.id
	}
}

export async function archiveRelated(id: string, limit: number): Promise<ArchiveRelated | null> {
	if (!review) return null
	const note = await db.query<{ id: string; title: string; tags: unknown }>(
		`SELECT id, title, tags FROM ideas WHERE id = $1 AND kind = 'note' AND status = 'local_review' LIMIT 1`,
		['xhs-' + id]
	)
	const row = note.rows[0]
	if (!row) return null
	const keyword = strings(row.tags).map(tag => tag.trim()).find(Boolean) ?? row.title.trim().slice(0, 20)
	if (!keyword) return { keyword: '', items: [] }
	const result = await db.query<Row>(
		`SELECT id, title, tags, images, detail, provenance FROM ideas
		WHERE kind = 'note' AND status = 'local_review' AND id <> $1
			AND (tags ? $2 OR title ILIKE $3 OR coalesce(detail->>'body', '') ILIKE $3)
		ORDER BY updated_at DESC, id LIMIT $4`,
		['xhs-' + id, keyword, likePattern(keyword), limit]
	)
	return { keyword, items: result.rows.map(toCard) }
}

async function noteExists(id: string) {
	const result = await db.query<{ id: string }>(
		`SELECT id FROM ideas WHERE id = $1 AND kind = 'note' AND status = 'local_review' LIMIT 1`,
		['xhs-' + id]
	)
	return result.rows.length > 0
}

function replyItems(commentId: string, replies: unknown): ArchiveReply[] {
	if (!Array.isArray(replies)) return []
	return replies.filter((text): text is string => typeof text === 'string').map((content, index) => ({
		id: commentId + '-' + index,
		author: { ...unknownAuthor },
		content,
		createdAt: null,
		likes: null,
		ipLocation: null,
		replyTo: null
	}))
}

function toComment(row: ThreadRow): ArchiveComment {
	const commentId = 'archive-' + row.position
	return {
		id: commentId,
		author: { ...unknownAuthor },
		content: row.content,
		createdAt: null,
		likes: null,
		ipLocation: null,
		repliesCount: Array.isArray(row.replies) ? row.replies.length : 0,
		repliesHasMore: false,
		repliesCursor: null,
		replies: replyItems(commentId, row.replies)
	}
}

export async function archiveComments(id: string, cursor?: string | null): Promise<ArchiveCommentPage | null> {
	if (!review) return null
	if (!await noteExists(id)) return null
	const offset = cursor && /^\d{1,5}$/.test(cursor) ? Number(cursor) : 0
	const result = await db.query<ThreadRow>(
		`SELECT position, content, replies FROM idea_threads WHERE idea_id = $1 ORDER BY position LIMIT 21 OFFSET $2`,
		['xhs-' + id, offset]
	)
	const hasMore = result.rows.length > 20
	return {
		items: result.rows.slice(0, 20).map(toComment),
		cursor: hasMore ? String(offset + 20) : null,
		hasMore
	}
}

export async function archiveReplies(id: string, rootId: string, cursor?: string | null): Promise<ArchiveReplyPage | null> {
	if (!review) return null
	const match = /^archive-(\d{1,5})$/.exec(rootId)
	if (!match) return null
	if (!await noteExists(id)) return null
	const position = Number(match[1])
	const result = await db.query<Pick<ThreadRow, 'position' | 'replies'>>(
		`SELECT position, replies FROM idea_threads WHERE idea_id = $1 AND position = $2 LIMIT 1`,
		['xhs-' + id, position]
	)
	const row = result.rows[0]
	if (!row) return null
	return { items: replyItems('archive-' + row.position, row.replies), cursor: null, hasMore: false }
}
