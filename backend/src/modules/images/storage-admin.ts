import { createServer } from 'node:http'
import { once } from 'node:events'
import { chmod, mkdtemp, open, rm, lstat, unlink } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomBytes, randomUUID } from 'node:crypto'
import { db } from '../../db.ts'
import { config } from '../../config.ts'
import { budget, remote, syncEnabled, tieredEnabled, fingerprint, type ObjectStore } from './r2.ts'
import { inspectCapacity, telemetry, verifyAccess, withWriter } from './mirrors.ts'
import { ossDiagnostics } from './storage.ts'

type Measurement = { uploadMs: number; downloadMs: number; bytes: number }
type Probe = { provider: 'oss' | 'r2'; at: number; size: number; result?: Measurement; error?: string }
const probes: Partial<Record<Probe['provider'], Probe>> = {}
let running: Promise<void> | undefined
let nextProbe = 0
let nextCheck = 0

export async function benchmark(store: ObjectStore, size: number): Promise<Measurement> {
	const dir = await mkdtemp(join(tmpdir(), 'hako-diagnostic-'))
	const file = join(dir, 'sample')
	const key = 'private/diagnostics/speedtest/' + randomUUID()
	const bytes = size * 1024 ** 2
	try {
		const out = await open(file, 'wx', 0o600)
		try {
			for (let i = 0; i < size; i++) await out.writeFile(randomBytes(1024 ** 2))
		} finally { await out.close() }
		const source = await fingerprint(createReadStream(file), bytes)
		const start = performance.now()
		try {
			await store.put(key, file, bytes)
			const uploaded = performance.now()
			const copy = await fingerprint(await store.get(key, 240000), bytes)
			if (copy.checksum !== source.checksum) throw new Error('integrity')
			return { bytes, uploadMs: uploaded - start, downloadMs: performance.now() - uploaded }
		} finally {
			try { await store.remove(key) } catch { throw new Error('cleanup') }
		}
	} finally { await rm(dir, { recursive: true, force: true }) }
}

async function measure(probe: Probe) {
	try {
		if (probe.provider === 'oss') probe.result = await benchmark(await ossDiagnostics(), probe.size)
		else if (remote) {
			await withWriter(async () => {
				if ((await inspectCapacity()).used + probe.size * 1024 ** 2 >= budget.stop) throw new Error('capacity')
				probe.result = await benchmark(remote!, probe.size)
			})
		}
	} catch (err) {
		const reason = err instanceof Error ? err.message : ''
		probe.error = ['integrity','cleanup','capacity','quota','busy'].includes(reason) ? reason : 'transfer'
	}
}

export async function overview() {
	const { rows: [media] } = await db.query(`SELECT
		count(*) FILTER (WHERE mime LIKE 'image/%')::int photos,
		count(*) FILTER (WHERE mime LIKE 'video/%')::int videos,
		coalesce(sum(bytes),0)::float8 originals,
		coalesce(sum(bytes) FILTER (WHERE oss_released_at IS NULL),0)::float8 retained,
		coalesce(sum(bytes) FILTER (WHERE oss_released_at IS NOT NULL),0)::float8 saved,
		count(oss_released_at)::int released,
		count(*) FILTER (WHERE tiered AND verified_at IS NOT NULL AND oss_released_at IS NULL)::int protected,
		coalesce(sum(bytes) FILTER (WHERE tiered AND verified_at IS NOT NULL AND oss_released_at IS NULL),0)::float8 protected_bytes,
		min(verified_at + interval '168 hours') FILTER (WHERE tiered AND oss_released_at IS NULL) AS next_release,
		count(*) FILTER (WHERE failure='unavailable')::int unavailable,
		coalesce(sum(main_bytes + thumb_bytes),0)::float8 variants,
		coalesce(sum(bytes) FILTER (WHERE verified_at IS NOT NULL),0)::float8 mirrored,
		count(verified_at)::int verified,
		count(*) FILTER (WHERE m.image_id IS NOT NULL AND verified_at IS NULL AND failure IS NULL)::int queued,
		count(failure) FILTER (WHERE oss_released_at IS NULL)::int failed,
		min(retry_at) FILTER (WHERE failure IS NOT NULL AND oss_released_at IS NULL) AS retry
		FROM images i LEFT JOIN record_mirrors m ON i.id=m.image_id WHERE i.state='ready' AND purpose='record'`)
	const { rows: failures } = await db.query(`SELECT failure, count(*)::int AS count FROM record_mirrors m
		JOIN images i ON i.id=m.image_id WHERE i.state='ready' AND failure IS NOT NULL GROUP BY failure`)
	const { rows: groups } = await db.query(`WITH records AS (
		SELECT user_id, space_id, bytes FROM images WHERE state='ready' AND purpose='record'
	) SELECT * FROM (SELECT 'user' AS kind,right(user_id,8) AS label,count(*)::int AS files,
		sum(bytes)::float8 AS bytes FROM records GROUP BY user_id ORDER BY bytes DESC LIMIT 10) u
	UNION ALL SELECT * FROM (SELECT 'space',right(space_id::text,8),count(*)::int,
		sum(bytes)::float8 AS bytes FROM records GROUP BY space_id ORDER BY bytes DESC LIMIT 10) s`)
	return { media, groups, failures, budget, ...telemetry, probes, nextProbe, running: !!running,
		oss: config.OSS_ENABLED, configured: !!remote, analytics: !!config.R2_ANALYTICS_TOKEN,
		confirmed: config.R2_PRIVATE_CONFIRMED, enabled: syncEnabled, tiered: tieredEnabled }
}

