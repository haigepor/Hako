import { and, eq, isNull, ne, notInArray, sql } from 'drizzle-orm'
import { BusinessError } from '../../errors.ts'
import { dishes, dishImages, dishTastes, familyMembers, mealCovers, meals, records, type Meal, type MenuItem, type MenuTaste } from '../../schema.ts'
import { today } from '../dates/calendar.ts'
import { dateReminders } from '../notifications/schema.ts'
import type { Kitchen } from '../kitchen/catalog.ts'
import { calculate, changeShopping, type ShoppingChange } from './shopping.ts'

export type Slot = Pick<Meal, 'mealDate' | 'slot'>
export type Schedule = Partial<Slot & Pick<Meal, 'serveTime' | 'diners'>>
export type Selection = Partial<Pick<MenuItem, 'portions' | 'tags' | 'note'>> & { person?: 'me' | 'partner' | 'both'; remember?: boolean }
export type TasteChange = Pick<Selection,'tags'|'note'|'remember'>
const times = { breakfast: '08:00', lunch: '12:00', dinner: '18:30', supper: '21:00' }

export async function partner(k: Kitchen) {
	const [member] = await k.tx.select({ id: familyMembers.userId }).from(familyMembers)
		.where(and(eq(familyMembers.familyId, k.spaceId), ne(familyMembers.userId, k.userId), isNull(familyMembers.endedAt)))
	if (!member) throw new BusinessError(404, 'couple_not_found')
	return member.id
}

function draftAt(k: Kitchen, slot: Slot) {
	return and(eq(meals.spaceId, k.spaceId), eq(meals.mealDate, slot.mealDate),
		eq(meals.slot, slot.slot), eq(meals.status, 'draft'))
}

export async function openMenu(k: Kitchen, input: Slot & { shared?: true }) {
	if (input.shared && input.slot !== 'dinner') throw new BusinessError(400, 'shared_dinner_only')
	const [existing] = await k.tx.select().from(meals).where(draftAt(k, input))
	if (input.shared && existing && !existing.shared) {
		await k.tx.delete(dateReminders).where(and(eq(dateReminders.spaceId,k.spaceId),
			eq(dateReminders.kind,'menu'),eq(dateReminders.dateId,existing.id),eq(dateReminders.status,'waiting')))
		await syncSharedCovers(k,existing)
		return save(k, { ...existing, shared:true })
	}
	if (existing) return existing
	if (input.shared && input.mealDate < today()) throw new BusinessError(409, 'menu_closed')
	const [created] = await k.tx.insert(meals).values({
		...input, spaceId: k.spaceId, serveTime: times[input.slot]
	}).returning()
	k.mealsChanged = true
	return created
}

export async function load(k: Kitchen, id: string) {
	const [meal] = await k.tx.select().from(meals).where(and(eq(meals.id, id), eq(meals.spaceId, k.spaceId)))
	if (!meal) throw new BusinessError(404, 'meal_not_found')
	return meal
}

export function expectVersion(meal: Meal, version: number) {
	if (meal.version !== version) throw new BusinessError(409, 'meal_version_conflict')
}

function draft(meal: Meal) {
	if (meal.status !== 'draft') throw new BusinessError(409, 'menu_submitted')
	if (meal.shared && meal.mealDate < today()) throw new BusinessError(409, 'menu_closed')
}

export function setMessage(k: Kitchen, meal: Meal, message: string) {
	draft(meal)
	if (!meal.shared) throw new BusinessError(409,'menu_not_shared')
	return save(k, { ...meal, message:message.trim() })
}

export async function save(k: Kitchen, meal: Meal) {
	const { id, spaceId, createdAt, version, ...fields } = meal
	const [row] = await k.tx.update(meals).set({ ...fields, version: version + 1, updatedAt: new Date() })
		.where(and(eq(meals.spaceId, k.spaceId), eq(meals.id, id))).returning()
	k.mealsChanged = true
	return row
}

export async function schedule(k: Kitchen, meal: Meal, fields: Schedule) {
	draft(meal)
	if (meal.shared) throw new BusinessError(409, 'shared_date_fixed')
	if (fields.mealDate || fields.slot) {
		const [collision] = await k.tx.select({ id: meals.id }).from(meals)
			.where(and(draftAt(k, { ...meal, ...fields }), ne(meals.id, meal.id)))
		if (collision) throw new BusinessError(409, 'meal_slot_occupied')
	}
	return save(k, { ...meal, ...fields })
}

