import { BusinessError } from '../../errors.ts'

export const maxAge = 24 * 3600000
export type Cached<T> = { data: T; time: number }
export type SharedCache<T> = {
	get(key: string): Promise<Cached<T> | undefined>
	set(key: string, value: Cached<T>): Promise<void>
	remove(key: string): Promise<void>
}
type Entry<T> = Cached<T> & { retryAt: number; fromFile?: boolean }

// 只缓存解析后的公开菜谱。一次刷新覆盖索引查询、不同站点的请求和解析。
export function recipeCache<T>(limit: number, ttl: number, now = Date.now,
	changed?: (entries: ReadonlyMap<string, Cached<T>>) => void, shared?: SharedCache<T>) {
	const entries = new Map<string, Entry<T>>()
	const lookups = new Map<string, Promise<void>>()
	const jobs = new Map<string, Promise<T>>()
	function insert(key: string, data: T, time: number) {
		entries.delete(key)
		if (entries.size >= limit) entries.delete(entries.keys().next().value!)
		entries.set(key, { data, time, retryAt: 0 })
	}
	function lookup(key: string) {
		const hit = entries.get(key)
		if (hit && now() - hit.time >= maxAge) {
			entries.delete(key)
			return
		}
		return hit
	}
	// 缺页或首次读取磁盘快照时查共享缓存，避免旧快照遮住刚预热的结果。
	async function hydrate(key: string) {
		const prior = lookup(key)
		if (!shared || (prior && !prior.fromFile) || jobs.has(key)) return
		let pending = lookups.get(key)
		if (!pending) {
			pending = shared.get(key).then(value => {
				if (prior) prior.fromFile = false
				if (value) read.restore(key, value)
			}).finally(() => lookups.delete(key))
			lookups.set(key, pending)
		}
		await pending
	}
	async function read(key: string, load: () => Promise<T>) {
		const local = lookup(key)
		if (shared && (!local || local.fromFile)) await hydrate(key)
		const hit = lookup(key)
		if (hit) {
			// 移动到队尾而不改变抓取时间，避免新关键词挤掉频繁查看的页。
			entries.delete(key)
			entries.set(key, hit)
			if (now() - hit.time < ttl) return { data: hit.data, cached: false }
			if (now() < hit.retryAt) return { data: hit.data, cached: true }
		}

		let job = jobs.get(key)
		if (!job) {
			async function refresh() {
				// 旧快照或内存过期时，另一进程可能已经刷新；保留原始抓取时间。
				if (local && shared) {
					const recent = await shared.get(key)
					if (recent && recent.time <= now() && now() - recent.time < ttl) {
						insert(key, recent.data, recent.time)
						changed?.(entries)
						return recent.data
					}
				}
				const data = await load()
				const time = now()
				insert(key, data, time)
				changed?.(entries)
				if (shared) await shared.set(key, { data, time })
				return data
			}
			job = refresh().catch(async err => {
				if (err instanceof BusinessError && err.statusCode === 404) {
					if (entries.delete(key)) changed?.(entries)
					if (hit && shared) await shared.remove(key)
				} else if (hit) hit.retryAt = now() + 30000
				throw err
			}).finally(() => jobs.delete(key))
			jobs.set(key, job)
			// 旧值可用时，后台刷新失败不阻塞本次浏览。
			if (hit) void job.catch(() => {})
		}
		if (hit) return { data: hit.data, cached: true }
		return { data: await job, cached: false }
	}
	read.restore = (key: string, value: Cached<T>, fromFile = false) => {
		const age = now() - value.time
		if (age < 0 || age >= maxAge || (lookup(key)?.time ?? -1) >= value.time) return
		insert(key, value.data, value.time)
		if (fromFile && shared) entries.get(key)!.fromFile = true
	}
	read.pending = (key: string) => jobs.has(key)
	read.hydrate = hydrate
	read.peek = (key: string) => lookup(key)?.data
	return read
}
