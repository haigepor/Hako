import { readFile, readdir } from 'node:fs/promises'
import { z } from 'zod'
import { directory, imageDir, imageName } from './assets.ts'
import { house } from './house.ts'
import { type CatalogEntry, canonical, categories, displayName, indexEntry } from './model.ts'

const nonempty = z.string().trim().min(1)
const recipe = z.object({
	id: nonempty, title: nonempty, status: z.literal('published'), summary: nonempty,
	duration_min: z.int().positive(), difficulty: z.int().min(1).max(5),
	servings: z.object({ base: z.number().positive() }), tags: z.array(nonempty), tips: z.array(z.string()),
	markdown_path: nonempty, category: nonempty, cover_image: nonempty, overview_image: nonempty,
	ingredients: z.array(z.object({
		name: nonempty, amount: nonempty, optional: z.boolean(), per_serving: z.boolean()
	})).min(1),
	steps: z.array(z.object({
		title: nonempty, instruction: nonempty, image: nonempty,
		duration_sec: z.int().nonnegative(), tips: z.array(z.string().nullable()).nullish()
	})).min(1)
})
const primary = ['可乐鸡翅','西红柿炒鸡蛋','鱼香肉丝','蒜蓉西兰花','简易红烧肉','麻婆豆腐','玉米排骨汤','宫保鸡丁','水煮鱼','蛋炒饭','红烧茄子','糖醋排骨']

function vibe(row: z.infer<typeof recipe>): CatalogEntry {
	const asset = (path: string) => '/api/recipe-images/' + imageName(path)
	const name = displayName(row.title)
	// 早期记录大量标为“其他”，以原始菜谱目录补齐。黄油煎虾原路径误指黄油鸡。
	const category = Object.entries(categories).find(([, label]) => label === row.category)?.[0]
		?? (name === '黄油煎虾' ? 'aquatic' : section(row.markdown_path))
	return {
		id: 'vc-' + row.id.normalize('NFKC').replace(/[()]/g, ''), name, author: 'Vibe Cook',
		minutes: row.duration_min, difficulty: row.difficulty, servings: row.servings.base, category,
		cover: asset(row.cover_image), overview: asset(row.overview_image),
		summary: row.summary, tags: row.tags, tip: row.tips.join('\n'),
		materials: row.ingredients.map(i => ({
			name: i.name, unit: i.amount, scalable: i.per_serving, optional: i.optional
		})),
		steps: row.steps.map(s => ({
			title: s.title, desc: s.instruction, img: asset(s.image), seconds: s.duration_sec, note: s.tips?.filter(Boolean).join('\n')
		}))
	}
}

async function prepareCatalog() {
	// 未下载可选数据包时仍可搜索自带菜谱。已下载但损坏的数据应显式报错。
	const data = await readFile(new URL('recipes.json', directory), 'utf8').catch((err: NodeJS.ErrnoException) => {
		if (err.code === 'ENOENT') return null
		throw err
	})
	const rows = data === null ? [] : z.array(recipe).min(1).parse(JSON.parse(data))
	const book = new Map<string, CatalogEntry>()
	const images = new Set(rows.length ? await readdir(imageDir) : [])
	function add(item: CatalogEntry) {
		const key = canonical(item.name)
		if (!key || !Object.hasOwn(categories, item.category) || !/^[a-z0-9_-]{1,80}$/.test(item.id)) throw Error('无效菜谱：' + item.name)
		for (const src of [item.cover, item.overview, ...item.steps.map(s => s.img)]) {
			if (src && !images.has(src.split('/').pop()!)) throw Error('请先完成 sync:recipes：' + src)
		}
		if (!book.has(key)) book.set(key, item)
	}
	for (const row of rows.sort((a,b) => Number(a.category === '其他') - Number(b.category === '其他'))) add(vibe(row))
	for (const item of house) {
		add({
			...item, category: ({ 'hako-rice': 'staple', 'hako-soup': 'soup', 'hako-wings': 'meat' } as Record<string, string>)[item.id] ?? 'vegetable', difficulty: 1, servings: 2,
			overview: '', summary: '', tags: [], steps: item.steps.map(s => ({ ...s, seconds: s.minutes * 60 }))
		})
	}
	return [...book.values()].map((entry, i) => {
		const position = primary.indexOf(entry.name)
		return indexEntry(entry, position >= 0 ? position : (entry.cover ? 100 : 1000) + (i * 137) % book.size)
	})
}

function section(path: string) {
	const key = path.split('/')[1]
	const names: Record<string, string> = { meat_dish: 'meat', vegetable_dish: 'vegetable', 'semi-finished': 'prepared' }
	return names[key] ?? key
}

// 只读开放数据包；按需在进程内建立别名和食材索引，无需数据库或后台同步任务。
let snapshot: ReturnType<typeof prepareCatalog> | undefined
export function fallbackRecipes() {
	return snapshot ??= prepareCatalog().catch(error => {
		snapshot = undefined
		throw error
	})
}

export async function localSearch(q: string, topic?: string) {
	const keyword = canonical(q)
	const words = q.trim().split(/[\s、，,]+/).map(canonical).filter(Boolean)
	const matches = []
	for (const row of await fallbackRecipes()) {
		if (topic && !row.topics.includes(topic)) continue
		const name = row.canonicalName
		const score = !q ? 0 : !keyword ? -1 : name === keyword ? 4 : name.startsWith(keyword) ? 3 :
			name.includes(keyword) ? 2 : words.every(w => name.includes(w) || row.searchText.includes(w)) ? 1 : -1
		if (score >= 0) matches.push({ row, score })
	}
	return matches.sort((a,b) => b.score - a.score || a.row.rank - b.row.rank).map(({ row }) => {
		const { id, name, cover, minutes, difficulty, steps, author } = row.content
		return { id, name, cover, minutes, difficulty, stepCount: steps.length, author, key: row.canonicalName }
	})
}
