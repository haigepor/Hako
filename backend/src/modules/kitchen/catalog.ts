import { and, desc, eq, exists, ne, or, sql } from 'drizzle-orm'
import { orm } from '../../db.ts'
import { BusinessError } from '../../errors.ts'
import { notifyMeals } from '../meals/updates.ts'
import { refreshDish } from '../meals/menu.ts'
import { houseIllustration } from '../recipes/house.ts'
import { categories, dishes, favorites, dishImages, images, families, dishTastes } from '../../schema.ts'
import { lockSpace, type Transaction } from '../families/couples.ts'
import { metadata } from '../images/keys.ts'
import { photos, presentPhotos, replacePhotos, type Step } from './photos.ts'

type Dish = typeof dishes.$inferSelect
export type Recipe = Pick<Dish, 'name' | 'categoryId'> &
	Partial<Pick<Dish, 'minutes' | 'difficulty' | 'ingredients' | 'flavor' | 'hidden'>> &
	{ coverImageIds?: string[]; steps?: Step[]; sourceRecipeId?: string }
export type Filter = {
	q?: string; categoryId?: string; view?: 'all' | 'visible' | 'hidden'
	favorite?: 'true' | 'false'; offset?: string; limit?: string
}
export type Kitchen = { tx: Transaction; userId: string; spaceId: string; mealsChanged: boolean }

// Serialize changes with unlink. A read holds a shared lock for its entire snapshot.
export async function inKitchen<T>(userId: string, spaceId: string, mode: 'share' | 'update', task: (k: Kitchen) => Promise<T>) {
	let changed = false
	const result = await orm.transaction(async tx => {
		await lockSpace(tx, userId, spaceId, mode)
		const kitchen = { tx, userId, spaceId, mealsChanged: false }
		const value = await task(kitchen)
		if (kitchen.mealsChanged) {
			await tx.update(families).set({ mealRevision: sql`${families.mealRevision} + 1` }).where(eq(families.id, spaceId))
			changed = true
		}
		return value
	})
	if (changed) notifyMeals(spaceId)
	return result
}

export function listCategories({ tx, spaceId }: Kitchen) {
	return tx.select({ id: categories.id, name: categories.name }).from(categories)
		.where(eq(categories.spaceId, spaceId)).orderBy(categories.position, categories.createdAt, categories.id)
}

function checkCategory(current: { id:string; name:string }[], id:string, expectedName?:string) {
	const category = current.find(c => c.id === id)
	if (!category) throw new BusinessError(404, 'category_not_found')
	if (expectedName !== undefined && category.name !== expectedName) throw new BusinessError(409, 'category_changed')
}

export async function saveCategory(k: Kitchen, name: string, id?: string, expectedName?: string) {
	const { tx, spaceId } = k
	const current = await listCategories(k)
	if (id) checkCategory(current, id, expectedName)
	if (['全部','常点'].includes(name) || current.some(c => c.id !== id && c.name === name)) {
		throw new BusinessError(409, 'category_name_taken')
	}
	if (!id && current.length >= 50) throw new BusinessError(409, 'category_limit')
	const target = { id: categories.id, name: categories.name }
	const [saved] = id
		? await tx.update(categories).set({ name }).where(and(eq(categories.spaceId, spaceId), eq(categories.id, id))).returning(target)
		: await tx.insert(categories).values({ spaceId, name }).returning(target)
	k.mealsChanged = true
	return saved
}

export type CategoryMerge = {
	expectedName: string
	targetId: string
	targetName: string
	dishes: Pick<Dish, 'id' | 'version'>[]
}

export async function deleteCategory(k: Kitchen, id: string, expectedName?: string, merge?: CategoryMerge) {
	const { tx, spaceId } = k
	const current = await listCategories(k)
	checkCategory(current, id, expectedName)
	if (current.length === 1) throw new BusinessError(409, 'last_category')
	const source = and(eq(dishes.spaceId, spaceId), eq(dishes.categoryId, id))
	if (merge) {
		if (merge.targetId === id) throw new BusinessError(400, 'invalid_request')
		checkCategory(current, merge.targetId, merge.targetName)
		// The space lock covers the complete set, including hidden dishes.
		const rows = await tx.select({ id:dishes.id, version:dishes.version }).from(dishes).where(source)
		const expected = new Map(merge.dishes.map(row => [row.id, row.version]))
		if (rows.length !== merge.dishes.length || rows.some(row => expected.get(row.id) !== row.version)) {
			throw new BusinessError(409, 'category_changed')
		}
		await tx.update(dishes).set({
			categoryId:merge.targetId, version:sql`${dishes.version} + 1`, updatedAt:new Date()
		}).where(source)
	} else {
		const [used] = await tx.select({ id:dishes.id }).from(dishes).where(source).limit(1)
		if (used) throw new BusinessError(409, 'category_in_use')
	}
	await tx.delete(categories).where(and(eq(categories.spaceId, spaceId), eq(categories.id, id)))
	k.mealsChanged = true
	return { deleted: true }
}

function isFavorite({ tx, userId }: Kitchen) {
	return exists(tx.select({ id: favorites.dishId }).from(favorites)
		.where(and(eq(favorites.userId, userId), eq(favorites.dishId, dishes.id))))
}