async function recipe(k: Kitchen, dishId: string) {
	const [dish] = await k.tx.select({
		dishId: dishes.id, name: dishes.name, minutes: dishes.minutes, ingredients: dishes.ingredients,
		steps: dishes.steps, coverImageId: dishImages.imageId
	}).from(dishes)
		.leftJoin(dishImages, and(eq(dishImages.dishId, dishes.id), eq(dishImages.kind, 'cover'), eq(dishImages.position, 0)))
		.where(and(eq(dishes.id, dishId), eq(dishes.spaceId, k.spaceId), eq(dishes.hidden, false)))
	if (!dish) throw new BusinessError(404, 'dish_not_found')
	return dish
}

// One cover link per meal and image, including covers still used by record snapshots.
export async function syncSharedCovers(k: Pick<Kitchen,'tx'|'spaceId'>, meal: Pick<Meal,'id'|'items'>) {
	const covers = [...new Set(meal.items.flatMap(item => item.coverImageId ? [item.coverImageId] : []))]
	if (covers.length) await k.tx.insert(mealCovers).values(covers.map(imageId => ({
		spaceId:k.spaceId,mealId:meal.id,imageId
	}))).onConflictDoNothing()
	await k.tx.delete(mealCovers).where(and(
		eq(mealCovers.spaceId,k.spaceId),eq(mealCovers.mealId,meal.id),
		covers.length ? notInArray(mealCovers.imageId,covers) : undefined,
		sql`NOT EXISTS (SELECT 1 FROM ${records}
			WHERE ${records.spaceId} = ${k.spaceId} AND ${records.orderId} = ${meal.id}
			AND ${records.menuSnapshot} @> jsonb_build_array(jsonb_build_object('coverImageId', ${mealCovers.imageId}::text)))`
	))
}

async function saveItems(k: Kitchen, meal: Meal) {
	meal.groceries = calculate(meal.items, meal.groceries)
	if (meal.shared) await syncSharedCovers(k, meal)
	return save(k, meal)
}

export function tasteFor(item: MenuItem, userId: string): MenuTaste {
	if (!item.selectedBy.includes(userId)) return { tags:[], note:'' }
	// A migrated draft has one original taste, shared by its original selectors.
	return item.tastes?.[userId] ?? { tags:item.tags, note:item.note }
}

async function remembered(k: Kitchen, dishId: string): Promise<MenuTaste> {
	const [taste] = await k.tx.select({ tags:dishTastes.tags,note:dishTastes.note }).from(dishTastes)
		.where(and(eq(dishTastes.dishId,dishId),eq(dishTastes.userId,k.userId)))
	return taste ?? { tags:[],note:'' }
}

async function updateTaste(k: Kitchen, meal: Meal, item: MenuItem, fields: TasteChange, base: MenuTaste) {
	const tags = fields.tags?.map(t => t.trim()) ?? base.tags
	if (new Set(tags).size !== tags.length || (tags.includes('原味') && tags.length > 1)) {
		throw new BusinessError(400, 'invalid_taste_combination')
	}
	const taste = { tags, note:fields.note?.trim() ?? base.note }
	if (meal.shared) item.tastes = { ...item.tastes,[k.userId]:taste }
	else Object.assign(item,taste)
	const { dishId } = item
	if (fields.remember) {
		await k.tx.insert(dishTastes).values({ dishId,userId:k.userId,...taste }).onConflictDoUpdate({
			target:[dishTastes.dishId,dishTastes.userId],set:taste
		})
	} else if (fields.remember === false) {
		await k.tx.delete(dishTastes).where(and(eq(dishTastes.dishId,dishId),eq(dishTastes.userId,k.userId)))
	}
}

