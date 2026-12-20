import { request } from './request'
import { imageBatch, imagePath } from './images'
import { object, str, num, list, bool, invalid } from './validation'
import type { Dish, Choice, Ingredient, RecipeStep } from '@/stores/dinner'

export function taste(data?: { tastes: string[]; avoid: string[]; preference: string | null }) {
	return request('/users/me/taste', value => {
		const v = object(value)
		return { tastes: list(v.tastes,str), avoid: list(v.avoid,str), preference: v.preference === null ? '' : str(v.preference) }
	}, data ? { method: 'POST', data } : {})
}

const root = (id: string) => `/couples/${id}` as const
function ingredient(value: unknown): Ingredient {
	const v = object(value)
	return { name: str(v.name), amount: num(v.amount), unit: str(v.unit), ...(v.icon ? { icon: str(v.icon) } : {}) }
}
function category(value: unknown) {
	const row = object(value)
	return { id: str(row.id), name: str(row.name) }
}
export function categories(id: string) {
	return request(`${root(id)}/categories`, value => list(value,category))
}
export function saveCategory(space: string, name: string, id?: string, expectedName?: string) {
	return request(`${root(space)}/categories${id ? '/' + id : ''}`, category, {
		method:'POST', data: expectedName ? { name, expectedName } : { name }
	})
}
export function removeCategory(space: string, id: string, expectedName: string) {
	return request(`${root(space)}/categories/${id}?expectedName=${encodeURIComponent(expectedName)}`, deleted, { method:'DELETE' })
}
type Category = ReturnType<typeof category>
export function mergeCategory(space: string, source: Category, target: Category, moving: Dish[]) {
	return request(`${root(space)}/categories/${source.id}/merge`, deleted, {
		method:'POST', data:{
			expectedName:source.name, targetId:target.id, targetName:target.name,
			dishes:moving.map(dish => ({ id:dish.id, version:num(dish.version) }))
		}
	})
}
function deleted(value: unknown) {
	return object(value).deleted === true || invalid()
}
function parseStep(value: unknown): RecipeStep {
	const v = object(value)
	const raw = str(v.text)
	const parts = /^(.+?)(?:（(\d+) 分钟）)?：([\s\S]*)$/.exec(raw)
	return {
		title: parts?.[1] ?? raw, text: parts?.[3] ?? '', minutes: Number(parts?.[2] ?? 0),
		photo: imagePath(v.image), thumbnail: imagePath(v.image,true)
	}
}
function parseDish(value: unknown, full: boolean): Dish {
	const v = object(value)
	const base = {
		id: str(v.id), name: str(v.name), version: num(v.version), category: str(v.category),
		minutes: num(v.minutes), difficulty: str(v.difficulty), flavor: str(v.flavor),
		hidden: bool(v.hidden), favorite: bool(v.favorite),
		sourceRecipeId: v.sourceRecipeId == null ? undefined : str(v.sourceRecipeId)
	}
	if (!full) return { ...base, photo: imagePath(v.cover,true), ingredients: [] }
	const gallery = list(v.gallery,object)
	const photos = gallery.map(item => imagePath(item))
	const photo = gallery.length ? imagePath(gallery[0],true) : ''
	const remembered = v.myTaste ? object(v.myTaste) : null
	return { ...base, photos, photo, ingredients: list(v.ingredients,ingredient), steps: list(v.steps,parseStep),
		illustrationId: v.illustrationId == null ? undefined : str(v.illustrationId),
		preferredTags: remembered ? list(remembered.tags,str) : [], preferredNote: remembered ? str(remembered.note) : '' }
}
export async function dishes(space: string, query = '') {
	const result: Dish[] = []
	let total = 0
	do {
		const page = await request(`${root(space)}/dishes?view=all&limit=50&offset=${result.length}${query ? '&q=' + encodeURIComponent(query) : ''}`, value => {
			const v = object(value)
			return { total: num(v.total), items: list(v.items,row => parseDish(row,false)) }
		})
		total = page.total
		result.push(...page.items)
		if (!page.items.length) break
	} while (result.length < total)
	return result
}
export function detail(space: string, id: string) {
	return request(`${root(space)}/dishes/${id}`, v => parseDish(v,true))
}
export function favorite(space: string, id: string, favorite: boolean) {
	return request(`${root(space)}/dishes/${id}/favorite`, v => bool(object(v).favorite), {method:'PUT',data:{favorite}})
}
export function deleteDish(space: string, dish: Dish) {
	return request(`${root(space)}/dishes/${dish.id}?version=${num(dish.version)}`,deleted,{method:'DELETE'})
}
export function patchDish(space: string, dish: Dish, fields: { hidden: boolean } | { categoryId: string }) {
	return request(`${root(space)}/dishes/${dish.id}`,v => parseDish(v,true),{
		method: 'POST', data: { ...fields, version: num(dish.version) }
	})
}
export function formatStep(step: RecipeStep): string {
	const title = step.title.trim() + (step.minutes ? '（' + step.minutes + ' 分钟）' : '')
	return step.text.trim() || step.minutes ? title + '：' + step.text.trim() : title
}
export async function saveDish(space: string, dish: Dish, categoryId: string, upload: ReturnType<typeof imageBatch>) {
	const steps = []
	for (const step of dish.steps ?? []) {
		const text = formatStep(step)
		if (text.length > 100) throw new Error('每步含标题和计时不能超过 100 字')
		const imageId = step.photo ? await upload(step.photo,'step',space) : null
		steps.push({text,imageId})
	}
	const coverImageIds = []
	for (const path of dish.photos ?? []) coverImageIds.push(await upload(path,'cover',space))
	const data = {
		categoryId, name: dish.name.trim(), minutes: dish.minutes || 30, difficulty: dish.difficulty,
		flavor: dish.flavor, hidden: dish.hidden, ingredients: dish.ingredients, steps, coverImageIds,
		...(dish.id ? { version: num(dish.version) } : dish.sourceRecipeId ? { sourceRecipeId: dish.sourceRecipeId } : {})
	}
	return request(`${root(space)}/dishes${dish.id ? '/' + dish.id : ''}`,v => parseDish(v,true),{ method:'POST',data })
}

