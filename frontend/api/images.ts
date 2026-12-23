import { ref } from 'vue'
import { getToken } from '@/utils/session'
import { ApiError, apiOrigin, isRecord, request } from './request'

type Purpose = 'avatar' | 'cover' | 'step' | 'record' | 'receipt' | 'date'
type Progress = (percent: number) => void
const privatePath = /^\/api\/images\/([0-9a-f-]{36})\/content\/(main|thumbnail)$/
const pending = new Map<string, Promise<string>>()
export const mediaGeneration = ref(0)

export function resetMedia() {
	mediaGeneration.value++
	pending.clear()
}

export function imagePath(value: unknown, thumbnail = false) {
	if (value === null) return ''
	if (!isRecord(value) || value.state !== 'ready') throw new Error('图片尚未就绪')
	const path = thumbnail || value.kind === 'video' ? value.thumbnailUrl : value.url
	if (typeof path !== 'string' || privatePath.exec(path)?.[1] !== value.id || !value.id) throw new Error('图片地址无效')
	return path
}

// 一页相册有几十张缩略图，给大图、上传和空间同步预留并发位置。
const thumbnails: Array<() => void> = []
let activeThumbs = 0
async function thumbnailSlot(start: () => Promise<string>) {
	if (activeThumbs >= 4) await new Promise<void>(resolve => thumbnails.push(resolve))
	else activeThumbs++
	try { return await start() }
	finally {
		const next = thumbnails.shift()
		if (next) next()
		else activeThumbs--
	}
}

// 私有媒体只共享进行中的下载任务，不把临时路径写入存储。
async function downloadPrivate(src: string) {
	const token = getToken()
	if (!token) throw new Error('请先登录')
	const current = mediaGeneration.value
	const existing = pending.get(src)
	if (existing) return existing
	const start = () => new Promise<string>((resolve,reject) => {
		if (current !== mediaGeneration.value || getToken() !== token) return reject(new Error('账号或空间已变化'))
		uni.downloadFile({
			url: apiOrigin + src, header: { Authorization: 'Bearer ' + token }, timeout: 120000,
			success(result) {
				if (current !== mediaGeneration.value || getToken() !== token) reject(new Error('账号或空间已变化'))
				else if (result.statusCode === 409) reject(new Error('正在生成高清文件，请稍后重试'))
				else if (result.statusCode === 503 && src.endsWith('/download')) reject(new Error('高清文件暂时不可用，请稍后重试'))
				else if (result.statusCode !== 200 || !result.tempFilePath) reject(new Error('文件不可用'))
				else resolve(result.tempFilePath)
			},
			fail: () => reject(new Error('文件下载失败，请重试'))
		})
	})
	const job = src.endsWith('/thumbnail') ? thumbnailSlot(start) : start()
	pending.set(src,job)
	try { return await job }
	finally { if (pending.get(src) === job) pending.delete(src) }
}

export function privateImage(src: string) {
	return privatePath.test(src)
}

export function thumbnailPath(src: string) {
	return privateImage(src) ? src.replace(/\/main$/, '/thumbnail') : src
}

export async function displayImage(src: string) {
	return privateImage(src) ? downloadPrivate(src) : src
}

export async function downloadRecord(id: string) {
	if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('记录文件无效')
	return downloadPrivate('/api/images/' + id + '/download')
}

function parseForm(value: unknown) {
	if (!isRecord(value) || typeof value.id !== 'string' || typeof value.uploadUrl !== 'string' ||
		!/^[0-9a-f-]{36}$/.test(value.id) || typeof value.expiresAt !== 'string' || !Number.isFinite(Date.parse(value.expiresAt)) ||
		!/^https:\/\/upload\.haioup\.top\/?$/.test(value.uploadUrl) || !isRecord(value.fields)) throw new Error('上传表单无效')
	const fields: Record<string,string> = {}
	for (const [key,field] of Object.entries(value.fields)) {
		if (typeof field !== 'string') throw new Error('上传字段无效')
		fields[key] = field
	}
	return { id: value.id, url: value.uploadUrl, fields, expires: Date.parse(value.expiresAt) }
}

