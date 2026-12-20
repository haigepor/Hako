import { setTimeout as wait } from 'node:timers/promises'
import { BusinessError } from '../../errors.ts'
import { collections, houseList } from './house.ts'
import { origin, parseCategories, parseRecipe, parseRecipes, type Category, type Recipe } from './parse.ts'

const maxBytes = 1024 * 1024
const interval = 10_000
let nextRequest = 0
let waiting = false

// Single API process: one waiting slot across all pages, not one per user.
async function fetchPage(path: string) {
	if (waiting) throw new BusinessError(503, 'recipes_rate_limited')
	waiting = true
	try {
		while (nextRequest > Date.now()) await wait(nextRequest - Date.now())
	} finally {
		waiting = false
	}
	nextRequest = Date.now() + interval
	const response = await fetch(origin + path, {
		headers: { Accept: 'text/html', 'User-Agent': 'Hako/1.0' },
		redirect: 'manual', signal: AbortSignal.timeout(7500)
	})
	if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxBytes) {
		await response.body?.cancel()
		if (response.status === 404 && path.startsWith('/recipe/')) throw new BusinessError(404, 'recipe_not_found')
		if ([401, 403, 429].includes(response.status) || (response.status >= 300 && response.status < 400)) {
			throw new BusinessError(503, 'recipes_restricted')
		}
		throw new BusinessError(502, 'recipes_unavailable')
	}
	const reader = response.body.getReader()
	const chunks: Uint8Array[] = []
	let size = 0
	for (;;) {
		const { done, value } = await reader.read()
		if (done) break
		size += value.length
		if (size > maxBytes) {
			await reader.cancel()
			throw new BusinessError(502, 'recipes_unavailable')
		}
		chunks.push(value)
	}
	return new TextDecoder('utf8', { fatal: true }).decode(Buffer.concat(chunks))
}

function cached<T>(limit: number, ttl: number) {
	const entries = new Map<string, { value: T; expires: number }>()
	const pending = new Map<string, Promise<T>>()
	function get(path: string, parse: (data: string) => T): Promise<T> {
		const hit = entries.get(path)
		if (hit && hit.expires > Date.now()) return Promise.resolve(hit.value)
		const job = pending.get(path)
		if (job) return job
		const current = fetchPage(path).then(parse).then(value => {
			entries.delete(path)
			if (entries.size >= limit) entries.delete(entries.keys().next().value!)
			entries.set(path, { value, expires: Date.now() + ttl })
			return value
		}).catch(err => {
			if (err instanceof BusinessError) throw err
			throw new BusinessError(502, 'recipes_unavailable')
		}).finally(() => pending.delete(path))
		pending.set(path, current)
		return current
	}
	function values() {
		const now = Date.now()
		return [...entries.values()].filter(item => item.expires > now).map(item => item.value)
	}
	return { get, values }
}

const index = cached<ReturnType<typeof parseCategories>>(1, 6 * 3600_000)
const lists = cached<Recipe[]>(32, 30 * 60_000)
const details = cached<ReturnType<typeof parseRecipe>>(48, 30 * 60_000)

// These are the only upstream requests. No /search/, query strings or pager links.
export const categories = () => index.get('/category/', parseCategories)
export const recipes = (category: string) => lists.get('/category/' + category + '/', parseRecipes)
export const recipe = (id: string) => details.get('/recipe/' + id + '/', html => parseRecipe(html, id))

function collected() {
	const items = new Map<string, Recipe>()
	for (const item of lists.values().flat()) items.set(item.id, item)
	for (const { id, name, cover } of details.values()) items.set(id, { id, name, cover })
	return [...items.values()]
}

// 推荐只消费已成功读取的公开菜谱。不为刷新首页额外访问来源网站。
export function recommendations() {
	const external = collected().filter(item => item.cover)
	const source = external.length ? 'catalog' : 'house'
	const pool = external.length ? external : houseList()
	const start = Math.floor((Date.now() + 8 * 3600000) / 86400000) % pool.length
	const items = [...pool.slice(start), ...pool.slice(0, start)].slice(0, 5)
	return { source, items }
}

export function search(q: string) {
	const keyword = q.toLowerCase()
	const matches = (name: string) => name.toLowerCase().includes(keyword)
	const groups = new Map<string, Category>()
	for (const { id, name } of collections) if (matches(name)) groups.set(id, { id, name })
	for (const section of index.values().flat()) {
		for (const group of section.groups) {
			for (const item of group.items) if (matches(item.name)) groups.set(item.id, item)
		}
	}
	return { items: [...houseList(keyword), ...collected().filter(item => matches(item.name))], categories: [...groups.values()] }
}
