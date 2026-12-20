import type { FastifyInstance } from 'fastify'
import { recipeIdPattern } from '../recipes/model.ts'
import { viewerId } from '../auth/http.ts'
import {
	deleteCategory, deleteDish, detail, inKitchen, listCategories, listDishes, saveCategory,
	saveDish, setFavorite, type Filter, type Recipe, type CategoryMerge
} from './catalog.ts'

type Space = { id: string }
type Item = Space & { itemId: string }
type Category = { name: string }
const common = { tags: ['双人厨房'], security: [{ bearerAuth: [] }] }
const uuid = { type: 'string', format: 'uuid', pattern: '^[0-9a-f-]+$' }
function object(properties: Record<string, object>, required = Object.keys(properties)) {
	return { type: 'object', additionalProperties: false, properties, required }
}
function label(maxLength: number) {
	return { type: 'string', maxLength, pattern: '^(?=.*\\S)[^\\x00-\\x1f\\x7f]+$' }
}
const space = object({ id: uuid })
const item = object({ id: uuid, itemId: uuid })
const category = object({ name: label(12) })
const fields = {
	name: label(25), categoryId: uuid,
	minutes: { type: 'integer', minimum: 1, maximum: 1440 },
	difficulty: { type: 'string', enum: ['简单', '适中', '困难'] },
	flavor: { type: 'string', maxLength: 8, pattern: '^[^\\x00-\\x1f\\x7f]*$' },
	hidden: { type: 'boolean' },
	ingredients: {
		type: 'array', maxItems: 60,
		items: object({
			name: label(24), amount: { type: 'number', exclusiveMinimum: 0, maximum: 1000000 }, unit: label(8),
			icon: { type: 'string', pattern: '^[a-z]{1,24}$' }
		}, ['name','amount','unit'])
	},
	coverImageIds: { type: 'array', maxItems: 9, uniqueItems: true, items: uuid },
	steps: {
		type: 'array', maxItems: 30,
		items: object({ text: label(100), imageId: { ...uuid, type: ['string', 'null'] } }, ['text'])
	}
}
const version = { type: 'integer', minimum: 1, maximum: 2147483647 }
const filter = object({
	q: { type: 'string', maxLength: 50, pattern: '^[^\\x00]*$' }, categoryId: uuid,
	view: { type: 'string', enum: ['visible', 'hidden', 'all'] },
	favorite: { type: 'string', enum: ['true', 'false'] },
	limit: { type: 'string', pattern: '^([1-9]|[1-4][0-9]|50)$' },
	offset: { type: 'string', pattern: '^[0-9]{1,7}$' }
}, [])

export async function kitchenRoutes(app: FastifyInstance) {
	app.get<{ Params: Space }>('/categories', {
		schema: { ...common, params: space, summary: '列出厨房分类' }
	}, req => inKitchen(viewerId(req), req.params.id, 'share', listCategories))

	app.post<{ Params: Space; Body: Category }>('/categories', {
		schema: { ...common, params: space, summary: '新增分类', body: category }
	}, async (req, reply) => reply.code(201).send(await inKitchen(viewerId(req), req.params.id, 'update',
		k => saveCategory(k, req.body.name.trim()))))

	app.route<{ Params: Item; Body: Category & { expectedName?: string } }>({
		method: ['PATCH','POST'], url: '/categories/:itemId',
		schema: { ...common, params: item, summary: '重命名分类', body: object({ name:label(12), expectedName:label(12) }, ['name']) },
		handler: req => inKitchen(viewerId(req), req.params.id, 'update', k => saveCategory(k, req.body.name.trim(), req.params.itemId, req.body.expectedName))
	})

	app.delete<{ Params: Item; Querystring:{ expectedName?:string } }>('/categories/:itemId', {
		schema: { ...common, params: item, summary: '删除空分类', querystring: object({ expectedName:label(12) }, []) }
	}, req => inKitchen(viewerId(req), req.params.id, 'update', k => deleteCategory(k, req.params.itemId, req.query.expectedName)))

	app.post<{ Params: Item; Body: CategoryMerge }>('/categories/:itemId/merge', {
		schema: { ...common, params: item, summary: '迁移全部菜品并删除原分类', body: object({
			expectedName:label(12), targetId:uuid, targetName:label(12),
			dishes:{ type:'array', minItems:1, items:object({ id:uuid, version }) }
		}) }
	}, req => inKitchen(viewerId(req), req.params.id, 'update', k =>
		deleteCategory(k, req.params.itemId, req.body.expectedName, req.body)))

	app.get<{ Params: Space; Querystring: Filter }>('/dishes', {
		schema: { ...common, params: space, summary: '按菜名、食材、口味、分类和收藏搜索菜品', querystring: filter }
	}, req => inKitchen(viewerId(req), req.params.id, 'share', k => listDishes(k, req.query)))

	app.post<{ Params: Space; Body: Recipe }>('/dishes', {
		schema: { ...common, params: space, summary: '创建共享菜品', body: object({
			...fields, sourceRecipeId: { type: 'string', pattern: recipeIdPattern }
		}, ['name', 'categoryId']) }
	}, async (req, reply) => reply.code(201).send(await inKitchen(viewerId(req), req.params.id, 'update',
		k => saveDish(k, req.body))))

	app.get<{ Params: Item }>('/dishes/:itemId', {
		schema: { ...common, params: item, summary: '菜品详情、轮播图及步骤图' }
	}, req => inKitchen(viewerId(req), req.params.id, 'share', k => detail(k, req.params.itemId)))

	app.route<{ Params: Item; Body: Partial<Recipe> & { version: number } }>({
		method: ['PATCH','POST'], url: '/dishes/:itemId',
		schema: {
			...common, params: item, summary: '按版本修改菜品、换图或隐藏',
			body: { ...object({ ...fields, version }, ['version']), minProperties: 2 }
		},
		handler: req => inKitchen(viewerId(req), req.params.id, 'update', k => saveDish(k, req.body, req.params.itemId))
	})

	app.delete<{ Params: Item; Querystring: { version: string } }>('/dishes/:itemId', {
		schema: {
			...common, params: item, summary: '按版本删除菜品并释放关联图片',
			querystring: object({ version: { type: 'string', pattern: '^[1-9][0-9]{0,9}$' } })
		}
	}, req => inKitchen(viewerId(req), req.params.id, 'update',
		k => deleteDish(k, req.params.itemId, Number(req.query.version))))

	app.put<{ Params: Item; Body: { favorite: boolean } }>('/dishes/:itemId/favorite', {
		schema: { ...common, params: item, summary: '设置本人的收藏状态', body: object({ favorite: { type: 'boolean' } }) }
	}, req => inKitchen(viewerId(req), req.params.id, 'update', k => setFavorite(k, req.params.itemId, req.body.favorite)))
}
