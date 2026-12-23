import { createReadStream } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { PoolClient } from 'pg'
import { db } from '../../db.ts'
import { logger } from '../../logger.ts'
import { config } from '../../config.ts'
import type { Image } from './keys.ts'
import { budget, capacity, checkPrivacy, fingerprint, objectKey, remote, syncEnabled, tieredEnabled, type ObjectStore } from './r2.ts'
import { ImageError } from './process.ts'

// A session lock serializes capacity checks, writes and erasure without
// keeping a transaction open during network I/O. Never block an OSS upload.
export async function withWriter<T>(work: (client: PoolClient) => Promise<T>) {
	const client = await db.connect()
	let broken = false
	try {
		const { rows } = await client.query('SELECT pg_try_advisory_lock(830228) AS locked')
		if (!rows[0].locked) throw new Error('busy')
		try { return await work(client) }
		finally {
			try { await client.query('SELECT pg_advisory_unlock(830228)') }
			catch { broken = true }
		}
	} finally { client.release(broken) }
}

type Job = { id: string; bytes: number; destination: string; attempts: number }
type Source = Pick<Image, 'id' | 'bytes'>
type SaveSource = (source: Source, path: string) => Promise<void>

export async function copyVerified(store: ObjectStore, key: string, job: Source, download: SaveSource) {
	const folder = await mkdtemp(join(tmpdir(), 'hako-mirror-'))
	const file = join(folder, 'original')
	try {
		await download(job, file)
		const local = await fingerprint(createReadStream(file), job.bytes)
		await store.put(key, file, job.bytes)
		const copy = await fingerprint(await store.get(key, 240000), job.bytes)
		if (copy.checksum !== local.checksum) throw new Error('integrity')
		return copy.checksum
	} finally {
		await rm(folder, { recursive: true, force: true })
	}
}

export const telemetry = {
	privacy: 'unknown', checked: 0, usage: null as Awaited<ReturnType<typeof capacity>> | null,
	fallbacks: 0, lastFallback: 0, copying: 0
}

export async function inspectCapacity() {
	try {
		telemetry.usage = await capacity()
		return telemetry.usage
	} catch {
		telemetry.usage = null
		throw new Error('quota')
	}
}

export async function verifyAccess(store: ObjectStore) {
	try {
		await checkPrivacy(store)
		telemetry.privacy = 'blocked'
	} catch (err) {
		const message = err instanceof Error ? err.message : ''
		telemetry.privacy = message === 'privacy' ? 'unsafe' :
			message === 'public_unavailable' ? 'public_unavailable' : message === 'cleanup' ? 'cleanup' : 'unknown'
		throw new Error('privacy')
	} finally { telemetry.checked = Date.now() }
}

type Transfer = {
	store: ObjectStore
	download: SaveSource
	usage: () => Promise<{used: number}>
	guard: (store: ObjectStore) => Promise<void>
}

export async function runNext({ store, download, usage, guard }: Transfer) {
	return withWriter(async client => {
		const { rows: [job] } = await client.query<Job>(`
			SELECT i.id,i.bytes,m.destination,m.attempts
			FROM record_mirrors m JOIN images i ON i.id=m.image_id
			JOIN families f ON f.id=i.space_id
			WHERE i.purpose='record' AND i.visibility='private' AND i.state='ready'
				AND f.archived_at IS NULL AND m.verified_at IS NULL AND m.retry_at<=now()
			ORDER BY m.retry_at LIMIT 1`)
		if (!job) return
		let failure = 'destination'
		try {
			const key = objectKey(job.destination, job.id)
			failure = 'quota'
			const { used } = await usage()
			failure = 'capacity'
			if (!Number.isSafeInteger(used) || used < 0 || used + job.bytes >= budget.stop) throw new Error('capacity')
			telemetry.copying = job.bytes
			failure = 'privacy'
			await guard(store)
			failure = 'transfer'
			const active = await client.query(`UPDATE record_mirrors m SET attempts=attempts+1
				FROM images i JOIN families f ON f.id=i.space_id WHERE i.id=m.image_id AND i.id=$1
				AND i.state='ready' AND f.archived_at IS NULL`, [job.id])
			if (!active.rowCount) return
			const checksum = await copyVerified(store, key, job, download)
			await client.query(`UPDATE record_mirrors SET verified_at=now(),checksum=$2,failure=NULL,retry_at=now()
				WHERE image_id=$1`, [job.id, checksum])
			telemetry.usage = null
			return 'verified'
		} catch (err) {
			if (err instanceof Error && ['integrity','size_mismatch'].includes(err.message)) failure = 'integrity'
			const seconds = failure === 'transfer' ? Math.min(3600, 60 * 2 ** Math.min(6, job.attempts)) : 900
			await client.query(`UPDATE record_mirrors SET failure=$2,retry_at=now()+$3*interval '1 second'
				WHERE image_id=$1`, [job.id, failure, seconds])
			return failure
		} finally { telemetry.copying = 0 }
	})
}

