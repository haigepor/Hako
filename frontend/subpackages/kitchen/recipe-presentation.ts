import { kitchenArt } from '@/utils/artwork'
import type { Recipe } from './recipes-api'
import type { RecipeStep } from '@/stores/dinner'

export type Material = { name: string; quantity: string; icon?: string }

// 只有自有菜谱约定了两人份；未注明基准的食材保留原文。
export function recipeMaterials(recipe: Recipe, people: number): Material[] {
	return recipe.materials.map(({ name, unit, optional }) => {
		const amount = recipe.own && /^(\d+(?:\.\d+)?)\s*([a-zA-Z\u4e00-\u9fff]+)$/.exec(unit)
		const original = /^(?:[个片块根勺颗粒罐只条瓣]|小勺|大勺|克|毫升|ml|g)$/.test(unit) ? '未注明数量（' + unit + '）' : unit
		const quantity = amount ? Number(amount[1]) * people / 2 + amount[2] : original || '未注明'
		return { name, quantity: quantity + (optional ? ' · 可选' : '') }
	})
}

function illustration(id: string, i: number) {
	if (i >= 4 || !id.startsWith('hako-')) return ''
	const key = id.slice(5)
	if (key === 'wings') return kitchenArt + 'step' + i + '.webp'
	if (['rice','tomato','soup'].includes(key) || (key === 'greens' && i < 3)) {
		return kitchenArt + 'cook-' + key + '-' + i + '.webp'
	}
	return ''
}

export function withIllustrations(steps: RecipeStep[], id?: string): RecipeStep[] {
	if (!id) return steps
	return steps.map((step, i) => step.photo ? step : { ...step, photo: illustration(id, i) })
}

export function illustratedSteps(recipe: Recipe) {
	const steps = recipe.steps.map(({ title, desc, img, minutes, seconds, note }) => {
		// 只有豆果已验证的步骤图尺寸可替换。跟做和放大始终使用原图。
		const thumbnail = recipe.live ? img.replace(/\/600_([a-f0-9]{32}\.jpe?g)$/i, '/260x220_$1') : img
		return { title, text: desc, photo: img, thumbnail: thumbnail === img ? undefined : thumbnail, minutes, seconds, note }
	})
	return withIllustrations(steps, recipe.id)
}
