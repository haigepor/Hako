import { kitchenArt } from '@/utils/artwork'
import { apiOrigin, request } from '@/api/request'
import { invalid, list, num, object, str } from '@/api/validation'

export const recipeId = /^(?:(?:dg-)?\d{1,16}|hako-[a-z]{1,20}|vc-[a-z0-9_-]{1,76})$/

export function sourceLink(id: string) {
	if (/^dg-\d+$/.test(id)) return 'https://www.douguo.com/cookbook/' + id.slice(3) + '.html'
	return /^\d+$/.test(id) ? 'https://www.xiachufang.com/recipe/' + id + '/' : ''
}

function imageUrl(value: unknown, id: string) {
	const path = str(value)
	if (!path) return ''
	if (id.startsWith('vc-')) {
		if (!/^\/api\/recipe-images\/(?:ai-generated|overview|steps)_[a-z0-9_-]+\.webp$/.test(path)) return invalid()
		return apiOrigin + path
	}
	if (id.startsWith('dg-') && !/^https:\/\/cp1\.douguo\.com\/upload\/caiku\/[a-z0-9_./-]+\.(?:jpe?g|png|webp)$/i.test(path)) return invalid()
	return path
}

function named(raw: unknown) {
	const row = object(raw)
	const id = str(row.id)
	if (!recipeId.test(id) && !/^[a-z]{1,20}$/.test(id)) return invalid()
	return { id, name: str(row.name) }
}

export function categories() {
	return request('/recipes/categories', raw => list(raw, entry => {
		const row = object(entry)
		return { name: str(row.name), groups: list(row.groups, item => {
			const group = object(item)
			return { name: str(group.name), items: list(group.items, named) }
		}) }
	}))
}

export type Filter = { q: string } | { category: string }
const covers: Record<string,string> = {
	'hako-wings':'cover', 'hako-rice':'rice', 'hako-greens':'greens', 'hako-soup':'soup', 'hako-tomato':'tomato'
}
export function houseCover(id: string) {
	if (!id.startsWith('hako-') || !covers[id]) return ''
	return kitchenArt + covers[id] + '.jpg'
}
// Humation 插画按署名固定选择，同一作者在推荐、搜索和详情中使用同一张。
function authorPortrait(author: string) {
	let index = 0
	for (let i = 0; i < author.length; i++) index = (index * 31 + author.charCodeAt(i)) % 18
	return kitchenArt + 'authors/' + index + '.png'
}

function summary(raw: unknown) {
	const row = object(raw)
	const { id, name } = named(raw)
	if (!recipeId.test(id)) return invalid()
	const cover = houseCover(id) || imageUrl(row.cover,id)
	// 列表只保留分隔符前的完整菜名，详情和导入仍用原标题。
	const lead = name.split(/[丨｜|‼！]/, 1)[0].trim()
	const headline = id.startsWith('dg-') && lead.length >= 4 ? lead : name
	const byline = str(row.byline ?? row.author ?? '').trim() || (id.startsWith('hako-') ? 'Hako' : id.startsWith('dg-') ? '豆果美食' : '')
	return {
		id, name, headline, cover, byline, portrait: byline ? authorPortrait(byline) : '', key: str(row.key ?? name), own: id.startsWith('hako-'), live: id.startsWith('dg-'),
		backup: id.startsWith('vc-'), minutes: num(row.minutes ?? 0), difficulty: num(row.difficulty ?? 0),
		stepCount: num(row.stepCount ?? 0)
	}
}

export type RecipeSummary = ReturnType<typeof summary>

export type RecipeMode = 'live' | 'backup'
export function recipes(filter: Filter, page: number, mode?: RecipeMode) {
	const query = 'q' in filter ? 'q=' + encodeURIComponent(filter.q) : 'category=' + filter.category
	return request(`/recipes?${query}&page=${page}${mode ? '&mode=' + mode : ''}`, raw => {
		const row = object(raw)
		const items = list(row.items, summary)
		const cursor = row.next == null ? undefined : object(row.next)
		const next = cursor ? num(cursor.page) : null
		const nextMode: RecipeMode | undefined = cursor?.mode === 'live' || cursor?.mode === 'backup' ? cursor.mode : undefined
		const source = str(row.source ?? '')
		if (next !== null && next !== (!mode && source === 'backup' ? 2 : page + 1)) return invalid()
		const rec = row.recommended == null ? undefined : object(row.recommended)
		if (rec && rec.source !== 'house' && rec.source !== 'catalog') return invalid()
		const recommended = rec && { source: str(rec.source), items: list(rec.items, summary) }
		return { items, next, nextMode, source, categories: list(row.categories, named), recommended }
	})
}

// 保存菜品会清空请求缓存；保留本次浏览已验证的公开封面，回厨房不用重新请求整篇菜谱。
const viewedCovers = new Map<string, string>()
export function recipeCover(id: string) {
	return houseCover(id) || viewedCovers.get(id)
}

export async function recipe(id: string) {
	const result = await request(`/recipes/${id}`, raw => {
		const row = object(raw)
		const sourceUrl = str(row.sourceUrl)
		const item = summary(raw)
		const original = sourceLink(id)
		const mobile = item.live && sourceUrl === original.replace('www.douguo.com', 'm.douguo.com')
		if (item.id !== id || (!mobile && sourceUrl !== original)) return invalid()
		return {
			...item, sourceUrl, cached: row.source === 'cached', summary: str(row.summary ?? ''),
			servings: num(row.servings ?? 0), overview: imageUrl(row.overview ?? '', id),
			grade: str(row.grade), author: str(row.author), tip: str(row.tip),
			materials: list(row.materials, item => {
				const material = object(item)
				return { name: str(material.name), unit: str(material.unit), optional: material.optional === true }
			}),
			steps: list(row.steps, item => {
				const step = object(item)
				return {
					title: str(step.title ?? ''), minutes: num(step.minutes ?? 0), seconds: num(step.seconds ?? 0),
					desc: str(step.desc), img: imageUrl(step.img,id), note: str(step.note ?? '')
				}
			})
		}
	})
	viewedCovers.set(id, result.cover)
	return result
}

export type Recipe = Awaited<ReturnType<typeof recipe>>
