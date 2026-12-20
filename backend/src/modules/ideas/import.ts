import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import sharp from 'sharp'
import { z } from 'zod'
import { config } from '../../config.ts'
import { db, orm } from '../../db.ts'
import type { Transaction } from '../families/couples.ts'
import { candidates, ideas, threads } from './schema.ts'
import { image, note, thread } from './source.ts'
import { fileFor, originals, review } from './storage.ts'
import { readCandidates } from './candidates.ts'
import { readManifest } from './archive.ts'

const text = z.string().trim().min(1)
const integer = z.number().int().nonnegative()
const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/)
const activity = z.object({
	id: id.refine(value => !value.startsWith('xhs-')), status: z.literal('published'),
	title: text, category: text, tags: z.array(text), durationMin: integer, durationMax: integer.positive(),
	budgetMinCents: integer, budgetMaxCents: integer, weight: z.number().int(),
	place: text, weather: z.array(text), seasons: z.array(text), preparation: text, reservation: z.boolean(),
	mood: text, energy: text, difficulty: text, summary: text, intro: text,
	heading: text.optional(), sticker: text.optional(),
	items: z.array(text).min(1).max(100), steps: z.array(text).min(1), tip: text, photoTip: text, modules: z.array(text),
	rainAlternative: id.nullable(), media: z.object({ cover: image, gallery: z.array(image), rights: text }),
	source: text, referenceIds: z.array(text), copyReview: text
}).refine(row => row.durationMin <= row.durationMax && row.budgetMinCents <= row.budgetMaxCents &&
	new Set(row.items).size === row.items.length)

type Entry = { inlineMedia?: z.infer<typeof image>[]; repaired?: boolean; row: typeof ideas.$inferInsert; comments: z.infer<typeof thread>[] }

function originalEntry(a: z.infer<typeof activity>): Entry {
	const { id, title, category, tags, durationMin, durationMax, place, weather, seasons, preparation, reservation,
		mood, energy, difficulty, summary, intro, heading, sticker, items, steps, tip, photoTip, modules, budgetMinCents, budgetMaxCents,
		rainAlternative, media, weight, source, referenceIds, copyReview } = a
	return { row: {
		id, title, category, tags, durationMax, kind: 'original', status: 'published', weight,
		features: { durationMin, place, weather, seasons, preparation, reservation, mood, energy },
		images: [media.cover, ...media.gallery],
		detail: { body: intro, summary, budgetMinCents, budgetMaxCents, difficulty, heading, sticker, items, steps, tip, photoTip,
			modules, rainAlternative, commentCount: 0, reportedComments: 0, sourceUrl: '' },
		provenance: { source, referenceIds, copyReview, rights: media.rights }
	}, comments: [] }
}

// 笔记的主题只作索引；不根据正文中的数字推断时长、预算或可预约性。
const topics: Record<string, RegExp> = {
	户外: /户外|公园|野餐|爬山|露营|徒步/, 宅家: /宅家|居家|在家|客厅/,
	手工: /手工|手作|陶艺|拼豆|DIY/i, 游戏: /游戏|纸笔|桌游|默契/, 美食: /美食|做饭|烘焙|餐厅|二人食/,
	运动: /运动|骑行|羽毛球|攀岩/, 旅行: /旅行|旅游|出游|攻略/, 周末: /周末|周六|周日/,
	拍照: /拍照|摄影|写真|出片/, 约会: /约会|浪漫|情侣/
}
function noteEntry(n: z.infer<typeof note>, i: number): Entry {
	const { title, body, comments, reportedComments, images, capturedOn, flags, rights } = n
	const tags = Object.keys(topics).filter(key => topics[key].test(title + '\n' + body))
	const commentCount = comments.reduce((sum, group) => sum + group.replies.length + 1, 0)
	return { inlineMedia: n.inlineMedia, repaired: n.commentsRepaired, row: {
		id: 'xhs-' + n.id, title, category: tags[0] ?? '约会', tags, durationMax: null,
		kind: 'note', status: 'local_review', weight: -i, features: {}, images,
		detail: { body, summary: '', budgetMinCents: null, budgetMaxCents: null, difficulty: '',
			items: [], steps: [], tip: '', photoTip: '', modules: [], rainAlternative: null,
			commentCount, reportedComments, sourceUrl: n.url },
		provenance: { capturedOn, flags, rights, inlineMedia: n.inlineMedia }
	}, comments }
}

async function validate(entries: Entry[]) {
	const ids = new Set(entries.map(e => e.row.id))
	if (ids.size !== entries.length) throw new Error('同一份清单中有重复的灵感 ID')
	for (const { row, inlineMedia = [] } of entries) {
		if (row.detail.rainAlternative && !ids.has(row.detail.rainAlternative)) {
			throw new Error(row.id + ' 的雨天备选不存在')
		}
		for (const picture of [...row.images, ...inlineMedia]) {
			const info = await sharp(fileFor(row.kind, picture.src)).metadata()
			if (info.format !== 'webp' || info.width !== picture.width || info.height !== picture.height) {
				throw new Error('图片格式或宽高不符：' + picture.src)
			}
		}
	}
}

