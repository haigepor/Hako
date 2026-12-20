import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { noteId } from './source.ts'

const text = z.string().trim().min(1)
const leads = z.array(z.object({ id: noteId, title: text, topic: text }))

export async function readCandidates(dir: string) {
	const files = await readdir(dir, { withFileTypes: true }).catch(error => {
		if (error.code === 'ENOENT') return []
		throw error
	})
	const pending = new Map<string, { noteId: string; title: string; topic: string }>()
	for (const file of files) {
		if (!file.isFile() || !/^leads-\d+\.json$/.test(file.name)) continue
		const batch = leads.parse(JSON.parse(await readFile(join(dir, file.name), 'utf8')))
		for (const { id, title, topic } of batch) pending.set(id, { noteId: id, title, topic })
	}
	return [...pending.values()]
}