async function fileInfo(path: string, video: boolean) {
	let bytes: number
	let mime = ''
	try {
		// #ifdef H5
		// H5 的临时路径没有扩展名，getImageInfo 也不返回 type。
		const blob = await (await fetch(path)).blob()
		bytes = blob.size
		mime = blob.type
		// #endif
		// #ifndef H5
		bytes = (await uni.getFileInfo({ filePath: path })).size
		if (video) {
			// 临时文件可能没有扩展名。读取 ISO BMFF 的 ftyp 和 major_brand 区分 MOV 与 MP4。
			const header = uni.getFileSystemManager().readFileSync(path, 'ascii', 4, 8)
			if (typeof header === 'string' && header.startsWith('ftyp')) {
				mime = header.slice(4) === 'qt  ' ? 'video/quicktime' : 'video/mp4'
			}
		}
		// #endif
	} catch {
		throw new Error('无法读取文件，请重新选择')
	}
	if (video) {
		if (bytes > 200 * 1024 * 1024) throw new Error('视频超过 200 MB，请剪短后重试')
		if (mime !== 'video/mp4' && mime !== 'video/quicktime') throw new Error('请选择 MP4 或 MOV 视频')
		return { bytes, mime }
	}
	if (bytes > 16 * 1024 * 1024) throw new Error('照片不能超过 16 MB')
	const image = await uni.getImageInfo({ src: path }).catch(() => {
		throw new Error('无法识别照片，请重新选择')
	})
	if (!mime) {
		const type = (image.type || path.split('.').pop() || '').toLowerCase().replace(/^jpg$/, 'jpeg')
		mime = 'image/' + type
	}
	if (!['image/jpeg','image/png','image/webp'].includes(mime)) throw new Error('请选择 JPG、PNG 或 WebP 照片')
	if (image.width * image.height > 25000000) throw new Error('照片不能超过 2500 万像素')
	return { bytes, mime }
}

export async function uploadForm(path: string, purpose: Purpose, spaceId?: string, video = false) {
	const current = mediaGeneration.value
	const info = await fileInfo(path,video)
	if (current !== mediaGeneration.value) throw new Error('空间已变化')
	return request('/images/uploads', parseForm, { method: 'POST', data: { purpose, ...info, ...(spaceId ? { spaceId } : {}) } })
}

export function uploadFile(form: ReturnType<typeof parseForm>, path: string, progress?: Progress) {
	return new Promise<void>((resolve,reject) => {
		const task = uni.uploadFile({
			url: form.url, formData: form.fields, filePath: path, name: 'file', timeout: form.fields['Content-Type']?.startsWith('video/') ? 540000 : 120000,
			success({ statusCode }) {
				if (statusCode === 200 || statusCode === 409) resolve()
				else reject(new Error('上传失败，请重试'))
			},
			fail: ({ errMsg }) => reject(new Error(errMsg.includes('url not in domain list')
				? '微信未允许此上传域名'
				: '无法连接上传服务'))
		})
		if (progress) task.onProgressUpdate(e => progress(e.progress))
	})
}

// OSS 已接收文件后，网络中断或处理繁忙只重试幂等的 complete。
export function imageBatch() {
	const uploaded = new Map<string,string>()
	const ready = new Map<string,string>()
	const current = mediaGeneration.value
	return async (path: string, purpose: Purpose, spaceId?: string, progress?: Progress) => {
		if (current !== mediaGeneration.value) throw new Error('账号或空间已变化，请重新打开')
		const existing = privatePath.exec(path)
		if (existing) return existing[1]
		const key = [purpose,spaceId,path].join(':')
		const previous = ready.get(key)
		if (previous) return previous
		let id = uploaded.get(key)
		if (!id) {
			const form = await uploadForm(path,purpose,spaceId)
			if (current !== mediaGeneration.value) throw new Error('空间已变化')
			await uploadFile(form,path,progress)
			if (current !== mediaGeneration.value) throw new Error('空间已变化')
			id = form.id
			uploaded.set(key,id)
		}
		try {
			await request(`/images/${id}/complete`, value => {
				if (!isRecord(value) || value.id !== id || value.state !== 'ready') throw new Error('照片处理未完成')
			}, { method: 'POST', data: {}, timeout: 60000 })
		} catch (error) {
			if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.code !== 'image_busy') uploaded.delete(key)
			throw error
		}
		uploaded.delete(key)
		if (current !== mediaGeneration.value) throw new Error('空间已变化')
		ready.set(key,id)
		return id
	}
}
