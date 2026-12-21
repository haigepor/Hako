import sharp from 'sharp'
import type { Image } from './keys.ts'
import { BusinessError } from '../../errors.ts'

export class ImageError extends BusinessError {}

export const maxPhotoPixels = 25000000

export async function processImage(image: Pick<Image, 'bytes' | 'mime' | 'purpose'>, input: Buffer) {
	if (input.length !== image.bytes) throw new ImageError(422, 'size_mismatch')
	const source = sharp(input, { limitInputPixels: maxPhotoPixels, failOn: 'warning' })
	try {
		const meta = await source.metadata()
		if ('image/' + meta.format !== image.mime || (meta.pages ?? 1) !== 1) {
			throw new ImageError(422, 'invalid_image_type')
		}
		const avatar = image.purpose === 'avatar'
		const record = image.purpose === 'record'
		const edge = avatar ? Math.min(512, meta.width, meta.height) : record ? 2560 : 1600
		const main = await source.rotate()
			.resize(edge, edge, { fit: avatar ? 'cover' : 'inside', withoutEnlargement: true })
			.webp({ quality: record ? 90 : 85 }).toBuffer({ resolveWithObject: true })
		const size = avatar ? Math.min(128, edge) : record ? 640 : 320
		const thumb = await sharp(main.data).resize(size, size, {
			fit: avatar ? 'cover' : 'inside', withoutEnlargement: true
		}).webp({ quality: record ? 82 : 75 }).toBuffer()
		return { main: main.data, thumb, width: main.info.width, height: main.info.height }
	} catch (error) {
		if (error instanceof ImageError) throw error
		throw new ImageError(422, 'invalid_or_oversized_image')
	}
}
