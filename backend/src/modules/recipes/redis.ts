import { createHash } from 'node:crypto'
import { withRedis } from '../public-cache.ts'
import { z } from 'zod'
import { config } from '../../config.ts'
import { logger } from '../../logger.ts'
import { maxAge, type SharedCache } from './cache.ts'
import { photoUrl, recipePage } from './list-snapshot.ts'

const endpoint = config.HAKO_RECIPE_REDIS
const image = photoUrl.or(z.literal(''))
const recipeDetail = z.object({
	id: z.string().regex(/^dg-\d{1,16}$/), name: z.string().min(1), cover: image, author: z.string(),
	sourceUrl: z.string().regex(/^https:\/\/(?:www|m)\.douguo\.com\/cookbook\/\d{1,16}\.html$/),
	grade: z.string(), tip: z.string(),
	materials: z.array(z.object({ name: z.string().min(1), unit: z.string() })).min(1),
	steps: z.array(z.object({ title: z.string(), desc: z.string().min(1), img: image })).min(1)
})

function shared<T>(kind: 'list' | 'detail', schema: z.ZodType<T>): SharedCache<T> | undefined {
	if (!endpoint) return
	const saved = z.object({ time: z.int().positive(), data: schema })
	// 不在 Redis 键中保存用户输入。键还区分站点、页码和缓存结构版本。
	const key = (id: string) => 'hako:recipes:v1:' + kind + ':' +
		(kind === 'list' ? createHash('blake2s256').update(id).digest('hex') : id)
	return {
		async get(id) {
			const raw = await withRedis(redis => redis.get(key(id)))
			if (!raw) return
			try {
				return saved.parse(JSON.parse(raw))
			} catch {
				logger.warn('Invalid recipe cache entry; fetching upstream')
			}
		},
		async set(id, value) {
			const ttl = maxAge - (Date.now() - value.time)
			if (ttl <= 0) return
			const raw = JSON.stringify(value)
			if (Buffer.byteLength(raw) <= 256 * 1024) await withRedis(redis => redis.set(key(id), raw, 'PX', ttl))
		},
		async remove(id) {
			await withRedis(redis => redis.del(key(id)))
		}
	}
}

export const sharedLists = shared('list', recipePage)
export const sharedDetails = shared('detail', recipeDetail)