type Release = (id: string) => Promise<void>
type Retained = Job & { checksum: string; claimed: boolean }

function damaged(err: unknown) {
	return err instanceof Error && (err.name === 'NoSuchKey' || ['integrity', 'size_mismatch'].includes(err.message))
}

// A durable claim separates a failed check (OSS definitely still present) from
// an interrupted DELETE (OSS may already be gone). Never overwrite the latter's R2 object.
export async function releaseNext({ store, guard, usage }: Omit<Transfer, 'download'>, remove: Release) {
	if (!tieredEnabled) return
	return withWriter(async client => {
		const { rows: [job] } = await client.query<Retained>(`
			SELECT i.id,i.bytes,m.destination,m.checksum,m.release_started_at IS NOT NULL AS claimed
			FROM record_mirrors m JOIN images i ON i.id=m.image_id JOIN families f ON f.id=i.space_id
			WHERE m.tiered AND m.oss_released_at IS NULL AND m.retry_at<=now()
				AND m.verified_at<=now()-interval '168 hours' AND m.attempts>0
				AND i.state='ready' AND i.purpose='record' AND i.visibility='private' AND f.archived_at IS NULL
			ORDER BY m.verified_at LIMIT 1`)
		if (!job) return
		let failure = 'destination'
		try {
			const key = objectKey(job.destination, job.id)
			failure = 'quota'
			const { used } = await usage()
			if (!Number.isSafeInteger(used) || used < 0) throw new Error('quota')
			failure = 'capacity'
			if (used >= budget.stop) throw new Error('capacity')
			failure = 'privacy'
			await guard(store)
			failure = 'recheck'
			const copy = await fingerprint(await store.get(key, 240000), job.bytes)
			if (copy.checksum !== job.checksum) throw new Error('integrity')
			const claim = await client.query(`UPDATE record_mirrors m
				SET release_started_at=coalesce(release_started_at,now())
				FROM images i JOIN families f ON f.id=i.space_id
				WHERE m.image_id=$1 AND m.image_id=i.id AND m.checksum=$2 AND m.destination=$3
					AND m.tiered AND m.verified_at<=now()-interval '168 hours' AND m.oss_released_at IS NULL
					AND i.state='ready' AND i.purpose='record' AND i.visibility='private' AND f.archived_at IS NULL`,
			[job.id, job.checksum, job.destination])
			if (!claim.rowCount) return
			failure = 'release'
			await remove(job.id)
			await client.query('UPDATE record_mirrors SET oss_released_at=now(),failure=NULL WHERE image_id=$1', [job.id])
			return 'released'
		} catch (err) {
			if (failure === 'recheck' && damaged(err) && !job.claimed) {
				await client.query(`UPDATE record_mirrors SET verified_at=NULL,checksum=NULL,failure='integrity',retry_at=now()
					WHERE image_id=$1 AND checksum=$2 AND release_started_at IS NULL`, [job.id, job.checksum])
				return 'integrity'
			}
			await client.query(`UPDATE record_mirrors SET failure=$2,retry_at=now()+interval '15 minutes'
				WHERE image_id=$1 AND checksum=$3 AND oss_released_at IS NULL`, [job.id, failure, job.checksum])
			return failure
		}
	})
}

