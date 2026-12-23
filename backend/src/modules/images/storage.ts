import OSS from 'ali-oss'
import Credentials from '@alicloud/credentials'
import CDN from '@alicloud/cdn20180510'
import { $OpenApiUtil } from '@alicloud/openapi-core'
import { config } from '../../config.ts'
import { isVideo, assetKey, imageUrl, originalKey, type Image, type Variant } from './keys.ts'
import { eraseMirror } from './mirrors.ts'
import type { ObjectStore } from './r2.ts'

const role = new Credentials.default(new Credentials.Config({ type: 'ecs_ram_role', disableIMDSv1: true }))
const region = config.OSS_REGION

async function temporaryCredentials() {
	const { accessKeyId, accessKeySecret, securityToken } = await role.getCredential()
	if (!accessKeyId || !accessKeySecret || !securityToken) throw new Error('ECS role unavailable')
	return { accessKeyId, accessKeySecret, stsToken: securityToken }
}

async function client(bucket: string) {
	const auth = await temporaryCredentials()
	// The public v4 signer in ali-oss 6.23 is not yet in @types/ali-oss.
	const oss = new OSS({
		region: 'oss-' + region, bucket, ...auth, refreshSTSToken: temporaryCredentials,
		internal: true, secure: true, authorizationV4: true, timeout: 12000
	}) as OSS & { signPostObjectPolicyV4(policy: object, date: Date): string }
	return { oss, accessKeyId: auth.accessKeyId, securityToken: auth.stsToken }
}

export async function uploadForm(image: Image) {
	const { oss, accessKeyId, securityToken } = await client(config.OSS_ORIGINAL_BUCKET)
	const now = new Date()
	const date = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
	const fields = {
		key: originalKey(image),
		'Content-Type': image.mime,
		'Content-Disposition': 'attachment',
		'Cache-Control': 'private, no-store',
		'x-oss-forbid-overwrite': 'true',
		'x-oss-date': date,
		'x-oss-credential': [accessKeyId, date.slice(0, 8), region, 'oss', 'aliyun_v4_request'].join('/'),
		'x-oss-signature-version': 'OSS4-HMAC-SHA256',
		'x-oss-security-token': securityToken,
		success_action_status: '200'
	}
	const policy = {
		expiration: image.expiresAt.toISOString(),
		conditions: [
			{ bucket: config.OSS_ORIGINAL_BUCKET },
			...Object.entries(fields).map(([key, value]) => ({ [key.toLowerCase()]: value })),
			['content-length-range', image.bytes, image.bytes]
		]
	}
	return {
		id: image.id, expiresAt: image.expiresAt, uploadUrl: config.OSS_UPLOAD_URL,
		fields: {
			...fields, policy: Buffer.from(JSON.stringify(policy)).toString('base64'),
			'x-oss-signature': oss.signPostObjectPolicyV4(policy, now)
		}
	}
}

export async function readOriginal(image: Image) {
	const { oss } = await client(config.OSS_ORIGINAL_BUCKET)
	const result = await oss.get(originalKey(image), null, { headers: { Range: 'bytes=0-' + image.bytes } })
	return result.content as Buffer
}

export async function downloadOriginal(image: Pick<Image, 'bytes' | 'id'>, path: string) {
	const { oss } = await client(config.OSS_ORIGINAL_BUCKET)
	await oss.get(originalKey(image), path, { timeout: 90000, headers: { Range: 'bytes=0-' + image.bytes } })
}

export async function ossDiagnostics(): Promise<ObjectStore> {
	const { oss } = await client(config.OSS_ORIGINAL_BUCKET)
	return {
		async put(key, data) {
			await oss.put(key, data, { timeout: 240000, headers: { 'Cache-Control': 'private, no-store' } })
		},
		async get(key, timeout) { return (await oss.getStream(key, { timeout })).stream },
		async remove(key) { await oss.delete(key) }
	}
}

function outputBucket(image: Image) {
	return image.visibility === 'public' ? config.OSS_ASSETS_BUCKET : config.OSS_ORIGINAL_BUCKET
}

export async function writeVariant(image: Image, variant: Variant, data: Buffer | string) {
	const { oss } = await client(outputBucket(image))
	const days = variant === 'thumbnail' ? 365 : image.purpose === 'avatar' ? 30 : 90
	const cache = image.visibility === 'public'
		? 'public, max-age=3600, s-maxage=' + 86400 * days + ', immutable'
		: 'private, no-store'
	await oss.put(assetKey(image, variant), data, { timeout: 60000, mime: isVideo(image) && variant === 'main' ? 'video/mp4' : 'image/webp', headers: { 'Cache-Control': cache } })
}

export async function readPrivate(image: Image, variant: Variant) {
	const { oss } = await client(config.OSS_ORIGINAL_BUCKET)
	return (await oss.get(assetKey(image, variant))).content as Buffer
}

export async function videoStream(image: Image, range?: string) {
	const { oss } = await client(config.OSS_ORIGINAL_BUCKET)
	const result = await oss.getStream(assetKey(image, 'main'), { headers: range ? { Range: range } : {} })
	if (!result.stream || result.res.status !== (range ? 206 : 200)) throw new Error('Unexpected media response')
	return result.stream
}

export async function removeVariants(image: Image) {
	const assets = await client(outputBucket(image))
	await assets.oss.delete(assetKey(image, 'main'))
	await assets.oss.delete(assetKey(image, 'thumbnail'))
}

export async function removeOriginal(id: string) {
	const original = await client(config.OSS_ORIGINAL_BUCKET)
	await original.oss.delete(originalKey({ id }))
}

export async function removeObjects(image: Image) {
	if (image.purpose === 'record') await eraseMirror(image.id)
	await removeOriginal(image.id)
	await removeVariants(image)
}

export async function purge(image: Image) {
	const cdn = new CDN.default(new $OpenApiUtil.Config({
		credential: role, endpoint: 'cdn.aliyuncs.com', connectTimeout: 4000, readTimeout: 8000
	}))
	const response = await cdn.refreshObjectCaches(new CDN.RefreshObjectCachesRequest({
		objectType: 'File', objectPath: [imageUrl(image, 'main'), imageUrl(image, 'thumbnail')].join('\n')
	}))
	if (!response.body?.refreshTaskId) throw new Error('No CDN refresh task')
	return response.body.refreshTaskId
}
