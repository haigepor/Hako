// 私有响应仅存在于当前小程序进程。账号、空间变化和写操作都会切断旧请求的回填。
type Entry = { expires: number; json: string }
const memory = new Map<string, Entry>()
const pending = new Map<string, Promise<unknown>>()
const storage = 'hako:public-lists:v2'
let serial = 0
let bytes = 0

export function readVersion() { return serial }

export function invalidateReads() {
	serial++
	memory.clear()
	pending.clear()
	bytes = 0
	uni.removeStorageSync(storage)
}

export function readLifetime(path: string, guest: boolean) {
	const resource = path.split('?')[0]
	if (/^\/(auth|ai|images|notifications|users\/me)(\/|$)|\/(sync|meal-sync|current|invitations|sessions|devices|download|no-water-image)(\/|$)/.test(resource)) return 0
	if (/\/(ledger|board|trips)(\/|$)/.test(resource)) return 4000
	if (/^\/(ideas|maps|discover|recipes)(\/|$)/.test(resource)) return guest ? 120000 : 30000
	return 12000
}

function store(key: string, entry: Entry) {
	const old = memory.get(key)
	if (old) bytes -= old.json.length
	memory.delete(key)
	memory.set(key, entry)
	bytes += entry.json.length
	for (const [id, row] of memory) {
		if (memory.size <= 60 && bytes <= 2000000) break
		bytes -= row.json.length
		memory.delete(id)
	}
}

// 只落盘匿名的公开目录，不保存搜索词、临时链接或账号数据。
function publicLists(): Record<string, Entry> {
	const rows = uni.getStorageSync(storage)
	if (!rows || typeof rows !== 'object') return {}
	const now = Date.now()
	return Object.fromEntries(Object.entries(rows as Record<string, Entry>)
		.filter(([,r]) => r?.expires > now && typeof r.json === 'string'))
}

export async function cachedRead<T>(key: string, lifetime: number, persistent: boolean,
	fetch: () => Promise<unknown>, parse: (value: unknown) => T): Promise<T> {
	const cached = memory.get(key) ?? (persistent ? publicLists()[key] : undefined)
	if (cached && cached.expires > Date.now()) {
		try {
			const value = parse(JSON.parse(cached.json))
			store(key, cached)
			return value
		} catch {
			// 旧版本结构不再适用，按正常请求重新校验。
			invalidateReads()
		}
	}
	const version = serial
	const running = pending.get(key)
	const task = running ?? fetch()
	if (!running) pending.set(key, task)
	try {
		const raw = await task
		const result = parse(raw)
		if (!running && version === serial) {
			const json = JSON.stringify(raw)
			if (!json || json.length > 350000) return result
			const entry = { json, expires: Date.now() + lifetime }
			store(key, entry)
			if (persistent && json.length < 40000) {
				const recent = Object.entries(publicLists()).slice(-4)
				try { uni.setStorageSync(storage, { ...Object.fromEntries(recent), [key]: entry }) }
				catch { /* 本地额度不足时仍使用内存缓存。 */ }
			}
		}
		return result
	} finally {
		if (pending.get(key) === task) pending.delete(key)
	}
}
