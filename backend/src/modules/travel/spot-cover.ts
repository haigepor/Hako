import sharp from 'sharp'
import { BusinessError } from '../../errors.ts'

// 部分景点缩略图只是纯色分类标记。检测结果随媒体缓存里的 Buffer 一起释放。
const blankThumbnails = new WeakMap<Buffer, Promise<boolean>>()

async function solidThumbnail(body: Buffer) {
	const image = sharp(body, { limitInputPixels: 25_000_000 })
	const { format } = await image.metadata()
	if (!['webp', 'jpeg', 'png', 'gif', 'avif', 'heif'].includes(format)) return true
	// 缩小后再检查，避免对每张高清原图计算全尺寸统计。
	const { data, info } = await image.resize(96, 96, { fit: 'inside', withoutEnlargement: true })
		.removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })
	for (let channel = 0; channel < info.channels; channel++) {
		let min = 255, max = 0
		for (let i = channel; i < data.length; i += info.channels) {
			min = Math.min(min, data[i])
			max = Math.max(max, data[i])
			if (max - min > 2) return false
		}
	}
	return true
}

export async function validateMapCover(spotId: string | undefined, body: Buffer) {
	if (!spotId) return
	let pending = blankThumbnails.get(body)
	if (!pending) {
		// 无法解码的响应不能作为图片下发，交给下一候选。
		pending = solidThumbnail(body).catch(() => true)
		blankThumbnails.set(body, pending)
	}
	if (await pending) throw new BusinessError(404, 'map_cover_not_found')
}

// 与原图共享媒体缓存生命周期。固定尺寸覆盖 64px 的三倍屏，合并同一原图的并发转码。
const thumbnails = new WeakMap<Buffer, Promise<Buffer>>()
export function spotThumbnail(body: Buffer) {
	let pending = thumbnails.get(body)
	if (!pending) {
		pending = sharp(body, { limitInputPixels: 25_000_000 }).rotate()
			.resize(192, 192, { fit: 'cover', withoutEnlargement: true })
			.webp({ quality: 82 }).toBuffer()
			.catch(() => { throw new BusinessError(404, 'map_cover_not_found') })
		thumbnails.set(body, pending)
	}
	return pending
}