function parseTaste(value: unknown) {
	const v = object(value)
	return { tags: list(v.tags, str), note: str(v.note) }
}

function selection(value: unknown): Choice {
	const v = object(value)
	const person = v.person
	if (person !== 'me' && person !== 'partner' && person !== 'both') invalid()
	return {
		id: str(v.dishId), person, portions: num(v.portions), ...parseTaste(v),
		partnerTaste: v.partnerTaste ? parseTaste(v.partnerTaste) : undefined
	}
}

function menu(value: unknown) {
	const v = object(value)
	const status = (['draft','pending','accepted','completed','withdrawn','declined'] as const).find(key => key === v.status)
	if (!status) invalid()
	const choices = list(v.items, raw => {
		const item = object(raw)
		const cover = item.coverImageId ? str(item.coverImageId) : ''
		return { ...selection(raw), name: str(item.name),
			photo: cover ? '/api/images/' + cover + '/content/thumbnail' : '' }
	})
	return {
		id: str(v.id), version: num(v.version), mealDate: str(v.mealDate), slot: str(v.slot), status, shared: bool(v.shared),
		choices, missingRecipes: list(v.missingRecipes, str),
		message: v.message === undefined ? '' : str(v.message),
		privateNote: v.privateNote === undefined ? '' : str(v.privateNote),
		groceries: list(v.groceries, raw => {
			const row = object(raw)
			return {
				...ingredient(row), key: str(row.id), bought: bool(row.bought), removed: false,
				recipe: list(row.sources, object).length > 0, needsReview: bool(row.needsReview),
				prepared: row.prepared === undefined ? undefined : num(row.prepared)
			}
		})
	}
}

export type Menu = ReturnType<typeof menu>

export function readMenu(space: string, id: string) {
	return request(`${root(space)}/menus/${id}`, menu)
}

export function today() {
	return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
}

export function tonight(space: string, mealDate = today()) {
	return request(`${root(space)}/menus`, menu, { method: 'POST', data: { mealDate, slot: 'dinner', shared: true } })
}

export function saveMessage(space: string, id: string, version: number, message: string) {
	return request(`${root(space)}/menus/${id}/message`, menu, { method: 'POST', data: { version, message } })
}

export function select(space: string, id: string, dishId: string, taste?: Pick<Choice, 'tags' | 'note'>, remember?: boolean) {
	return request(`${root(space)}/menus/${id}/items/${dishId}`, menu, {
		method: 'PUT', data: { ...taste, ...(remember !== undefined ? { remember } : {}) }
	})
}

export function adjust(space: string, id: string, version: number, dishId: string, fields: Partial<Pick<Choice, 'portions' | 'note' | 'tags'>> & { remember?: boolean }) {
	return request(`${root(space)}/menus/${id}/items/${dishId}`, menu, {
		method: 'POST', data: { version, ...fields }
	})
}
export function remove(space: string, id: string, version: number, dishId: string) {
	return request(`${root(space)}/menus/${id}/items/${dishId}?version=${version}`,menu,{method:'DELETE'})
}
export function shop(space: string, id: string, version: number, fields: Record<string,unknown>) {
	return request(`${root(space)}/menus/${id}/groceries`,menu,{method:'POST',data:{version,...fields}})
}

export function repeatDinner(space: string, draft: Menu, orderId: string) {
	return request(`${root(space)}/menus/${draft.id}/repeat`, menu, {
		method: 'POST', data: { version: draft.version, orderId }
	})
}

function pastDinner(value: unknown) {
	const row = object(value)
	return {
		id: str(row.id), date: str(row.mealDate), slot: str(row.slot), status: str(row.status),
		dishes: list(row.dishes, entry => {
			const item = object(entry)
			const photo = item.coverImageId ? '/api/images/' + str(item.coverImageId) + '/content/thumbnail' : ''
			return { id: str(item.dishId), name: str(item.name), portions: num(item.portions), photo }
		})
	}
}

export async function completedDinners(space: string, offset: number) {
	return request(`${root(space)}/menus/history?offset=${offset}&limit=20`, value => {
		const page = object(value)
		const dinners = list(page.items, pastDinner)
		const next = offset + dinners.length
		const total = num(page.total)
		return { dinners, offset: next, total, more: next < total }
	})
}