export async function listDishes(k: Kitchen, query: Filter) {
	const { tx, spaceId } = k
	const favorite = isFavorite(k)
	const term = query.q?.trim()
	const where = and(eq(dishes.spaceId, spaceId),
		query.view === 'all' ? undefined : eq(dishes.hidden, query.view === 'hidden'),
		query.categoryId ? eq(dishes.categoryId, query.categoryId) : undefined,
		query.favorite === 'true' ? favorite : query.favorite === 'false' ? sql`not ${favorite}` : undefined,
		term ? or(
			sql`strpos(lower(${dishes.name}), lower(${term})) > 0`,
			sql`strpos(lower(${dishes.flavor}), lower(${term})) > 0`,
			sql`exists (select 1 from jsonb_array_elements(${dishes.ingredients}) i
				where strpos(lower(i->>'name'), lower(${term})) > 0)`
		) : undefined)
	const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(dishes).where(where)
	const rows = await tx.select({
		id: dishes.id, name: dishes.name, categoryId: dishes.categoryId, category: categories.name,
		flavor: dishes.flavor, difficulty: dishes.difficulty, minutes: dishes.minutes,
		hidden: dishes.hidden, version: dishes.version, sourceRecipeId: dishes.sourceRecipeId, favorite, cover: images
	}).from(dishes).innerJoin(categories, eq(categories.id, dishes.categoryId))
		.leftJoin(dishImages, and(eq(dishImages.dishId, dishes.id), eq(dishImages.kind, 'cover'), eq(dishImages.position, 0)))
		.leftJoin(images, eq(images.id, dishImages.imageId))
		.where(where).orderBy(desc(dishes.updatedAt), dishes.id)
		.limit(Number(query.limit ?? 20)).offset(Number(query.offset ?? 0))
	return { total, items: rows.map(({ cover, ...row }) => ({ ...row, cover: cover ? metadata(cover) : null })) }
}

async function getDish(k: Kitchen, id: string, version?: number) {
	const [row] = await k.tx.select({ dish: dishes, category: categories.name, favorite: isFavorite(k) })
		.from(dishes).innerJoin(categories, eq(categories.id, dishes.categoryId))
		.where(and(eq(dishes.spaceId, k.spaceId), eq(dishes.id, id)))
	if (!row) throw new BusinessError(404, 'dish_not_found')
	if (version !== undefined && row.dish.version !== version) throw new BusinessError(409, 'dish_version_conflict')
	return row
}

export async function detail(k: Kitchen, id: string) {
	const { dish, category, favorite } = await getDish(k, id)
	const [taste] = await k.tx.select({ tags: dishTastes.tags, note: dishTastes.note }).from(dishTastes)
		.where(and(eq(dishTastes.dishId, id), eq(dishTastes.userId, k.userId)))
	return {
		...dish, category, favorite, myTaste: taste ?? null, illustrationId: houseIllustration(dish.name, dish.steps),
		...presentPhotos(await photos(k.tx, id), dish.steps)
	}
}

export async function saveDish(k: Kitchen, input: Recipe | Partial<Recipe> & { version: number }, id?: string) {
	const { tx, spaceId, userId } = k
	const previous = id && 'version' in input ? (await getDish(k, id, input.version)).dish : undefined
	const name = input.name?.trim() ?? previous?.name
	const categoryId = input.categoryId ?? previous?.categoryId
	if (!name || !categoryId) throw new BusinessError(400, 'invalid_request')
	const [category] = await tx.select({ id: categories.id }).from(categories)
		.where(and(eq(categories.spaceId, spaceId), eq(categories.id, categoryId)))
	if (!category) throw new BusinessError(404, 'category_not_found')
	const [taken] = await tx.select({ id: dishes.id }).from(dishes)
		.where(and(eq(dishes.spaceId, spaceId), eq(dishes.name, name), id ? ne(dishes.id, id) : undefined))
	if (taken) throw new BusinessError(409, 'dish_name_taken')
	const fields = {
		name, categoryId, minutes: input.minutes ?? previous?.minutes ?? 30,
		difficulty: input.difficulty ?? previous?.difficulty ?? '简单',
		hidden: input.hidden, flavor: input.flavor?.trim(),
		ingredients: input.ingredients?.map(i => ({ name: i.name.trim(), amount: i.amount, unit: i.unit.trim(), ...i.icon ? { icon: i.icon } : {} })),
		steps: input.steps?.map(s => s.text.trim())
	}
	const [saved] = previous
		? await tx.update(dishes).set({ ...fields, updatedAt: new Date(), version: previous.version + 1 })
			.where(and(eq(dishes.id, previous.id), eq(dishes.spaceId, spaceId))).returning({ id: dishes.id })
		: await tx.insert(dishes).values({ spaceId, ...fields, sourceRecipeId: input.sourceRecipeId }).returning({ id: dishes.id })
	await replacePhotos(tx, userId, spaceId, saved.id, input.coverImageIds, input.steps)
	if (previous) await refreshDish(k, saved.id, fields.hidden ?? previous.hidden)
	// 未加入菜单的菜品也会改变另一端正在浏览的点菜列表。
	k.mealsChanged = true
	return detail(k, saved.id)
}

export async function deleteDish(k: Kitchen, id: string, version: number) {
	await getDish(k, id, version)
	await refreshDish(k, id, true)
	await replacePhotos(k.tx, k.userId, k.spaceId, id, [], [])
	await k.tx.delete(dishes).where(and(eq(dishes.id, id), eq(dishes.spaceId, k.spaceId)))
	k.mealsChanged = true
	return { deleted: true }
}

export async function setFavorite(k: Kitchen, id: string, favorite: boolean) {
	await getDish(k, id)
	if (favorite) await k.tx.insert(favorites).values({ dishId: id, userId: k.userId }).onConflictDoNothing()
	else await k.tx.delete(favorites).where(and(eq(favorites.dishId, id), eq(favorites.userId, k.userId)))
	return { favorite }
}
