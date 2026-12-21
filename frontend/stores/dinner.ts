import { artwork } from '@/utils/artwork'
import { defineStore } from 'pinia'
import * as api from '@/api/kitchen'
import { timeline, type Story } from '@/api/records'
import { ApiError } from '@/api/request'
import { message as errorMessage, showError } from '@/api/validation'
import { resetMedia } from '@/api/images'
import { useSpace } from './space'

export type Ingredient = { name: string; amount: number; unit: string; icon?: string }
export type RecipeStep = { title: string; text: string; minutes: number; seconds?: number; note?: string; photo: string; thumbnail?: string }
export type Dish = {
	version?: number
	id: string
	name: string
	category: string
	photo: string
	flavor: string
	minutes: number
	difficulty: string
	favorite: boolean
	hidden: boolean
	steps?: RecipeStep[]
	illustrationId?: string
	sourceRecipeId?: string
	photos?: string[]
	tags?: string[]
	preferredNote?: string
	preferredTags?: string[]
	ingredients: Ingredient[]
}
type Taste = { tags?: string[]; note: string }
export type Choice = Taste & { id: string; person: 'me' | 'partner' | 'both'; portions: number; partnerTaste?: Taste }

export function tasteText({ tags, note }: Pick<Choice, 'tags' | 'note'>) {
	return [...(tags ?? []), note].filter(Boolean).join('、')
}

export function toggleFlavor(tags: string[], tag: string) {
	if (tags.includes(tag)) return tags.filter(item => item !== tag)
	if (tag === '原味') return [tag]
	if (tags.length >= 8) {
		uni.showToast({ title: '最多选 8 种口味', icon: 'none' })
		return tags
	}
	return [...tags.filter(item => item !== '原味'), tag]
}
type Grocery = Ingredient & { key: string; bought: boolean; removed: boolean; recipe?: boolean; needsReview?: boolean; prepared?: number }
type Memory = Story | { id?: string; photos?: string[]; dishes: string[]; title: string; photo: string; time: string }

function recipe(id: string, name: string, category: string, flavor: string, minutes: number,
	items: [string, number, string][], favorite = false): Dish {
	return {
		id, name, category, flavor, minutes, favorite, hidden: false,
		photo: artwork + 'life/' + id + '.jpg',
		difficulty: minutes === 60 ? '适中' : '简单',
		tags: id === 'wings' ? [flavor, '家常', '周末限定'] : [flavor],
		ingredients: items.map(([name, amount, unit]) => ({ name, amount, unit }))
	}
}

// 最新确认稿的本地初始场景。两个人选择同一道菜，共用一份份量。
function initialDishes() {
	return [
		recipe('wings', '可乐鸡翅', '荤菜', '咸甜', 30, [['鸡翅中', 8, '个'], ['可乐', 330, 'ml']], true),
		recipe('tomato', '番茄炒蛋', '素菜', '酸甜', 10, [['鸡蛋', 3, '个'], ['番茄', 2, '个']], true),
		recipe('greens', '蒜蓉青菜', '素菜', '蒜香', 8, [['青菜', 1, '把'], ['蒜', 3, '瓣']]),
		recipe('soup', '玉米排骨汤', '汤羹', '鲜甜', 60, [['排骨', 400, 'g'], ['玉米', 1, '根']]),
		recipe('rice', '虾仁炒饭', '主食', '鲜香', 15, [['虾仁', 100, 'g'], ['米饭', 1, '碗']])
	]
}

export function ingredientKey(item: Ingredient) {
	return JSON.stringify([item.name, item.unit])
}

