import type { images } from '../../schema.ts'
import { config } from '../../config.ts'

export type Image = typeof images.$inferSelect
export type Variant = 'main' | 'thumbnail'

export function isVideo(image: Pick<Image, 'mime'>) {
	return image.mime.startsWith('video/')
}

export function originalKey(image: Pick<Image, 'id'>) {
	return 'originals/' + image.id
}

export function assetKey(image: Image, variant: Variant) {
	const dir = variant === 'thumbnail' ? 'thumbnails' : image.purpose + 's'
	const prefix = image.visibility === 'public' ? 'hako/' : 'private/'
	return prefix + dir + '/' + image.id + (isVideo(image) && variant === 'main' ? '.mp4' : '.webp')
}

export function imageUrl(image: Image, variant: Variant) {
	return image.visibility === 'public'
		? new URL(assetKey(image, variant), config.CDN_ORIGIN).href
		: '/api/images/' + image.id + '/content/' + variant
}

export function metadata(image: Image) {
	const { id, purpose, visibility, state, width, height, bytes, mainBytes, thumbBytes } = image
	return {
		id, purpose, visibility, state, width, height, bytes, mainBytes, thumbBytes,
		kind: isVideo(image) ? 'video' : 'image', durationMs: image.durationMs,
		...purpose === 'record' ? { uploaderId: image.userId } : {},
		...purpose === 'record' && state === 'ready' ? { downloadUrl: '/api/images/' + id + '/download' } : {},
		...image.spaceId ? { spaceId: image.spaceId } : {},
		...state === 'ready' ? { url: imageUrl(image, 'main'), thumbnailUrl: imageUrl(image, 'thumbnail') } : {}
	}
}