// Re-read the bucket on the next dashboard visit after a write. Do not count
// access probes or speed tests, and keep media totals available during outages.
let refreshing: Promise<void> | undefined
async function dashboard() {
	if (remote && !running && !telemetry.copying && Date.now() - (telemetry.usage?.at ?? 0) >= 60000) {
		refreshing ??= withWriter(inspectCapacity).then(() => {}, () => {
			// A busy writer owns the inventory; a failed query clears telemetry.usage.
		}).finally(() => { refreshing = undefined })
		await refreshing
	}
	return overview()
}

// A private Unix socket shared only with the management service. No public API,
// no client-supplied object names, URLs, credentials or historical sync endpoint.
export async function listenStorage(socket: string) {
	if (process.platform !== 'win32') {
		const file = await lstat(socket).catch((err: NodeJS.ErrnoException) => {
			if (err.code !== 'ENOENT') throw err
		})
		if (file?.isSocket()) await unlink(socket)
	}
	const server = createServer(async (req, res) => {
		const reply = (status: number, data: object) => {
			res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data))
		}
		try {
			if (req.method === 'GET' && req.url === '/') return reply(200, await dashboard())
			if (req.method !== 'POST') return reply(404, {})
			if (req.url === '/inspect') {
				if (!remote) return reply(409, { error: 'offline' })
				if (Date.now() < nextCheck) return reply(429, {})
				nextCheck = Date.now() + 30000
				await withWriter(async () => {
					// Count objects only after the two access probes have been removed.
					// Each check records its own outcome in the overview, even if the other fails.
					try { await verifyAccess(remote!) } catch { /* reported by telemetry.privacy */ }
					try { await inspectCapacity() } catch { /* reported by telemetry.usage */ }
				})
				return reply(200, await overview())
			}
			if (req.url === '/retry') {
				if (!syncEnabled) return reply(409, { error: 'offline' })
				const { rowCount } = await db.query(`UPDATE record_mirrors SET retry_at=now()
					WHERE image_id IN (SELECT m.image_id FROM record_mirrors m JOIN images i ON i.id=m.image_id
					WHERE i.state='ready' AND m.failure IS NOT NULL AND m.oss_released_at IS NULL AND m.retry_at>now()
						AND (m.verified_at IS NULL OR (m.tiered AND m.verified_at<=now()-interval '168 hours'))
					ORDER BY m.retry_at LIMIT 10)`)
				return reply(200, { count: rowCount })
			}
			const match = /^\/probe\/(oss|r2)\/(1|5|50|200)$/.exec(req.url ?? '')
			if (!match) return reply(404, {})
			const provider = match[1] === 'oss' ? 'oss' : 'r2'
			if (provider === 'oss' ? !config.OSS_ENABLED : !remote) return reply(409, { error: 'offline' })
			if (running || Date.now() < nextProbe) return reply(429, {})
			const probe: Probe = { at: Date.now(), size: Number(match[2]), provider }
			nextProbe = Date.now() + (probe.size >= 50 ? 600000 : 60000)
			probes[provider] = probe
			running = measure(probe).finally(() => { running = undefined })
			return reply(202, { ok: true })
		} catch (err) {
			reply(err instanceof Error && err.message === 'busy' ? 409 : 503, { error: 'unavailable' })
		}
	})
	server.listen(socket)
	await once(server, 'listening')
	if (process.platform !== 'win32') await chmod(socket, 0o600)
	return async () => {
		await new Promise<void>(resolve => server.close(() => resolve()))
		await running
	}
}
