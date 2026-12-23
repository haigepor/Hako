import type { FastifyInstance } from 'fastify'
import { config } from '../../config.ts'
import { viewerId } from '../auth/http.ts'
import { highDefinition, play } from './download.ts'
import { isVideo, metadata, type Variant } from './keys.ts'
import { authorize, complete, drainVideo, findImage, type Upload } from './service.ts'
import { removeImage, sweep } from './cleanup.ts'
import { downloadOriginal, readPrivate, removeOriginal } from './storage.ts'
import { startMirrors } from './mirrors.ts'
import { listenStorage } from './storage-admin.ts'
import { ImageError } from './process.ts'

const common = { tags: ['图片资源'], security: [{ bearerAuth: [] }] }
const id = { type: 'string', format: 'uuid' }
const params = { type: 'object', required: ['id'], properties: { id } }
type ById = { Params: { id: string } }

export async function imageRoutes(app: FastifyInstance) {
	if (config.HAKO_STORAGE_SOCKET) {
		const stop = await listenStorage(config.HAKO_STORAGE_SOCKET)
		app.addHook('onClose', stop)
	}
	app.addHook('onRequest', async (_request, reply) => {
		if (!config.OSS_ENABLED) return reply.code(503).send({ error: 'images_not_configured' })
	})
	app.post<{ Body: Upload }>('/api/images/uploads', {
		schema: {
			...common, summary: '申请单文件 OSS 直传表单（照片 3 分钟，视频 10 分钟有效）',
			body: {
				type: 'object', additionalProperties: false, required: ['purpose', 'mime', 'bytes'],
				properties: {
					spaceId: id,
					purpose: { type: 'string', enum: ['avatar', 'cover', 'step', 'record', 'receipt', 'date'] },
					visibility: { type: 'string', enum: ['private', 'public'] },
					mime: { type: 'string', enum: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'] },
					bytes: { type: 'integer', minimum: 1, maximum: 209715200 }
				}
			}
		}
	}, async (request, reply) => {
		return reply.code(201).send(await authorize(viewerId(request), request.body))
	})
	app.post<ById>('/api/images/:id/complete', {
		schema: { ...common, params, summary: '确认上传并生成图片或视频与封面' }
	}, async (request, reply) => {
		const result = await complete(viewerId(request), request.params.id)
		return reply.code(result.state === 'processing' ? 202 : 200).send(result)
	})
	app.get<ById>('/api/images/:id', {
		schema: { ...common, params, summary: '读取本人或空间已共享的图片' }
	}, async request => metadata(await findImage(viewerId(request), request.params.id, true)))
	app.get<{ Params: {id: string, variant: Variant} }>('/api/images/:id/content/:variant', {
		schema: {
			...common, summary: '读取授权的私有图片',
			params: { type: 'object', required: ['id','variant'], properties: {
				id, variant: { type: 'string', enum: ['main','thumbnail'] }
			} }
		}
	}, async (request, reply) => {
		const image = await findImage(viewerId(request), request.params.id, true)
		if (image.state !== 'ready' || image.visibility !== 'private') throw new ImageError(404, 'image_not_found')
		if (isVideo(image) && request.params.variant === 'main') return play(image, request.headers.range, reply)
		const data = await readPrivate(image, request.params.variant)
		return reply.header('cache-control', 'private, no-store').type('image/webp').send(data)
	})
	app.get<ById>('/api/images/:id/download', {
		schema: { ...common, params, summary: '下载去除定位信息的高清记录照片或转码视频' }
	}, async (request, reply) => {
		const image = await findImage(viewerId(request), request.params.id, true)
		if (image.purpose !== 'record' || image.state !== 'ready') throw new ImageError(404, 'image_not_found')
		const video = isVideo(image)
		reply.header('content-disposition', 'attachment; filename="' + image.id + (video ? '.mp4"' : '.jpg"'))
		if (video) return play(image, request.headers.range, reply)
		const data = await highDefinition(image)
		return reply.header('cache-control', 'private, no-store').type('image/jpeg').send(data)
	})
	app.delete<ById>('/api/images/:id', {
		schema: { ...common, params, summary: '删除图片并提交 CDN 刷新' }
	}, async (request, reply) => {
		const result = await removeImage(viewerId(request), request.params.id)
		return reply.code(result?.cache === 'not_applicable' ? 200 : 202).send(result)
	})
	if (config.OSS_ENABLED) {
		const stop = startMirrors(downloadOriginal, removeOriginal)
		let running: Promise<void> | undefined
		const timer = setInterval(() => {
			if (!running) running = sweep().catch(err => app.log.error({ err }, 'Image sweep failed'))
				.finally(() => { running = undefined })
		}, 600000)
		timer.unref()
		app.addHook('onClose', async () => {
			clearInterval(timer)
			await stop?.()
			await running
			await drainVideo()
		})
	}
}
