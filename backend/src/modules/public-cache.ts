import { createHash } from 'node:crypto'
import type { z } from 'zod'
import { Redis } from 'ioredis'
import { config } from '../config.ts'
import { logger } from '../logger.ts'

const endpoint = config.HAKO_RECIPE_REDIS
export function redisAvailable() {
	return !!endpoint && Date.now() >= retryAt
}

// 套接字用于同机部署；数字端口只连接本机 SSH 转发。不排队重放超时的写入。
let client: Redis | undefined
let retryAt = 0
function unavailable() {
	if (Date.now() < retryAt) return
	retryAt = Date.now() + 30000
	logger.warn('Hako Redis unavailable; using local cache for 30 seconds')
}

export async function withRedis<T>(command: (redis: Redis) => Promise<T>) {
	if (!endpoint || Date.now() < retryAt) return
	if (!client || client.status === 'end') {
		client = new Redis({
			...(typeof endpoint === 'number' ? { host: '127.0.0.1', port: endpoint } : { path: endpoint }),
			connectTimeout: 250, commandTimeout: 250, retryStrategy: () => null,
			enableReadyCheck: false, disableClientInfo: true, maintNotifications: 'disabled',
			maxRetriesPerRequest: 0
		})
		client.on('error', unavailable)
	}
	try {
		return await command(client)
	} catch {
		unavailable()
		closeRedis()
	}
}

// 仅供经过筛选的公开数据使用。不同筛选条件独立，失败、空结果不写入。
export function publicLookup<T>(name: string, schema: z.ZodType<T>, ttl: number, useful: (data: T) => boolean) {
	const pending = new Map<string, Promise<T>>()
	return async (params: unknown[], load: () => Promise<T>): Promise<T> => {
		if (!config.HAKO_PUBLIC_CACHE || !redisAvailable()) return load()
		const key = 'hako:public:v1:' + name + ':' + createHash('blake2s256').update(JSON.stringify(params)).digest('hex')
		const current = pending.get(key)
		if (current) return current
		async function read() {
			const raw = await withRedis(redis => redis.get(key))
			if (raw) {
				try {
					return schema.parse(JSON.parse(raw))
				} catch {
					logger.warn('Invalid public cache entry; fetching upstream')
				}
			}
			const value = await load()
			if (useful(value)) {
				const encoded = JSON.stringify(value)
				if (Buffer.byteLength(encoded) <= 256 * 1024) await withRedis(redis => redis.set(key, encoded, 'PX', ttl))
			}
			return value
		}
		const job = read().finally(() => pending.delete(key))
		pending.set(key, job)
		return job
	}
}

export function closeRedis() {
	client?.disconnect()
	client = undefined
}
