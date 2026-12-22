import { kitchenArt } from '@/utils/artwork'
export const fixed = [{ name: '全部', icon: 'all' }, { name: '常点', icon: 'frequent' }]

export const foodIcons = [
	['meat','鸡腿'], ['vegetable','青菜'], ['soup','汤羹'], ['rice','米饭'],
	['tomato','番茄'], ['egg','鸡蛋'], ['corn','玉米'], ['shrimp','虾仁'],
	['noodles','面条'], ['cake','蛋糕'], ['tea','奶茶'], ['berry','草莓'],
	['fish','鱼'], ['carrot','胡萝卜'], ['mushroom','香菇'], ['dumpling','面点']
].map(([id,name]) => ({ id,name }))
const illustrations = foodIcons.map(item => item.id)

export function menuIllustration(icon: string) {
	if (['frequent', 'meat', 'vegetable', 'soup', 'rice'].includes(icon)) {
		return kitchenArt + 'menu-v1/supper/' + icon + '.webp'
	}
	return categoryImage(icon)
}

export function categoryImage(icon: string) {
	if (icon === 'all' || icon === 'frequent') return ''
	return kitchenArt + 'category-' + (illustrations.includes(icon) ? icon : 'dumpling') + '.png'
}