export function startMirrors(download: SaveSource, remove: Release) {
	if (!syncEnabled || !remote) return
	const transfer = { download, store: remote, usage: inspectCapacity, guard: verifyAccess }
	let current: Promise<void> | undefined
	let releaseFirst = false
	async function tick() {
		releaseFirst = !releaseFirst
		if (releaseFirst && await releaseNext(transfer, remove)) return
		if (!await runNext(transfer) && !releaseFirst) await releaseNext(transfer, remove)
	}
	const timer = setInterval(() => {
		if (current) return
		current = tick().catch(err => {
			if (err.message !== 'busy') logger.warn('Record mirror worker unavailable')
		}).finally(() => { current = undefined })
	}, 15000)
	timer.unref()
	return async () => { clearInterval(timer); await current }
}

export async function readWithFallback(image: Image, oss: (image: Image) => Promise<Buffer>, store = remote) {
	if (image.purpose !== 'record' || image.state !== 'ready') return oss(image)
	const { rows: [row] } = await db.query(`SELECT destination,checksum,failure,
		release_started_at IS NOT NULL AS claimed, oss_released_at IS NOT NULL AS released
		FROM record_mirrors WHERE image_id=$1 AND verified_at IS NOT NULL`, [image.id])
	if (!row) return oss(image)
	const unavailable = () => new ImageError(503, 'original_unavailable')
	if (!store || !config.R2_PRIVATE_CONFIRMED) {
		if (row.released) throw unavailable()
		return oss(image)
	}
	const read = async (timeout: number) => {
		const key = objectKey(row.destination, image.id)
		const copy = await fingerprint(await store.get(key, timeout), image.bytes, true)
		if (copy.checksum !== row.checksum || !copy.data) throw new Error('integrity')
		return copy.data
	}
	let data: Buffer
	try {
		data = await read(row.claimed ? 12000 : 4500)
	} catch (err) {
		if (row.claimed) {
			// A lost DELETE response leaves a claim without a final timestamp.
			// Retry the authoritative object, never rebuild it from a preview.
			try { data = await read(15000) }
			catch {
				if (row.released) {
					await db.query("UPDATE record_mirrors SET failure='unavailable' WHERE image_id=$1", [image.id])
					throw unavailable()
				}
				try { return await fallback() } catch { throw unavailable() }
			}
		} else {
			if (damaged(err)) {
				await db.query(`UPDATE record_mirrors SET verified_at=NULL,checksum=NULL,failure='integrity',retry_at=now()
					WHERE image_id=$1 AND checksum=$2 AND release_started_at IS NULL`, [image.id, row.checksum])
			}
			return fallback()
		}
	}
	if (row.failure === 'unavailable') {
		await db.query("UPDATE record_mirrors SET failure=NULL WHERE image_id=$1 AND failure='unavailable'", [image.id])
	}
	return data

	async function fallback() {
		const original = await oss(image)
		telemetry.fallbacks++
		telemetry.lastFallback = Date.now()
		return original
	}
}

export async function eraseMirror(id: string, store = remote) {
	const { rows: [row] } = await db.query('SELECT destination FROM record_mirrors WHERE image_id=$1', [id])
	if (!row) return
	await withWriter(async client => {
		const { rows: [current] } = await client.query('SELECT attempts FROM record_mirrors WHERE image_id=$1', [id])
		if (current?.attempts) {
			if (!store) throw new Error('mirror_cleanup_pending')
			try { await store.remove(objectKey(row.destination, id)) }
			catch { throw new Error('mirror_cleanup_pending') }
		}
		await client.query('DELETE FROM record_mirrors WHERE image_id=$1', [id])
		telemetry.usage = null
	})
}
