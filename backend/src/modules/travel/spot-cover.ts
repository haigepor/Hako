import sharp from 'sharp'
import { BusinessError } from '../../errors.ts'

// 部分景点缩略图只是纯色分类标记。检测结果随媒体缓存里的 Buffer 一起释放。
const blankThumbnails = new WeakMap<Buffer, Promise<boolean>>()

async function solidThumbnail(body: Buffer) {
	const image = sharp(body, { limitInputPixels: 1024 * 1024 })
	const { channels } = await image.stats()
	// JPEG 边缘量化可能带来 1–2 级色差。
	return channels.every(channel => channel.max - channel.min <= 2)
}

export async function validateMapCover(spotId: string | undefined, body: Buffer) {
	if (!spotId) return
	let pending = blankThumbnails.get(body)
	if (!pending) {
		// 无法解码或超过缩略图尺寸时保留原响应，不误删客户端可以显示的图片。
		pending = solidThumbnail(body).catch(() => false)
		blankThumbnails.set(body, pending)
	}
	if (await pending) throw new BusinessError(404, 'map_cover_not_found')
}
