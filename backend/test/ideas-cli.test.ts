import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import sharp from 'sharp'
import { openArchive } from '../src/modules/ideas/archive.ts'
import { CliPaused, collectNotes, parseCliOutput, planBackfill, readThreads } from '../src/modules/ideas/xhs-cli.ts'

const id = 'a'.repeat(24)
const root = { id: 'b'.repeat(24), note_id: id, content: '在哪里？' }
const first = { id: 'c'.repeat(24), note_id: id, content: '公园' }

test('CLI 评论与回复分别翻页，内联和分页中的同一条回复只保留一次', async () => {
	const calls: string[][] = []
	const result = await readThreads(async (cmd, ...args) => {
		calls.push([cmd, ...args])
		switch (calls.length) {
			case 1: return { comments: [{ ...root, sub_comments: [first], sub_comment_count: '2' }], has_more: true, cursor: 'next' }
			case 2: return { comments: [{ ...root, id: 'd'.repeat(24), content: '周六见' }], has_more: false }
			case 3: return { comments: [first], has_more: true, cursor: 'reply' }
			case 4: return { comments: [{ ...first, id: 'e'.repeat(24), content: '谢谢', target_comment: { id: first.id } }], has_more: false }
			default: throw new Error('多余请求')
		}
	}, id)
	assert.deepEqual(calls, [
		['comments', id], ['comments', id, '--cursor=next'],
		['sub-comments', id, root.id], ['sub-comments', id, root.id, '--cursor=reply']
	])
	assert.deepEqual(result, {
		comments: [{ text: '在哪里？', replies: ['公园', '谢谢'] }, { text: '周六见', replies: [] }],
		incomplete: false, orphaned: 0
	})
})

test('CLI 拒绝混入其他笔记的评论和重复的下一页游标', async () => {
	await assert.rejects(readThreads(async () => ({
		comments: [{ ...root, note_id: 'f'.repeat(24) }], has_more: false
	}), id), /不一致/)
	await assert.rejects(readThreads(async () => ({
		comments: [root], has_more: true, cursor: 'loop'
	}), id), /未推进/)
})

test('回复分页需要平台验证时停止，不把半篇笔记当成成功', async () => {
	let attempts = 0
	await assert.rejects(readThreads(async cmd => {
		attempts++
		if (cmd === 'sub-comments') throw new CliPaused('verification_required')
		return { comments: [{ ...root, sub_comment_has_more: true }], has_more: false }
	}, id), CliPaused)
	assert.equal(attempts, 2)
})

test('CLI 暂停错误保留验证类型，不把验证 UUID 写入日志', () => {
	assert.throws(() => parseCliOutput('sub-comments', JSON.stringify({
		ok: false,
		schema_version: '1',
		error: { code: 'verification_required', message: 'Captcha required: type=124, uuid=secret-uuid' }
	}), '', true), (error: unknown) => error instanceof CliPaused &&
		error.message === 'xhs sub-comments 已暂停：verification_required（验证类型 124）')
})

test('CLI 无 JSON 响应时仍从 stderr 识别验证暂停', () => {
	assert.throws(() => parseCliOutput('comments', '', 'Captcha triggered (count=1), cooling down 5s', true), (error: unknown) =>
		error instanceof CliPaused && error.message === 'xhs comments 已暂停：verification_required')
})

test('候选补采：优先缺失的回复，不丢旧评论，同名异 ID 不入库，重启跳过延期项', async t => {
	const dir = await mkdtemp(join(tmpdir(), 'hako-backfill-'))
	t.after(() => rm(dir, { recursive: true }))
	const archive = await openArchive(dir)
	const other = 'd'.repeat(24)
	const next = 'e'.repeat(24)
	await mkdir(join(dir, 'inbox'))
	await writeFile(join(dir, 'inbox', 'leads-1.json'), JSON.stringify([other, id, id, next].map(id =>
		({ id, title: '看日落', topic: '周末' }))))
	const image = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'white' } }).webp().toBuffer()
	await archive.add({ id, body: '正文', title: '看日落', search: '周末', images: [image],
		comments: [{ text: root.content, replies: [] }], reportedComments: 2 })
	const plan = await planBackfill(dir, archive, 2)
	assert.deepEqual(plan.batch.map(c => c.noteId), [id, other])
	assert.equal(await archive.supplement(id, [{ text: '其他评论', replies: ['新回复'] }], 2, false), null)
	const stats = await collectNotes(async (cmd, target) => {
		if (cmd === 'search') return { items: [{ id, model_type: 'note' }] }
		assert.equal(target, id)
		if (cmd === 'read') return { items: [{ id, note_card: {
			note_id: id, type: 'normal', title: '改过的标题', desc: '', image_list: [{}], interact_info: { comment_count: '2' }
		} }] }
		if (cmd === 'comments') return { comments: [{ ...root, sub_comments: [first] }], has_more: false }
		throw new Error('多余请求')
	}, archive, [], 1, plan)
	assert.equal(stats.repaired, 1)
	assert.equal(stats.unmatched, 1)
	assert.equal(stats.added, 0)
	const reopened = await openArchive(dir)
	const resume = await planBackfill(dir, reopened, 6)
	assert.equal(resume.deferred, 1)
	assert.deepEqual(resume.batch.map(c => c.noteId), [next])
	await assert.rejects(collectNotes(async cmd => {
		if (cmd === 'search') return { items: [{ id: next, model_type: 'note' }] }
		throw new CliPaused('verification_required')
	}, reopened, ['约会'], 1, resume), CliPaused)
	assert.deepEqual((await planBackfill(dir, reopened, 6)).batch, resume.batch)
})
