export const recipeIdPattern = '^(?:(?:dg-)?[0-9]{1,16}|hako-[a-z]{1,20}|vc-[a-z0-9_-]{1,76})$'

export type CatalogEntry = {
	id: string
	name: string
	author: string
	minutes: number
	difficulty: number
	servings: number
	category: string
	cover: string
	overview: string
	summary: string
	tags: string[]
	tip: string
	materials: { name: string; unit: string; scalable?: boolean; optional?: boolean }[]
	steps: { title: string; desc: string; img: string; seconds: number; note?: string }[]
}

export const categories = {
	meat: '荤菜', vegetable: '素菜', aquatic: '水产', staple: '主食', soup: '汤粥',
	breakfast: '早餐', dessert: '甜品', drink: '饮品', condiment: '酱料', prepared: '半成品'
}
export const features = { quick: '15 分钟快手菜', slow: '慢炖焖煮', egg: '鸡蛋料理' }
export const groups = { ...features, ...categories }

export function displayName(name: string) {
	return name.trim().replace(/的做法$/, '').replace(/\s+\([a-z ]+\)$/i, '')
}

// 食材别名、菜名别称和去重使用相同的归一化规则；保留做法差异（如微波炉鸡蛋羹）。
export function canonical(name: string) {
	return displayName(name).normalize('NFKC').toLowerCase().replace(/[\s·、，,]+/g, '')
		.replaceAll('西红柿', '番茄').replaceAll('番茄炒鸡蛋', '番茄炒蛋')
		.replaceAll('鸡蛋炒番茄', '番茄炒蛋').replaceAll('番茄鸡蛋', '番茄蛋')
		.replaceAll('炒鸡蛋', '炒蛋').replaceAll('马铃薯', '土豆').replaceAll('洋芋', '土豆')
		.replaceAll('西兰花', '西蓝花').replaceAll('花椰菜', '菜花').replaceAll('包心菜', '包菜')
		.replaceAll('卷心菜', '包菜').replaceAll('圆白菜', '包菜').replaceAll('洋白菜', '包菜')
		.replaceAll('鸡翅中', '鸡翅').replaceAll('鸡中翅', '鸡翅').replaceAll('牛油菓', '牛油果')
		.replaceAll('凤梨', '菠萝').replaceAll('香芫荽', '香菜').replaceAll('芫荽', '香菜')
		.replaceAll('生粉', '淀粉').replaceAll('食用盐', '盐').replaceAll('食盐', '盐')
}

export function indexEntry(content: CatalogEntry, rank: number) {
	const { id, name, materials, minutes, category, tags } = content
	const topics = [category]
	if (minutes > 0 && minutes <= 15) topics.push('quick')
	if (minutes >= 30 && /炖|焖|煲|红烧|卤|汤/.test(name + tags.join(''))) topics.push('slow')
	if (materials.some(m => m.name.includes('鸡蛋'))) topics.push('egg')
	const searchText = [...materials.map(m => m.name), ...tags].map(canonical).join('|')
	return { id, canonicalName: canonical(name), searchText, topics, rank, content }
}
