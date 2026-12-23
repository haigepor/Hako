import type { FastifyReply } from 'fastify'
import sharp from 'sharp'
import { ImageError, maxPhotoPixels } from './process.ts'
import { readOriginal, videoStream } from './storage.ts'
import { readWithFallback } from './mirrors.ts'
import type { Image } from './keys.ts'

export function byteRange(header: string, size: number) {
	const parts = /^bytes=(\d*)-(\d*)$/.exec(header)
	if (!parts || (!parts[1] && !parts[2])) return null
	const start = parts[1] ? Number(parts[1]) : Math.max(0, size - Number(parts[2]))
	const end = parts[1] && parts[2] ? Math.min(size - 1, Number(parts[2])) : size - 1
	return start <= end ? { start, end } : null
}

export async function play(image: Image, header: string | undefined, reply: FastifyReply) {
	const size = image.mainBytes!
	reply.header('accept-ranges', 'bytes').header('cache-control','private, no-store')
	const range = header === undefined ? undefined : byteRange(header, size)
	if (range === null) return reply.code(416).header('content-range', 'bytes */' + size).send()
	const stream = await videoStream(image, range ? 'bytes=' + range.start + '-' + range.end : undefined)
	if (range) reply.code(206).header('content-range', 'bytes ' + range.start + '-' + range.end + '/' + size)
	return reply.type('video/mp4').header('content-length', range ? range.end - range.start + 1 : size).send(stream)
}

let exporting = false
export async function highDefinition(image: Image) {
	if (exporting) throw new ImageError(409, 'image_busy')
	exporting = true
	try {
		const input = await readWithFallback(image, readOriginal)
		if (input.length !== image.bytes) throw new ImageError(422, 'size_mismatch')
		// Re-encode at original resolution without EXIF/GPS or other metadata.
		return await sharp(input, { limitInputPixels: maxPhotoPixels }).rotate().jpeg({ quality: 95 }).toBuffer()
	} finally {
		exporting = false
	}
}
