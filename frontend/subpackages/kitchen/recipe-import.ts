import type { Ingredient } from '@/stores/dinner'
import type { Recipe } from './recipes-api'

const amounts: Record<string,number> = { 半: 0.5, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }

// 外部用量中也有「1颗或更多」「5g姜末及适量姜片」，不能把整句当作单位。
const units = new Set([
	'g','kg','mg','ml','l','cc','cm','cup','tsp','tbsp','克','千克','公斤','毫克','毫升','升','斤','两','厘米',
	'个','瓣','棵','颗','小块','块','汤匙','片','只','株','粒','根','茶匙','桶','朵','结','头','袋','条','罐','叶',
	'把','滴','枚','包','勺','盒','圈','份','套','小片','张','小把','调羹','瓶','节','段','碗','杯','拳','撮','支',
	'小勺','大勺','小匙','大匙','小碗','大碗','小杯','大杯','小段','小根','大块','大个','小个','小撮','匙'
])

// 优先用菜名识别成品（鸡汤、牛肉面），避免被调料和配料带偏。
export function suggestedCategory(recipe: Recipe, categories: { id?: string; name: string }[]) {
	if (categories.length === 1) return categories[0].id
	const name = recipe.name
	const main = recipe.materials.filter(m => !m.optional).slice(0, 3).map(m => m.name).join(' ')
	let label = ''
	if (/汤(?!圆|面|粉|包)|羹/.test(name)) label = '汤羹'
	else if (/炒饭|盖饭|焖饭|米饭|粥|面条|拌面|汤面|炒面|拉面|饺|馒头|馄饨|包子|米粉|饭团/.test(name)) label = '主食'
	else if (/鸡(?!蛋|精|粉)|鸭|鹅|牛肉|羊肉|猪|肉|排骨|鱼(?!香)|虾|蟹|蛤|鱿|腊肠/.test(name + ' ' + main)) label = '荤菜'
	else if (/菜|蔬|笋|豆腐|豆角|菇|茄|青椒|土豆|瓜|萝卜|炒蛋|西兰花/.test(name)) label = '素菜'
	return categories.find(c => c.name === label)?.id
}

// 只换算确定的用量。区间、约数和无法精确表示的分数留给用户核对。
function quantity(raw: string, manual = false) {
	const value = raw.normalize('NFKC').trim()
	if (value === '适量') return { amount: 1, unit: value }
	const match = /^(\d+(?:\.\d+)?|\d+\/\d+|[半一二两三四五六七八九十])\s*([a-zA-Z\u4e00-\u9fff]{1,8})$/.exec(value)
	if (!match) return
	const [, number, unit] = match
	if (!units.has(unit.toLowerCase()) && (!manual || /^[至到半一二三四五六七八九十百千万]|^适量/.test(unit))) return
	const [n, d = 1] = number.split('/').map(Number)
	const amount = amounts[number] ?? n / d
	if (amount > 0 && amount <= 1000000 && Number(amount.toFixed(6)) === amount) return { amount, unit }
}

export function ingredientsForDish(materials: Recipe['materials'], corrections: Record<number,string> = {}) {
	const ingredients: Ingredient[] = []
	const pending: { index: number; name: string; original: string; invalid: boolean }[] = []
	const skipped: string[] = []
	materials.forEach(({ name, unit, optional }, index) => {
		name = name.trim()
		if (!name || name.length > 24 || /[\x00-\x1f\x7f]/.test(name)) {
			skipped.push(name + unit)
			return
		}
		let parsed = optional ? undefined : quantity(unit)
		if (!parsed) {
			const input = corrections[index]?.trim()
			parsed = input ? quantity(input, true) : undefined
			const original = (unit || '未注明') + (optional ? ' · 可选' : '')
			pending.push({ index, name, original, invalid: !!input && !parsed })
			if (!parsed) return
		}
		const { amount, unit: label } = parsed
		const existing = ingredients.find(item => item.name === name && item.unit === label)
		if (existing) {
			if (label === '适量') return
			const sum = Number((existing.amount + amount).toFixed(6))
			if (sum <= 1000000) existing.amount = sum
			else skipped.push(name + unit)
		} else if (ingredients.length < 60) ingredients.push({ name, amount, unit: label })
		else skipped.push(name + unit)
	})
	return { ingredients, pending, skipped, invalid: pending.some(row => row.invalid) }
}