export const useDinner = defineStore('dinner', {
	state: () => ({
		scope: '',
		sample: false,
		loading: false,
		failure: '',
		editingMenu: false,
		joining: [] as string[],
		epoch: 0,
		scopeEpoch: 0,
		mealDate: api.today(),
		today: api.today(),
		menuId: '',
		meal: undefined as api.Menu | undefined,
		version: 0,
		serverItems: [] as Grocery[],
		dishes: [] as Dish[],
		categories: [
			{ name: '荤菜', icon: 'meat' }, { name: '素菜', icon: 'vegetable' },
			{ name: '汤羹', icon: 'soup' }, { name: '主食', icon: 'rice' }
		] as { id?: string; name: string; icon: string }[],
		choices: [] as Choice[],
		message: '',
		extras: [] as Ingredient[],
		changes: {} as Record<string, Partial<Pick<Grocery, 'amount' | 'bought' | 'removed'>>>,
		memories: [] as Memory[],
		recordReplies: {} as Record<string, { body:string; clientId:string }>,
		recordsEpoch: 0,
		recordsLoading: false,
		recordsFailed: false,
		moreRecords: false,
		notes: {} as Record<string,string>,
		pendingDish: undefined as Dish | undefined,
		recipeSeed: undefined as Pick<Dish,'name' | 'ingredients' | 'steps' | 'minutes' | 'sourceRecipeId' | 'difficulty'> | undefined,
		recent: [] as string[],
		tab: 0,
		me: '我', avatar: '/static/life/man.jpg', partner: '另一半',
		birthday: '', signature: '', anniversary: '', customAnniversary: false,
		tastes: [] as string[], avoid: [] as string[], preference: ''
	}),
	getters: {
		menuTitle: state => state.mealDate === state.today ? '今晚菜单' : state.mealDate.slice(5).replace('-', '月') + '日菜单',
		writing: state => state.editingMenu || state.joining.length > 0,
		days: state => !state.customAnniversary ? (state.sample ? 528 : 0) :
			Math.floor((Date.now() - Date.parse(state.anniversary + 'T00:00:00')) / 86400000),
		people: state => ({ me: state.me + '想吃', partner: state.partner + '想吃', both: '两个人都想吃' }),
		available: state => state.dishes.filter(dish => !dish.hidden),
		selected: state => state.choices.flatMap(choice => {
			const dish = state.dishes.find(d => d.id === choice.id)
			return dish ? [{ ...choice, dish }] : []
		}),
		required(): Ingredient[] {
			const totals = new Map<string, Ingredient>()
			function add(item: Ingredient, portions: number) {
				const key = ingredientKey(item)
				const amount = (totals.get(key)?.amount ?? 0) + item.amount * portions
				totals.set(key, { ...item, amount: Number(amount.toFixed(3)) })
			}
			for (const { dish, portions } of this.selected) {
				for (const item of dish.ingredients) add(item, portions)
				if (dish.id === 'wings') add({ name: '生抽', amount: 1, unit: '勺' }, portions)
				if (['tomato','greens','soup','rice'].includes(dish.id)) add({ name: '盐', amount: 1, unit: '勺' }, portions)
			}
			for (const item of this.extras) add(item, 1)
			return Array.from(totals.values())
		},
		groceries(): Grocery[] {
			if (this.scope) return this.serverItems
			return this.required.map(item => {
				const key = ingredientKey(item)
				return { ...item, key, bought: ['盐', '生抽'].includes(item.name), removed: false, ...this.changes[key] }
			}).filter(item => !item.removed)
		},
		missing(): number {
			return this.groceries.filter(item => !item.bought && item.amount > 0).length
		}
	},
	actions: {
		example() {
			this.sample = true
			this.dishes = initialDishes()
			this.choices = [
				{ id: 'wings', person: 'me', portions: 1, note: '少糖' },
				{ id: 'tomato', person: 'partner', portions: 1, note: '不放葱' }
			]
			this.$patch({
				me: '小满', partner: '阿屿', birthday: '2000-05-20', signature: '喜欢晴天和你做的饭',
				anniversary: '2025-06-01', tastes: ['少糖'], avoid: ['香菜','葱'], preference: '鸡翅喜欢煎香一点',
				recent: ['鸡翅','番茄','蒜蓉','快手菜']
			})
		},
		switchSpace(scope: string) {
			if (scope === this.scope) return
			resetMedia()
			const { me, avatar, signature, birthday, tastes, avoid, preference, tab, scopeEpoch } = this
			this.$reset()
			this.$patch({ scope, me, avatar, signature, birthday, tastes, avoid, preference, tab, scopeEpoch: scopeEpoch + 1 })
			if (scope) {
				this.categories = []
				void this.refresh(false)
			}
		},
		async loadRecords(reload = false) {
			const id = this.scope
			if (!id || (this.recordsLoading && !reload)) return
			const version = ++this.recordsEpoch
			const current = () => id === this.scope && version === this.recordsEpoch
			this.recordsLoading = true
			this.recordsFailed = false
			const rows = reload ? [] : [...this.memories]
			const known = new Set(rows.map(row => row.id))
			const target = this.memories.length
			try {
				// 前面插入或移除了记录后，旧分页偏移不再有效。
				let offset = rows.length
				let total: number
				do {
					const page = await timeline(id, offset)
					if (!current()) return
					total = page.total
					for (const row of page.items) {
						if (!known.has(row.id)) rows.push(row)
						known.add(row.id)
					}
					if (!page.items.length) break
					offset += page.items.length
				} while (reload && offset < target && offset < total)
				this.memories = rows
				this.moreRecords = offset < total
			} catch {
				if (current()) this.recordsFailed = true
			} finally {
				if (current()) this.recordsLoading = false
			}
		},
		showToday() {
			this.setDate(api.today())
		},
		setDate(date: string) {
			this.today = api.today()
			if (this.mealDate === date || !this.scope) return
			this.epoch++
			this.mealDate = date
			this.menuId = ''
			this.meal = undefined
			this.version = 0
			this.choices = []
			this.serverItems = []
			this.message = ''
			this.loading = false
			this.failure = ''
		},
		async reloadMenu() {
			const { scope, menuId } = this
			if (!scope || !menuId) return
			const menu = await api.readMenu(scope, menuId)
			if (scope !== this.scope || menuId !== this.menuId) return
			this.applyMenu(menu)
			if (this.choices.some(choice => !this.dishes.some(d => d.id === choice.id))) await this.refresh(false)
		},
		applyMenu(menu: Awaited<ReturnType<typeof api.tonight>>) {
			if (menu.mealDate !== this.mealDate || (menu.id === this.menuId && menu.version < this.version)) return
			this.message = menu.message
			this.menuId = menu.id
			this.meal = menu
			this.version = menu.version
			this.choices = menu.choices
			this.serverItems = menu.groceries
		},
		rememberCategories() {
			if (this.scope) uni.setStorageSync('hako:icons:' + this.scope, this.categories.map(({ id, icon }) => ({ id, icon })))
		},
		async refresh(withMenu = true, menuId?: string) {
			if (withMenu) {
				this.today = api.today()
				if (this.mealDate < this.today) {
					this.showToday()
					menuId = undefined
				}
			}
			const id = this.scope
			if (!id) return
			const version = ++this.epoch
			this.loading = true
			this.failure = ''
			try {
				const [categories,dishes,menu] = await Promise.all([
					api.categories(id), api.dishes(id),
					menuId ? api.readMenu(id,menuId) : withMenu ? api.tonight(id, this.mealDate) : undefined
				])
				if (id !== this.scope || version !== this.epoch) return
				const defaults: Record<string,string> = { 荤菜: 'meat', 素菜: 'vegetable', 汤羹: 'soup', 主食: 'rice' }
				const saved: unknown = uni.getStorageSync('hako:icons:' + id)
				const order = new Map<string,string>()
				if (Array.isArray(saved)) for (const item of saved) {
					if (typeof item?.id === 'string' && typeof item.icon === 'string' && /^[a-z]+$/.test(item.icon)) order.set(item.id,item.icon)
				}
				const ids = [...order.keys()]
				const rank = (key: string) => order.has(key) ? ids.indexOf(key) : ids.length
				this.categories = categories.map(c => ({ ...c, icon: order.get(c.id) || defaults[c.name] || 'dumpling' }))
					.sort((a,b) => rank(a.id) - rank(b.id))
				this.dishes = dishes.map(row => {
					const old = this.dishes.find(item => item.id === row.id)
					return old?.version === row.version && old?.steps ? { ...old, category: row.category, favorite: row.favorite } : row
				})
				if (menu && (!menuId || menuId === this.menuId)) this.applyMenu(menu)
			} catch (e) {
				if (id !== this.scope || version !== this.epoch) return
				if (e instanceof ApiError && e.code === 'couple_not_found') {
					useSpace().update(null)
					showError(e)
					return
				}
				this.failure = errorMessage(e)
				showError(e)
			} finally {
				if (version === this.epoch) this.loading = false
			}
		},
		async full(dish: Dish) {
			const id = this.scope
			if (!id) return dish
			const full = await api.detail(id,dish.id)
			if (id !== this.scope) throw new Error('空间已变化')
			const existing = this.dishes.find(d => d.id === dish.id)
			if (existing && (existing.version ?? 0) <= (full.version ?? 0)) Object.assign(existing,full)
			return full
		},
		async mark(dish: Dish, value: boolean) {
			const id = this.scope
			try {
				const favorite = id ? await api.favorite(id,dish.id,value) : value
				if (id !== this.scope) return false
				dish.favorite = favorite
				return true
			} catch (e) { showError(e); return false }
		},
		async writeMenu(change: (space: string, menu: string, version: number) => Promise<api.Menu | undefined>,
			options: { adding?: string; canRetry?: () => boolean } = {}) {
			const id = this.scope
			const spaceGen = this.scopeEpoch
			const { adding, canRetry } = options
			if (adding && this.joining.includes(adding)) return false
			if (this.editingMenu || (!adding && this.joining.length)) {
				uni.showToast({ title: '正在同步，请稍后再试', icon: 'none' })
				return false
			}
			if (this.mealDate < api.today()) {
				uni.showToast({ title: '日期已变更，请在今天的菜单操作', icon: 'none' })
				await this.refresh()
				return false
			}
			const date = this.mealDate
			if (adding) this.joining.push(adding)
			else this.editingMenu = true
			try {
				if (!this.menuId) {
					const opened = await api.tonight(id, date)
					if (id !== this.scope || this.mealDate !== date) return false
					this.applyMenu(opened)
				}
				const menuId = this.menuId
				let next: api.Menu | undefined
				try {
					next = await change(id,menuId,this.version)
				} catch (error) {
					// 仅在编辑的字段未被其他人修改时，沿用最新版本重试一次。
					if (!canRetry || !(error instanceof ApiError) || error.code !== 'meal_version_conflict') throw error
					if (id !== this.scope || menuId !== this.menuId) return false
					await this.reloadMenu()
					if (id !== this.scope || menuId !== this.menuId) return false
					if (!canRetry()) {
						showError(error)
						return false
					}
					next = await change(id,menuId,this.version)
				}
				if (!next || id !== this.scope || next.id !== this.menuId) return false
				this.applyMenu(next)
				return true
			} catch (e) {
				if (id !== this.scope) return false
				if (e instanceof ApiError && e.code === 'meal_version_conflict') {
					try { await this.reloadMenu() }
					catch (error) { this.failure = errorMessage(error) }
				}
				showError(e)
				return false
			} finally {
				if (spaceGen === this.scopeEpoch) {
					if (adding) this.joining = this.joining.filter(key => key !== adding)
					else this.editingMenu = false
				}
			}
		},
		updateMenu(change: () => void) {
			const before = new Map(this.required.map(item => [ingredientKey(item), item.amount]))
			change()
			for (const item of this.required) {
				const key = ingredientKey(item)
				if (before.get(key) !== item.amount) delete this.changes[key]
				before.delete(key)
			}
			for (const key of before.keys()) delete this.changes[key]
		},
		async join(dish: Dish, taste?: Taste, remember?: boolean) {
			if (this.scope) {
				const saved = await this.writeMenu((space, menu) => api.select(space, menu, dish.id, taste, remember), { adding: dish.id })
				if (!saved) return false
			} else {
				this.updateMenu(() => {
					const current = this.choices.find(c => c.id === dish.id)
					const own = taste ?? { note: dish.preferredNote || '', tags: dish.preferredTags ?? [] }
					if (!current) this.choices.push({ id: dish.id, portions: 1, person: 'me', ...own })
					else if (current.person === 'partner') {
						current.partnerTaste = { tags: current.tags, note: current.note }
						Object.assign(current, own, { person: 'both' })
					}
				})
			}
			const both = this.choices.some(item => item.id === dish.id && item.person === 'both')
			uni.showToast({ title: both ? '两个人都想吃' : '已加入' + this.menuTitle, icon: 'none' })
			return true
		},
		async select(choice: Choice, remember?: boolean) {
			if (this.scope) {
				const find = () => this.choices.find(item => item.id === choice.id)
				const original = find()
				if (!original || original.person === 'partner') return false
				const resize = choice.portions !== original.portions
				const flavor = (item: Choice) => JSON.stringify([item.tags ?? [], item.note])
				const season = flavor(choice) !== flavor(original) || remember !== undefined
				if (!resize && !season) return true
				const fields = {
					...(resize ? { portions: choice.portions } : {}),
					...(season ? { tags: choice.tags ?? [], note: choice.note } : {}),
					...(remember !== undefined ? { remember } : {})
				}
				const canRetry = () => {
					const latest = find()
					return !!latest && latest.person !== 'partner' &&
						(!resize || latest.portions === original.portions) && (!season || flavor(latest) === flavor(original))
				}
				const saved = await this.writeMenu((id, menu, version) => api.adjust(id, menu, version, choice.id, fields), { canRetry })
				const dish = this.dishes.find(item => item.id === choice.id)
				if (saved && dish && remember !== undefined) {
					dish.preferredTags = remember ? choice.tags ?? [] : []
					dish.preferredNote = remember ? choice.note : ''
				}
				return saved
			}
			this.updateMenu(() => {
				const current = this.choices.find(item => item.id === choice.id)
				if (current) Object.assign(current, choice)
				else this.choices.push({ ...choice })
			})
			return true
		},
		async remove(id: string) {
			if (this.scope) return this.writeMenu((space,menu,version) => api.remove(space,menu,version,id))
			this.updateMenu(() => {
				const item = this.choices.find(c => c.id === id)
				if (item?.person === 'both') Object.assign(item, item.partnerTaste, { person: 'partner', partnerTaste: undefined })
				else this.choices = this.choices.filter(item => item.id !== id)
			})
			return true
		},
		async saveMessage(message: string) {
			if (this.scope) {
				const original = this.message
				return this.writeMenu((space, menu, version) => api.saveMessage(space, menu, version, message),
					{ canRetry: () => this.message === original })
			}
			this.message = message
			return true
		},
		async shop(data: Record<string,unknown>) {
			return this.writeMenu((space, menu, version) => api.shop(space, menu, version, data))
		},
		changeItem(key: string, patch: Partial<Pick<Grocery, 'amount' | 'bought' | 'removed'>>) {
			this.changes[key] = { ...this.changes[key], ...patch }
		}
	}
})