async function replace(tx: Transaction, entries: Entry[]) {
	const ids = entries.map(e => e.row.id)
	await tx.execute(sql`UPDATE ideas SET status='archived', updated_at=now()
		WHERE kind=${entries[0].row.kind} AND status<>'archived'
		AND id NOT IN (SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`)
	await writeEntries(tx, entries)
}

async function writeEntries(tx: Transaction, entries: Entry[]) {
	for (const { row, comments } of entries) {
		const { id, ...values } = row
		await tx.insert(ideas).values(row).onConflictDoUpdate({
			target: ideas.id, set: { ...values, updatedAt: new Date() }
		})
		if (row.kind === 'note') await writeThreads(tx, id, comments)
	}
}

async function writeThreads(tx: Transaction, id: string, comments: Entry['comments']) {
	await tx.execute(sql`DELETE FROM idea_threads WHERE idea_id=${id}`)
	const rows = comments.map(({ text, replies }, position) => ({ ideaId: id, position, text, replies }))
	for (let i = 0; i < rows.length; i += 500) await tx.insert(threads).values(rows.slice(i, i + 500))
}

// 仅补齐本次采集标记的评论快照，不覆盖正文、图片、下架状态或人工审阅字段。
async function repairThreads(tx: Transaction, entry: Entry) {
	const { id, detail, provenance } = entry.row
	const counts = { commentCount: detail.commentCount, reportedComments: detail.reportedComments }
	const updated = await tx.execute(sql`UPDATE ideas SET
		detail=detail || ${JSON.stringify(counts)}::jsonb,
		provenance=jsonb_set(provenance, '{flags}', ${JSON.stringify(provenance)}::jsonb->'flags'), updated_at=now()
		WHERE id=${id} AND kind='note' AND status='local_review'
		AND (detail->>'commentCount')::int < ${detail.commentCount}
		AND ((detail->>'commentCount')::int < (detail->>'reportedComments')::int
		     OR provenance->'flags' ? '部分评论未返回')`)
	if (!updated.rowCount) return false
	await writeThreads(tx, id, entry.comments)
	return true
}

// 情侣使用的内容与候选分表存放。即使只有部分批次，也不会归档旧笔记或覆盖人工下架状态。
export async function appendReview() {
	if (!config.DATABASE_URL || !review) throw new Error('增量入库需要本机数据库和审阅目录')
	const file = await readManifest(join(review, 'sources.json'))
	const entries = file === null ? [] : z.array(note).parse(JSON.parse(file)).map(noteEntry)
	const queue = await readCandidates(join(review, 'inbox'))
	return orm.transaction(async tx => {
		await tx.execute(sql`SELECT pg_advisory_xact_lock(830215)`)
		const stored = await tx.select({ id: ideas.id }).from(ideas).where(sql`${ideas.kind}='note'`)
		const seen = new Set(stored.map(item => item.id))
		const pending = entries.filter(item => !seen.has(item.row.id))
		await validate(pending)
		await writeEntries(tx, pending)
		let repaired = 0
		for (const item of entries) {
			if (item.repaired && seen.has(item.row.id) && await repairThreads(tx, item)) repaired++
		}
		let discovered = 0
		for (let i = 0; i < queue.length; i += 500) {
			const added = await tx.insert(candidates).values(queue.slice(i, i + 500))
				.onConflictDoNothing().returning({ id: candidates.noteId })
			discovered += added.length
		}
		return {
			discovered, repaired,
			inserted: pending.length,
			photos: pending.reduce((sum, e) => sum + e.row.images.length, 0),
			comments: pending.reduce((sum, e) => sum + e.row.detail.commentCount, 0)
		}
	})
}

if (import.meta.main) try {
	if (!config.DATABASE_URL) throw new Error('需显式设置 DATABASE_URL')
	const source = await readFile(join(originals, 'activities.json'), 'utf8')
	const activities = z.array(activity).min(1).parse(JSON.parse(source)).map(originalEntry)
	const notes = review ? z.array(note).min(1).parse(JSON.parse(await readFile(join(review, 'sources.json'), 'utf8'))).map(noteEntry) : []
	await validate([...activities, ...notes])
	await orm.transaction(async tx => {
		await tx.execute(sql`SELECT pg_advisory_xact_lock(830215)`)
		await replace(tx, activities)
		if (notes.length) await replace(tx, notes)
	})
	console.log({
		originals: activities.length, reviewNotes: notes.length,
		photos: [...activities, ...notes].reduce((sum, e) => sum + e.row.images.length, 0),
		comments: notes.reduce((sum, e) => sum + e.row.detail.commentCount, 0)
	})
} finally {
	await db.end()
}
