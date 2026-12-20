import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { z } from 'zod'
import { logger } from '../../logger.ts'
import { type Cached, maxAge } from './cache.ts'

const root = new URL('../../../.cache/', import.meta.url)
const target = new URL('douguo-lists-v1.json', root)
const maxBytes = 1024 * 1024
const groups = 24
const route = z.union([
	z.object({ site: z.enum(['featured', 'mobile', 'desktop']) }),
	z.object({ site: z.literal('ingredients'), food: z.string().min(1).max(60).regex(/^[^\\/]+$/) })
])
export const photoUrl = z.string().max(512).regex(/^https:\/\/cp1\.douguo\.com\/upload\/caiku\/[a-z0-9_./-]+\.(?:jpe?g|png|webp)$/i)
const item = z.object({
	id: z.string().regex(/^dg-\d{1,16}$/), name: z.string().min(1).max(300), key: z.string().max(300),
	cover: photoUrl,
	byline: z.string().max(40)
})
export const recipePage = z.object({ route, items: z.array(item).min(1).max(24), more: z.boolean() })
const saved = z.object({ time: z.int().positive(), data: recipePage })
const group = z.object({ match: z.int(), pages: z.array(saved).min(1).max(3) })
export type RecipePage = z.infer<typeof recipePage>
export type ListRoute = RecipePage['route']

export function pageKey(term: string, n: number, source?: ListRoute) {
	return n === 1 ? '1:' + term : n + ':' + (source?.site ?? 'auto') + ':' + term
}

// 只记录精选、公开食材、与上游菜名完全相符的列表。用首屏的行号还原菜名，不写搜索词或请求 URL。
export function publicPages(entries: ReadonlyMap<string, Cached<RecipePage>>, now: number) {
	const recent = []
	for (const [key, first] of entries) {
		if (!key.startsWith('1:') || now - first.time >= maxAge) continue
		const term = key.slice(2)
		const { route, items } = first.data
		const match = items.findIndex(row => row.name === term)
		if (route.site === 'ingredients' ? route.food !== term : term && match < 0) continue
		const pages = [first]
		for (let n = 2; n <= 3 && pages.at(-1)!.data.more; n++) {
			const next = entries.get(pageKey(term, n, route))
			if (!next || now - next.time >= maxAge) break
			pages.push(next)
		}
		const result = group.safeParse({ match, pages })
		if (result.success) recent.push(result.data)
	}
	return recent.slice(-groups)
}

export async function restoreLists(restore: (key: string, value: Cached<RecipePage>) => void) {
	try {
		if ((await stat(target)).size > maxBytes) return
		const rows = z.array(group).max(groups).parse(JSON.parse(await readFile(target, 'utf8')))
		for (const { match, pages } of rows) {
			const { route, items } = pages[0].data
			const term = route.site === 'featured' ? '' : route.site === 'ingredients' ? route.food : items[match]?.name
			if (term === undefined || Date.now() - pages[0].time >= maxAge) continue
			for (const [i, entry] of pages.entries()) {
				if (entry.data.route.site !== route.site) break
				restore(pageKey(term, i + 1, route), entry)
			}
		}
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return
		logger.warn('Douguo list cache unreadable; using upstream')
	}
}

let writing = Promise.resolve()
export function saveLists(entries: ReadonlyMap<string, Cached<RecipePage>>) {
	writing = writing.then(async () => {
		const rows = publicPages(entries, Date.now())
		let json = JSON.stringify(rows)
		while (Buffer.byteLength(json) > maxBytes) {
			rows.shift()
			json = JSON.stringify(rows)
		}
		await mkdir(root, { recursive: true, mode: 0o700 })
		const temp = new URL(randomUUID() + '.tmp', root)
		try {
			await writeFile(temp, json, { flag: 'wx', mode: 0o600 })
			await rename(temp, target)
		} catch (error) {
			await unlink(temp).catch(() => {})
			throw error
		}
	}).catch(() => { logger.warn('Douguo list cache write failed; keeping in memory') })
}
