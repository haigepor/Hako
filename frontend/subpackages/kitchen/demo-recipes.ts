import { artwork, kitchenArt } from '@/utils/artwork'
import type { Dish, Ingredient, RecipeStep } from '@/stores/dinner'

export function ingredientQuantity(item: Ingredient, portions: number) {
	if (item.unit === '适量') return item.unit
	return Number((item.amount * portions).toPrecision(13)) + ' ' + item.unit
}

// 同步来的步骤没有固定 ID。优先保留原位置的同一步，再找被移动的步骤。
export function locateStep(previous: RecipeStep, index: number, steps: RecipeStep[]) {
	const matches = (step: RecipeStep) => step.title === previous.title && step.text === previous.text
	if (steps[index] && matches(steps[index])) return index
	const moved = steps.findIndex(matches)
	if (moved >= 0) return moved
	return previous.photo ? steps.findIndex(step => step.photo === previous.photo) : -1
}

export const recipes: Record<string, { hint: string; steps: [string, string, number?][] }> = {
	wings: {
		hint: '鸡翅喜欢煎香一点',
		steps: [
			['处理鸡翅', '鸡翅两面划刀，擦干表面水分。'],
			['煎至金黄', '小火慢煎，鸡皮金黄后翻面。', 5],
			['加可乐焖煮', '加可乐和生抽，盖上锅盖焖煮。', 15],
			['大火收汁', '翻动鸡翅，酱汁浓稠时出锅。']
		]
	},
	tomato: {
		hint: '不放葱',
		steps: [
			['准备食材', '番茄切块，鸡蛋加少许盐打散。'],
			['滑炒鸡蛋', '热油倒入蛋液，刚凝固就盛出。', 1],
			['炒出茄汁', '番茄下锅，边炒边压出汁水。', 3],
			['混合出锅', '倒回鸡蛋，裹匀茄汁后调味。']
		]
	},
	greens: {
		hint: '少油',
		steps: [
			['清洗青菜', '洗净沥干，分开放好菜梗和叶片。'],
			['切蒜末', '大蒜拍扁，切成细末。'],
			['爆香蒜末', '热锅加油，蒜末炒至微微金黄。'],
			['大火快炒', '先放菜梗再放菜叶，炒熟加盐。', 2]
		]
	},
	soup: {
		hint: '少盐',
		steps: [
			['处理排骨', '排骨冷水入锅，焯水后冲净。', 5],
			['准备配菜', '玉米切段，胡萝卜切块，姜切片。'],
			['小火慢炖', '排骨加水和姜，煮开后转小火。', 30],
			['加入配菜', '加入玉米和胡萝卜，炖软后调味。', 20]
		]
	},
	rice: {
		hint: '少油',
		steps: [
			['准备虾仁', '虾仁去虾线，擦干后加盐腌制。', 5],
			['滑炒虾仁', '热油炒熟虾仁后盛出。', 2],
			['炒散米饭', '米饭入锅，用锅铲轻轻压散。', 3],
			['翻匀调味', '放回虾仁翻匀，加盐调味出锅。']
		]
	}
}

export function recipeSteps(dish: Dish): RecipeStep[] {
	return dish.steps ?? (recipes[dish.id]?.steps ?? []).map(([title,text,minutes],i) => ({
		title, text, minutes: minutes ?? 0, photo: dish.id === 'wings' ? kitchenArt + 'step' + i + '.jpg' : ''
	}))
}

export function recipePhotos(dish: Dish) {
	if (dish.photos) return dish.photos
	if (!dish.photo) return []
	if (!recipes[dish.id] || !dish.photo.startsWith(artwork + 'life/')) return [dish.photo]
	if (dish.id !== 'wings') return [kitchenArt + dish.id + '.jpg']
	const keys = ['cover', 'closeup', 'table']
	return keys.map(key => '/subpackages/kitchen/static/' + key + '.jpg')
}
