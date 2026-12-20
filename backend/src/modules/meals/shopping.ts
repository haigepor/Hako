import { randomUUID } from 'node:crypto'
import { BusinessError } from '../../errors.ts'
import type { Grocery, Ingredient, MenuItem } from '../../schema.ts'

export type ShoppingChange =
	| { action: 'add'; ingredient: Ingredient; merge?: boolean }
	| { action: 'edit'; id: string; ingredient: Ingredient }
	| { action: 'remove' | 'restore'; id: string }
	| { action: 'check'; id: string; bought: boolean; expectedAmount?: number }

const units = new Map<string, [string, number]>([
	['kg', ['g', 1000]], ['千克', ['g', 1000]], ['公斤', ['g', 1000]], ['克', ['g', 1]], ['g', ['g', 1]],
	['l', ['ml', 1000]], ['升', ['ml', 1000]], ['毫升', ['ml', 1]], ['ml', ['ml', 1]]
])

const round = (value: number) => Number(value.toPrecision(13))
const key = (item: Ingredient) => JSON.stringify([item.name, item.unit])

function normalize(item: Ingredient, portions = 1): Ingredient {
	const raw = item.unit.trim()
	const [unit, scale] = units.get(raw.toLowerCase()) ?? [raw, 1]
	return { name: item.name.trim(), unit, amount: round(item.amount * scale * portions), ...(item.icon ? { icon: item.icon } : {}) }
}

function line(item: Ingredient): Grocery {
	return { ...item, id: randomUUID(), sources: [], extra: 0, bought: false, needsReview: false, removed: false }
}

function prepared(row: Grocery) {
	// Older meals stored the check without an absolute amount.
	return row.prepared ?? (row.bought ? row.amount : 0)
}

export function remaining(row: Grocery) {
	return Math.max(0, round(row.amount - prepared(row)))
}

function setAmount(row: Grocery, amount: number, existing = true) {
	row.prepared = prepared(row)
	row.bought = row.prepared >= amount
	row.needsReview = existing && !row.bought && (row.needsReview || amount !== row.amount)
	row.amount = amount
}

// Rebuild demand from the recipe, keeping manual additions and check state by ingredient + unit.
export function calculate(items: MenuItem[], previous: Grocery[]) {
	const rows = new Map(previous.map(row => [key(row), { ...row, sources: [] as Grocery['sources'] }]))
	const existing = new Set(rows.keys())
	for (const dish of items) {
		for (const part of dish.ingredients) {
			const item = normalize(part, dish.portions)
			const id = key(item)
			const row = rows.get(id) ?? line(item)
			if (!row.icon && item.icon) row.icon = item.icon
			row.sources.push({ dishId: dish.dishId, name: dish.name, amount: item.amount })
			rows.set(id, row)
		}
	}
	const result: Grocery[] = []
	for (const [id,row] of rows) {
		if (!row.sources.length && row.extra <= 0) continue
		// Negative extra means the household needs to buy less for this meal only.
		// Retain the offset even when a smaller portion needs no further shopping.
		const demand = round(row.sources.reduce((n,s) => n + s.amount, row.extra))
		setAmount(row, Math.max(0,demand), existing.has(id))
		result.push(row)
	}
	return result
}

export function changeShopping(rows: Grocery[], change: ShoppingChange) {
	if (change.action === 'add') {
		const item = normalize(change.ingredient)
		const old = rows.find(row => key(row) === key(item))
		if (old && !change.merge) throw new BusinessError(409, 'confirm_ingredient_merge')
		if (old && !old.removed) {
			const amount = round(old.amount + item.amount)
			const extra = round(amount - old.sources.reduce((n,s) => n + s.amount,0))
			checkLimit(rows,extra,old)
			if (item.icon) old.icon = item.icon
			old.extra = extra
			setAmount(old, amount)
		} else {
			// Re-adding starts a new purchase. Only restore recovers the removed quantity and check.
			const fresh = line(item)
			if (old) fresh.sources = old.sources
			fresh.extra = round(item.amount - fresh.sources.reduce((n,s) => n + s.amount,0))
			checkLimit(rows,fresh.extra)
			if (old) rows.splice(rows.indexOf(old),1,fresh)
			else rows.push(fresh)
		}
		return
	}
	const row = rows.find(r => r.id === change.id)
	if (!row || (row.removed && change.action !== 'restore')) throw new BusinessError(404, 'ingredient_not_found')
	switch (change.action) {
		case 'check':
			if (change.expectedAmount !== undefined && change.expectedAmount !== row.amount) {
				throw new BusinessError(409, 'meal_version_conflict')
			}
			if (!row.amount) throw new BusinessError(409, 'recipe_ingredient')
			row.prepared = change.bought ? Math.max(prepared(row),row.amount) : 0
			row.bought = change.bought
			row.needsReview = false
			break
		case 'restore':
			checkLimit(rows,row.extra,row)
			row.removed = false
			break
		case 'remove': {
			// Keep undo possible without accumulating unbounded manual history in this meal's JSON.
			if (!row.sources.length) {
				const hidden = rows.filter(item => item.removed && !item.sources.length)
				if (hidden.length >= 100) rows.splice(rows.indexOf(hidden[0]),1)
			}
			row.removed = true
			break
		}
		case 'edit': {
			const item = normalize(change.ingredient)
			if (rows.some(r => r.id !== row.id && key(r) === key(item))) throw new BusinessError(409, 'ingredient_exists')
			const base = round(row.sources.reduce((n, s) => n + s.amount, 0))
			if (base && key(item) !== key(row)) throw new BusinessError(409, 'recipe_ingredient')
			checkLimit(rows,item.amount - base,row)
			if (key(row) !== key(item)) {
				row.prepared = 0
				row.bought = false
				row.needsReview = false
			}
			if (item.icon) row.icon = item.icon
			else if (row.name !== item.name) delete row.icon
			row.name = item.name
			row.unit = item.unit
			row.extra = round(item.amount - base)
			setAmount(row, item.amount)
			break
		}
	}
}

function checkLimit(rows: Grocery[], extra: number, current?: Grocery) {
	if (extra > 0 && rows.filter(row => row !== current && !row.removed && row.extra > 0).length >= 100) {
		throw new BusinessError(409, 'ingredient_limit')
	}
}

export function progress(rows: Grocery[], items: MenuItem[] = []) {
	const visible = rows.filter(row => !row.removed)
	const total = visible.length
	const bought = visible.filter(row => row.bought).length
	return { total, bought, missing: total - bought, ready: total > 0 && total === bought && items.every(item => item.ingredients.length > 0) }
}