// An add means “I want this too”, not one more portion. No client copy of
// the array is accepted, so simultaneous selections commute.
export async function selectDish(k: Kitchen, meal: Meal, dishId: string, fields: TasteChange) {
	draft(meal)
	let item = meal.items.find(i => i.dishId === dishId)
	if (item) {
		if (item.selectedBy.includes(k.userId)) return meal
		item.selectedBy.push(k.userId)
	} else {
		if (meal.items.length >= 30) throw new BusinessError(409, 'menu_full')
		item = { ...await recipe(k, dishId), selectedBy: [k.userId], portions: 1, tags: [], note: '' }
		meal.items.push(item)
	}
	if (meal.shared) await updateTaste(k, meal, item, fields, await remembered(k,dishId))
	else if (Object.keys(fields).length) await updateTaste(k,meal,item,fields,item)
	return saveItems(k, meal)
}

export async function editDish(k: Kitchen, meal: Meal, dishId: string, fields: Selection | null) {
	draft(meal)
	const item = meal.items.find(i => i.dishId === dishId)
	if (!item) throw new BusinessError(404, 'selection_not_found')
	if (!fields) {
		if (meal.shared) {
			if (!item.selectedBy.includes(k.userId)) return meal
			item.selectedBy = item.selectedBy.filter(id => id !== k.userId)
			if (item.tastes) delete item.tastes[k.userId]
			if (item.selectedBy.length) return save(k,meal)
		}
		meal.items = meal.items.filter(i => i !== item)
		return saveItems(k, meal)
	}
	if (fields.person) {
		if (meal.shared) throw new BusinessError(400,'shared_selection_only')
		const other = await partner(k)
		item.selectedBy = fields.person === 'both' ? [k.userId, other] : [fields.person === 'me' ? k.userId : other]
	}
	if (fields.tags !== undefined || fields.note !== undefined || fields.remember !== undefined) {
		if (meal.shared && !item.selectedBy.includes(k.userId)) throw new BusinessError(403,'selection_required')
		await updateTaste(k,meal,item,fields,meal.shared ? tasteFor(item,k.userId) : item)
	}
	if (fields.portions === undefined) return save(k,meal)
	item.portions = fields.portions
	return saveItems(k, meal)
}

// Import a completed meal into an empty draft only. Use current recipes and
// the original portions, never copy prep progress, chef assignments or messages.
export async function repeatOrder(k: Kitchen, meal: Meal, orderId: string) {
	draft(meal)
	if (meal.items.length) throw new BusinessError(409, 'menu_not_empty')
	const source = await load(k, orderId)
	const past = source.shared && source.mealDate < today() && source.items.length > 0
	if (source.status !== 'completed' && !(meal.shared && past)) throw new BusinessError(409, 'order_not_completed')
	for (const item of source.items) {
		const { dishId,portions,tags,note } = item
		const next = { ...await recipe(k,dishId),portions,selectedBy:[k.userId] }
		if (meal.shared) {
			const taste = item.selectedBy.includes(k.userId) ? tasteFor(item,k.userId) : await remembered(k,dishId)
			meal.items.push({ ...next,tags:[],note:'',tastes:{ [k.userId]:taste } })
		} else meal.items.push({ ...next,tags,note })
	}
	return saveItems(k, meal)
}

// Keep open menus current, but never rewrite an order after submission.
export async function refreshDish(k: Kitchen, dishId: string, removed: boolean) {
	const drafts = await k.tx.select().from(meals).where(and(eq(meals.spaceId, k.spaceId), eq(meals.status, 'draft'),
		sql`(NOT ${meals.shared} OR ${meals.mealDate} >= ${today()}::date)`,
		sql`${meals.items} @> ${JSON.stringify([{ dishId }])}::jsonb`))
	if (!drafts.length) return
	const next = removed ? null : await recipe(k, dishId)
	for (const meal of drafts) {
		meal.items = next
			? meal.items.map(i => i.dishId === dishId ? { ...i, ...next } : i)
			: meal.items.filter(i => i.dishId !== dishId)
		await saveItems(k, meal)
	}
}

export async function shop(k: Kitchen, meal: Meal, change: ShoppingChange & { version:number }) {
	if (meal.shared) draft(meal)
	if (change.version !== meal.version) {
		const unchanged = change.action === 'check' && change.version < meal.version && meal.groceries.some(row =>
			row.id === change.id && !row.removed && row.amount === change.expectedAmount)
		if (!unchanged) throw new BusinessError(409,'meal_version_conflict')
	}
	if (!['draft', 'pending', 'accepted'].includes(meal.status)) throw new BusinessError(409, 'order_closed')
	changeShopping(meal.groceries, change)
	return save(k, meal)
}
