import { isAbsolute } from 'node:path'
import { z } from 'zod'

export function localDirectory(path: string) {
	return isAbsolute(path) && !/^[\\/]{2}/.test(path)
}

export const imagePath = /^images\/[A-Za-z0-9_-]+\.webp$/
export const image = z.object({
	src: z.string().regex(imagePath),
	width: z.number().int().positive(),
	height: z.number().int().positive()
})

const text = z.string().trim().min(1)
export const thread = z.object({ text: z.string(), replies: z.array(z.string()) })
export const noteId = z.string().regex(/^[a-f\d]{24}$/)
export const note = z.object({
	id: noteId, title: text, body: z.string(), images: z.array(image).min(1),
	inlineMedia: z.array(image).optional(),
	comments: z.array(thread), commentsRepaired: z.boolean().optional(), reportedComments: z.number().int().nonnegative(),
	url: text, status: z.literal('local_review'),
	capturedOn: text, flags: z.array(text), rights: z.object({ text, images: text, comments: text }),
	source: text.optional(), search: text.optional(), capturedComments: z.number().int().nonnegative().optional()
}).refine(row => row.url === 'https://www.xiaohongshu.com/explore/' + row.id)
