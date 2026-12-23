import { S3Client, DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3'
import { createReadStream } from 'node:fs'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { config } from '../../config.ts'
import { isVideo, type Image } from './keys.ts'

const { R2_ACCOUNT_ID: account, R2_BUCKET: bucket, R2_ACCESS_KEY_ID: accessKeyId,
	R2_SECRET_ACCESS_KEY: secretAccessKey, R2_ANALYTICS_TOKEN: analytics } = config
export const r2 = account && bucket && accessKeyId && secretAccessKey ? new S3Client({
	region: 'auto', endpoint: 'https://' + account + '.r2.cloudflarestorage.com',
	credentials: { accessKeyId, secretAccessKey }, forcePathStyle: true, maxAttempts: 1,
	requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED'
}) : null

export const syncEnabled = !!r2 && config.OSS_ENABLED && config.R2_PRIVATE_CONFIRMED && config.R2_RECORDS_ENABLED
export const tieredEnabled = syncEnabled && config.R2_TIERED_ENABLED
export const budget = { warn: 8e9, stop: 9e9, total: 10e9 }
const formats: Record<string, string> = {
	'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/quicktime': 'mov', 'video/mp4': 'mp4'
}
const origin = account + '/' + bucket + '/'

export function originalPath(image: Image) {
	if (image.purpose !== 'record' || image.visibility !== 'private' || !image.spaceId ||
		!formats[image.mime] || !/^[\w-]+$/.test(image.userId)) return
	const month = new Date(image.createdAt.getTime() + 8 * 3600_000).toISOString().slice(0, 7).replace('-', '/')
	return ['private/spaces', image.spaceId, 'records', image.userId, isVideo(image) ? 'videos' : 'photos',
		month, image.id, 'original.' + formats[image.mime]].join('/')
}

export function targetForUpload(image: Image) {
	const key = originalPath(image)
	return syncEnabled && key ? origin + key : undefined
}

export function objectKey(destination: string, id: string) {
	const key = destination.slice(origin.length)
	if (!r2 || !destination.startsWith(origin) || !key.startsWith('private/spaces/') ||
		!key.includes('/' + id + '/original.') || key.includes('..')) throw new Error('destination')
	return key
}

export type ObjectStore = {
	put: (key: string, data: Buffer | string, bytes: number) => Promise<void>
	get: (key: string, timeout: number) => Promise<AsyncIterable<Uint8Array>>
	remove: (key: string) => Promise<void>
}

export function bucketStore(client: S3Client, Bucket: string): ObjectStore {
	return {
		async put(Key, data, bytes) {
			const Body = typeof data === 'string' ? createReadStream(data) : data
			try {
				await client.send(new PutObjectCommand({
					Bucket, Key, Body, ContentLength: bytes, CacheControl: 'private, no-store',
					ContentType: 'application/octet-stream', ContentDisposition: 'attachment'
				}), { abortSignal: AbortSignal.timeout(240000) })
			} finally {
				if (!Buffer.isBuffer(Body)) Body.destroy()
			}
		},
		async get(Key, timeout) {
			const signal = AbortSignal.timeout(timeout)
			const { Body } = await client.send(new GetObjectCommand({ Bucket, Key }), { abortSignal: signal })
			if (!Body || !('destroy' in Body)) throw new Error('empty_body')
			const stop = () => Body.destroy(new Error('download_timeout'))
			signal.addEventListener('abort', stop, { once: true })
			Body.once('close', () => signal.removeEventListener('abort', stop))
			return Body
		},
		async remove(Key) {
			await client.send(new DeleteObjectCommand({ Bucket, Key }), { abortSignal: AbortSignal.timeout(10000) })
		}
	}
}
export const remote = r2 && bucket ? bucketStore(r2, bucket) : null

// Only hash bytes crossing the storage boundary, not object names or ETags.
export async function fingerprint(stream: AsyncIterable<Uint8Array>, bytes: number, collect = false) {
	const hash = createHash('sha256')
	const chunks: Uint8Array[] = []
	let size = 0
	for await (const part of stream) {
		size += part.length
		if (size > bytes) throw new Error('size_mismatch')
		hash.update(part)
		if (collect) chunks.push(part)
	}
	if (size !== bytes) throw new Error('size_mismatch')
	return { checksum: hash.digest('hex'), data: collect ? Buffer.concat(chunks) : undefined }
}

// The S3 object must exist before checking anonymous access. DNS errors, redirects
// and a missing object must not count as an access-control decision.
export async function checkPrivacy(store: ObjectStore, request: (url: string, init: RequestInit) => Promise<Response> = fetch) {
	const key = 'private/spaces/' + randomUUID() + '/records/probe/photos/2000/01/' + randomUUID() + '/original.jpg'
	const control = 'public/assets/probe/' + randomUUID() + '.bin'
	const payload = randomBytes(32)
	const sample = randomBytes(32)
	const options = (): RequestInit => ({
		redirect: 'manual', signal: AbortSignal.timeout(6000), cache: 'no-store'
	})
	try {
		await store.put(control, sample, sample.length)
		const positive = await request('https://r2-hako.haioup.top/' + control, options())
		if (positive.status !== 200 || !Buffer.from(await positive.arrayBuffer()).equals(sample)) {
			throw new Error('public_unavailable')
		}
		await store.put(key, payload, payload.length)
		const result = await fingerprint(await store.get(key, 6000), payload.length, true)
		if (!result.data?.equals(payload)) throw new Error('integrity')
		const reply = await request('https://r2-hako.haioup.top/' + key, options())
		await reply.body?.cancel()
		if (reply.status !== 403) throw new Error('privacy')
	} finally {
		const deleted = await Promise.allSettled([store.remove(key), store.remove(control)])
		if (deleted.some(item => item.status === 'rejected')) throw new Error('cleanup')
	}
}

const group = z.object({
	dimensions: z.object({ bucketName: z.string(), datetime: z.iso.datetime() }),
	max: z.object({ payloadSize: z.number().nonnegative(), metadataSize: z.number().nonnegative() })
})
const report = z.object({ data: z.object({ viewer: z.object({
	accounts: z.array(z.object({ r2StorageAdaptiveGroups: z.array(group) })).length(1)
}) }), errors: z.array(z.unknown()).max(0).nullish() })

// Conservative recent peaks by bucket. Analytics is delayed, so reconcile
// Hako with a fresh S3 inventory while holding the writer lock before each PUT.
async function recentPeaks() {
	if (!analytics) throw new Error('quota')
	const since = new Date(Date.now() - 3600000).toISOString()
	const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
		method: 'POST', signal: AbortSignal.timeout(7000),
		headers: { Authorization: 'Bearer ' + analytics, 'Content-Type': 'application/json' },
		body: JSON.stringify({ variables: { account, since }, query: `query Usage($account: string!, $since: Time) {
			viewer { accounts(filter:{accountTag:$account}) {
				r2StorageAdaptiveGroups(limit:10000, filter:{datetime_geq:$since}, orderBy:[datetime_DESC]) {
					max { payloadSize metadataSize } dimensions { bucketName datetime }
				}
			} }
		}` })
	})
	if (!res.ok) throw new Error('quota')
	const rows = report.parse(await res.json()).data.viewer.accounts[0].r2StorageAdaptiveGroups
	if (rows.length >= 10000) throw new Error('quota')
	const peaks = new Map<string, number>()
	for (const { dimensions: d, max } of rows) {
		peaks.set(d.bucketName, Math.max(peaks.get(d.bucketName) ?? 0, max.payloadSize + max.metadataSize))
	}
	if (!peaks.has('hako')) throw new Error('quota')
	return peaks
}

export async function capacity() {
	if (!r2) throw new Error('offline')
	const peaks = await recentPeaks()
	let own = 0
	let cursor: string | undefined
	const abortSignal = AbortSignal.timeout(15000)
	do {
		const page = await r2.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: cursor }), { abortSignal })
		for (const file of page.Contents ?? []) own += file.Size ?? 0
		cursor = page.NextContinuationToken
		if (page.IsTruncated && !cursor) throw new Error('quota')
	} while (cursor)
	const other = [...peaks].reduce((sum, [name, size]) => name === bucket ? sum : sum + size, 0)
	return { own, other, used: other + Math.max(own, peaks.get('hako')!), at: Date.now() }
}
