import { setTimeout as delay } from 'node:timers/promises'
import { config } from '../../config.ts'
import { BusinessError } from '../../errors.ts'
import { logger } from '../../logger.ts'
import { redisAvailable, withRedis } from '../public-cache.ts'
import { ingredients, warmRecipePage } from './douguo.ts'
import type { ListRoute } from './list-snapshot.ts'

const minute = 60000
const topics = ['', '快手菜', '鸡蛋', '炖菜', ingredients.wings, ingredients.beef, '可乐鸡翅', '番茄炒蛋', '红烧肉']
const counts = new Map<string, number>()
let resetAt = 0

// 仅统计已命中公开菜名的首页搜索，不记录用户、搜索历史或自由输入。
export function recordPopularSearch(term: string) {
	if (!config.HAKO_RECIPE_WARMUP || topics.includes(term)) return
	if (Date.now() >= resetAt) {
		counts.clear()
		resetAt = Date.now() + 24 * 60 * minute
	}
	if (counts.size < 100 || counts.has(term)) counts.set(term, (counts.get(term) ?? 0) + 1)
}

export function popularTopics(frequencies: ReadonlyMap<string, number>) {
	const popular = [...frequencies].filter(([, count]) => count >= 3)
		.sort((a, b) => b[1] - a[1]).slice(0, 3)
	return [...new Set([...topics, ...popular.map(([term]) => term)])]
}

type Task = { term: string; page: number; route?: ListRoute; retried?: boolean }
async function warm(signal: AbortSignal) {
	if (!redisAvailable()) return
	const lease = await withRedis(redis => redis.set('hako:recipes:v1:warm', '1', 'PX', 5 * minute, 'NX'))
	if (!lease) return
	const queue: Task[] = popularTopics(Date.now() < resetAt ? counts : new Map()).map(term => ({ term, page: 1 }))
	const end = Date.now() + 4 * minute
	let attempts = 0, reused = 0, fetched = 0, next = 0
	while (queue.length && redisAvailable() && !signal.aborted && attempts < 40) {
		if (next > Date.now()) await delay(next - Date.now(), undefined, { signal })
		if (Date.now() >= end || signal.aborted) break
		const task = queue.shift()!
		try {
			const result = await warmRecipePage(task.term, task.page, task.route)
			if (result?.reused) reused++
			else {
				attempts++
				next = Date.now() + 5000
			}
			if (!result) {
				if (!task.retried) queue.push({ ...task, retried: true })
				continue
			}
			if (!result.reused) fetched++
			if (result.more && task.page < 3) {
				queue.push({ term: task.term, page: task.page + 1, route: result.route })
			}
		} catch (err) {
			attempts++
			next = Date.now() + 5000
			if (err instanceof BusinessError && err.statusCode === 503) break
			if (!task.retried && !(err instanceof BusinessError && err.statusCode === 404)) {
				queue.push({ ...task, retried: true })
			}
		}
	}
	logger.info({ fetched, reused, attempts, remaining: queue.length }, 'Recipe warmup finished')
}

export function startRecipeWarmup() {
	const controller = new AbortController()
	const { signal } = controller
	async function run() {
		if (!config.HAKO_RECIPE_WARMUP || !config.HAKO_RECIPE_REDIS) return
		await delay(5000, undefined, { signal })
		while (!signal.aborted) {
			await warm(signal)
			await delay(10 * minute, undefined, { signal })
		}
	}
	const running = run().catch(() => {
		if (!signal.aborted) logger.warn('Recipe warmup stopped unexpectedly')
	})
	return async () => {
		controller.abort()
		await running
	}
}
