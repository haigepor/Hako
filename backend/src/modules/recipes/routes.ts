import type { FastifyInstance } from 'fastify'
import { BusinessError } from '../../errors.ts'
import { recipe, recipes, recommendations } from './source.ts'
import { collections, house, summaries } from './house.ts'
import { canonical, categories, features, groups, recipeIdPattern } from './model.ts'
import { douguoDetail, douguoList, ingredients } from './douguo.ts'
import { recordPopularSearch } from './warmup.ts'
import { fallbackRecipes, localSearch } from './fallback.ts'

const common = { tags: ['菜谱'], security: [{ bearerAuth: [] }] }
const topics = Object.entries(groups).map(([id,name]) => ({ id, name }))
const shortcuts = topics.filter(t => Object.hasOwn(features,t.id))
const cuisine = Object.entries(categories).map(([id,name]) => ({ id, name }))
const upstream: Record<string, string> = {
	...categories, ...ingredients,
	quick: '快手菜', slow: '炖菜', egg: '鸡蛋', meat: '肉类', vegetable: '素菜', aquatic: '海鲜',
	soup: '汤'
}
const querystring = {
	type: 'object', additionalProperties: false,
	properties: {
		q: { type: 'string', maxLength: 60, pattern: '^[^\\x00-\\x1f]+$' },
		category: { anyOf: [{ type: 'string', pattern: '^[0-9]{1,16}$' },
			{ type: 'string', enum: ['house','featured', ...Object.keys(groups), ...Object.keys(ingredients)] }] },
		page: { type: 'string', pattern: '^[1-9][0-9]{0,3}$' },
		mode: { type: 'string', enum: ['backup','live'] }
	}
}
type Query = { q?: string; category?: string; page?: string; mode?: 'backup' | 'live' }
const pageSize = 12

export async function recipeRoutes(app: FastifyInstance) {
	app.addHook('onError', async (_req, reply, error) => {
		if (error.message === 'recipes_rate_limited') reply.header('retry-after', '10')
	})
	app.get('/categories', {
		schema: { ...common, summary: '菜谱分类' }
	}, async () => {
		// 分类页只列出 Hako 可查询的入口，避免上游栏目改名导致部分食材消失。
		const foods = Object.entries(ingredients).map(([id,name]) => ({ id,name }))
		return [{ name: '分类', groups: [
			{ name: '按菜品', items: cuisine },
			{ name: '按食材', items: foods }
		] }]
	})

	app.get<{ Querystring: Query }>('/', {
		prefixTrailingSlash: 'no-slash', schema: { ...common, summary: '实时精选、分类和菜谱搜索', querystring }
	}, async req => {
		const { category, mode } = req.query
		const q = req.query.q?.trim() ?? ''
		const page = Number(req.query.page ?? 1)
		if (category ? req.query.q !== undefined : !q || /[\\/]|^\.{1,2}$/.test(q)) throw new BusinessError(400, 'invalid_request')
		const filter = category ? { category } : { q }
		// 已有双人份菜谱和旧的数字分类链接继续按原约定工作。
		if (category === 'house' || category && /^\d+$/.test(category)) {
			const all = category === 'house' ? summaries(house) : await recipes(category)
			const end = page * pageSize
			return {
				...(category === 'house' && page === 1 ? { recommended: recommendations() } : {}),
				items: all.slice(end - pageSize,end),
				categories: category === 'house' ? collections.map(({id,name}) => ({id,name})) : [],
				next: end < all.length ? { ...filter, page: page + 1 } : null
			}
		}

		const home = category === 'featured'
		const related = home ? shortcuts : q ? topics.filter(t => canonical(t.name).includes(canonical(q))) : []
		const keyword = category ? upstream[category] : q
		if (mode !== 'backup' && (home || keyword)) {
			try {
				const { data, cached } = await douguoList(keyword ?? '', page)
				const items = data.items
				if (q && page === 1 && items.some(item => item.name === q)) recordPopularSearch(q)
				return {
					source: cached ? 'cached' : 'douguo', categories: related, items,
					...(home && page === 1 ? { recommended: { source: 'catalog', items: items.slice(0,5) } } : {}),
					next: data.more ? { ...filter, page: page + 1, mode: 'live' } : null
				}
			} catch (err) {
				// 已在看豆果时，翻页失败只重试本页，不混入备用第 1 页。
				if (!(err instanceof BusinessError) || mode === 'live') throw err
				req.log.info({ reason: err.message }, 'Recipe list using backup')
			}
		}
		// 首次降级从开放数据第一页开始。之后沿同一数据源翻页，不把站点偏移量当成本地页码。
		const localPage = mode ? page : 1
		const food = category && Object.hasOwn(ingredients,category) ? keyword : ''
		const all = await localSearch(food || q, home || food ? undefined : category)
		const end = localPage * pageSize
		const day = Math.floor((Date.now() + 8 * 3600000) / 86400000)
		const pool = all.filter(item => item.cover && item.minutes <= 60)
		const start = day % Math.max(pool.length,1)
		return {
			source: 'backup', items: all.slice(end - pageSize,end), categories: related,
			...(home && page === 1 ? { recommended: { source: 'catalog', items: [...pool.slice(start), ...pool.slice(0,start)].slice(0,5) } } : {}),
			next: end < all.length ? { ...filter, page: localPage + 1, mode: 'backup' } : null
		}
	})

	app.get<{ Params: { id: string } }>('/:id', {
		schema: { ...common, summary: '菜谱详情',
			params: { type: 'object', required: ['id'], properties: { id: { type:'string', pattern: recipeIdPattern } } } }
	}, async req => {
		const { id } = req.params
		if (/^\d+$/.test(id)) return recipe(id)
		if (id.startsWith('dg-')) {
			const result = await douguoDetail(id.slice(3))
			return { ...result.data, source: result.cached ? 'cached' : 'douguo' }
		}
		if (id.startsWith('vc-')) {
			const item = (await fallbackRecipes()).find(row => row.id === id)
			if (!item) throw new BusinessError(404, 'recipe_not_found')
			return { ...item.content, grade: '', sourceUrl: '', source: 'backup' }
		}
		const entry = house.find(row => row.id === id)
		if (!entry) throw new BusinessError(404, 'recipe_not_found')
		return entry
	})
}
