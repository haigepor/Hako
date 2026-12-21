import { toRaw } from 'vue'
import { displayImage, downloadRecord, mediaGeneration, uploadFile, uploadForm } from './images'
import { ApiError, isRecord, request } from './request'
import { invalid, object, str } from './validation'

export type StoryMedia = {
	id: string
	uploaderId?: string
	kind: 'image' | 'video'
	src: string
	thumb: string
	aspectRatio?: number
	durationMs: number
}

export function parseMedia(value: unknown): StoryMedia {
	const row = object(value)
	const id = str(row.id)
	const uploaderId = str(row.uploaderId)
	const { kind, durationMs } = row
	const src = '/api/images/' + id + '/content/main'
	const thumb = '/api/images/' + id + '/content/thumbnail'
	if (!/^[0-9a-f-]{36}$/.test(id) || row.state !== 'ready' || row.url !== src || row.thumbnailUrl !== thumb ||
		(kind !== 'video' && kind !== 'image')) return invalid()
	const { width, height } = row
	const aspectRatio = typeof width === 'number' && typeof height === 'number' &&
		Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 ? width / height : undefined
	if (kind === 'image') return { id, uploaderId, kind, src, thumb, aspectRatio, durationMs: 0 }
	if (typeof durationMs !== 'number' || !Number.isInteger(durationMs) || durationMs <= 0) return invalid()
	return { id, uploaderId, kind, src, thumb, aspectRatio, durationMs }
}

// 只在服务器明确撤销读取权时移除引用；网络中断不能清掉草稿附件。
export async function withdrawnMedia(files: StoryMedia[], userId: string) {
	const removed = new Set<string>()
	await Promise.all(files.filter(file => file.uploaderId && file.uploaderId !== userId).map(async file => {
		try {
			await request(`/images/${file.id}`, parseMedia)
		} catch (error) {
			if (error instanceof ApiError && error.code === 'image_not_found') removed.add(file.id)
			else throw error
		}
	}))
	return removed
}

// #ifdef MP-WEIXIN
declare const wx: {
	chooseMedia(options: UniNamespace.ChooseMediaOption): void
	chooseMessageFile(options: UniNamespace.ChooseMessageFileOption): void
	openVideoEditor(options: UniNamespace.OpenVideoEditorOptions & { minDuration: string; maxDuration: string }): void
}

async function chatMedia(limit: number): Promise<StoryMedia[]> {
	if (typeof wx.chooseMessageFile !== 'function') throw new Error('请升级微信后从聊天选择')
	const selected = await new Promise<UniNamespace.ChooseFile[]>((resolve, reject) => {
		wx.chooseMessageFile({
			count: limit, type: 'all',
			success: result => resolve(result.tempFiles), fail: reject
		})
	})
	// 微信混选会包含文档。只保留用户选中的媒体路径，不保存文件名和会话时间。
	const items: StoryMedia[] = []
	let unreadable = 0
	for (const file of selected.slice(0, limit)) {
		const src = file.path
		if (file.type === 'file') continue
		if (!src) {
			unreadable++
			continue
		}
		if (file.type === 'image') {
			items.push({ id: '', kind: 'image', src, thumb: src, durationMs: 0 })
		} else if (file.type === 'video') {
			// 聊天选择器不提供时长。保留长视频，交给编辑器剪辑后再提交。
			const info = await uni.getVideoInfo({ src }).catch(() => undefined)
			if (!info || !Number.isFinite(info.duration) || info.duration <= 0) {
				unreadable++
				continue
			}
			items.push({ id: '', kind: 'video', src, thumb: '', durationMs: Math.round(info.duration * 1000) })
		}
	}
	const skipped = selected.length - items.length
	if (skipped) {
		const title = unreadable ? skipped + ' 项无法添加，请检查文件' : '仅支持照片和视频，已跳过 ' + skipped + ' 项'
		uni.showToast({ title, icon: 'none' })
	}
	return items
}
// #endif

function reason(error: unknown) {
	return isRecord(error) && typeof error.errMsg === 'string' ? error.errMsg : ''
}

export type MediaSource = 'album' | 'camera' | 'chat'

export async function pickMedia(source: MediaSource, count: number): Promise<StoryMedia[]> {
	if (count <= 0) return []
	const limit = Math.min(count,9)
	try {
		if (source === 'chat') {
			// #ifdef MP-WEIXIN
			return await chatMedia(limit)
			// #endif
			// #ifndef MP-WEIXIN
			throw new Error('请在微信小程序中从聊天选择')
			// #endif
		}
		// #ifdef MP-WEIXIN
		if (typeof wx.chooseMedia !== 'function') throw new Error('请升级微信后选择照片或视频')
		const files = await new Promise<UniNamespace.MediaFile[]>((resolve,reject) => {
			wx.chooseMedia({
				sourceType: [source], count: limit, sizeType: ['original'], mediaType: source === 'album' ? ['mix'] : ['image','video'], maxDuration: 60,
				success: res => resolve(res.tempFiles), fail: reject
			})
		})
		return files.slice(0,limit).map(file => ({
			id: '', kind: file.fileType, src: file.tempFilePath,
			thumb: file.fileType === 'video' ? file.thumbTempFilePath || '' : file.tempFilePath,
			durationMs: file.fileType === 'video' ? Math.round(file.duration * 1000) : 0
		}))
		// #endif
		// #ifndef MP-WEIXIN
		const choice = await uni.showActionSheet({ itemList: source === 'camera' ? ['拍照','拍视频'] : ['选择照片','选择视频'] })
		if (choice.tapIndex === 1) {
			const result = await uni.chooseVideo({ compressed: false, sourceType: [source], maxDuration: 60 })
			return [{ id: '', kind: 'video', src: result.tempFilePath, thumb: '', durationMs: Math.round(result.duration * 1000) }]
		}
		const result = await uni.chooseImage({ sizeType: ['original'], sourceType: [source], count: limit })
		const paths = [result.tempFilePaths].flat()
		return paths.slice(0,limit).map(src => ({ id: '', kind: 'image', src, thumb: src, durationMs: 0 }))
		// #endif
	} catch (error) {
		const message = reason(error)
		if (/cancel/i.test(message)) return []
		// #ifdef MP-WEIXIN
		if (source === 'chat') {
			if (/privacy|auth|deny|denied|permission/i.test(message)) throw new Error('未获授权，可改从手机相册选择')
			throw error instanceof Error ? error : new Error('无法打开微信聊天，请重试')
		}
		if (/auth|deny|denied|permission/i.test(message)) {
			const result = await uni.showModal({
				title: source === 'camera' ? '需要相机权限' : '需要相册权限',
				content: '可以先发布文字，也可以去设置中允许访问。', cancelText: '暂不', confirmText: '去设置'
			})
			if (result.confirm) await uni.openSetting()
			return []
		}
		// #endif
		throw error instanceof Error ? error : new Error('无法选择照片或视频，请重试')
	}
}

// 当前预览已下载的高清文件只在重新确认访问权限后复用。
export async function fullMedia(item: StoryMedia, localPath: string) {
	if (!item.id) return item.src
	if (!localPath) return downloadRecord(item.id)
	await request(`/images/${item.id}`, parseMedia)
	return localPath
}

export async function saveMedia(item: StoryMedia, available: () => boolean, localPath: string) {
	// #ifdef MP-WEIXIN
	const filePath = await fullMedia(item, localPath)
	if (!available()) return false
	return saveToAlbum(filePath, item.kind)
	// #endif
	// #ifndef MP-WEIXIN
	throw new Error('请在微信小程序中保存到相册')
	// #endif
}

export async function saveToAlbum(filePath: string, kind: 'image' | 'video') {
	// #ifdef MP-WEIXIN
	try {
		if (kind === 'video') await uni.saveVideoToPhotosAlbum({ filePath })
		else await uni.saveImageToPhotosAlbum({ filePath })
		return true
	} catch (error) {
		const message = reason(error)
		if (/cancel/i.test(message)) return false
		if (/auth|deny|denied|permission/i.test(message)) {
			const result = await uni.showModal({
				title: '需要保存到相册的权限', content: '允许写入相册后，再点一次保存。',
				cancelText: '暂不', confirmText: '去设置'
			})
			if (result.confirm) await uni.openSetting()
			return false
		}
		throw new Error('保存失败，请检查相册权限和剩余空间')
	}
	// #endif
	// #ifndef MP-WEIXIN
	throw new Error('请在微信小程序中保存到相册')
	// #endif
}

export async function editVideo(item: StoryMedia): Promise<StoryMedia> {
	// #ifdef MP-WEIXIN
	if (item.kind !== 'video') throw new Error('请选择视频')
	if (typeof wx.openVideoEditor !== 'function') throw new Error('当前微信版本不支持视频剪辑，请升级后再试')
	const filePath = await displayImage(item.src)
	try {
		const result = await new Promise<UniNamespace.OpenVideoEditorSuccessData>((resolve,reject) => {
			wx.openVideoEditor({ filePath, minDuration: '1', maxDuration: '60', success: resolve, fail: reject })
		})
		return {
			id: '', kind: 'video', src: result.tempFilePath, thumb: result.tempThumbPath || '',
			durationMs: result.duration
		}
	} catch (error) {
		if (/cancel/i.test(reason(error))) return item
		throw new Error('无法剪辑视频，请重新选择')
	}
	// #endif
	// #ifndef MP-WEIXIN
	throw new Error('请在微信小程序中剪辑视频')
	// #endif
}

type Transfer = {
	space: string
	src: string
	generation: number
	form?: Awaited<ReturnType<typeof uploadForm>>
	id?: string
	done?: boolean
	active?: Promise<string>
}
type Progress = (pct: number) => void

// 文件被从编辑器移除后，不再保留它的临时表单。重排、重试和业务提交失败都沿用同一份文件。
const transfers = new WeakMap<StoryMedia,Transfer>()

function checkScope(task: Transfer) {
	if (task.generation !== mediaGeneration.value) throw new Error('账号或空间已变化，请重新打开')
}

async function confirmUpload(task: Transfer, id: string) {
	function state(value: unknown) {
		const row = object(value)
		if (row.id !== id) return invalid()
		return str(row.state)
	}
	const deadline = Date.now() + 420000
	let confirm = true
	let delay = 1000
	while (Date.now() < deadline) {
		checkScope(task)
		let status: string
		try {
			status = confirm
				? await request(`/images/${id}/complete`,state,{ method: 'POST', data: {}, timeout: 60000 })
				: await request(`/images/${id}`,state)
		} catch (error) {
			if (!(error instanceof ApiError) || error.code !== 'image_busy') throw error
			status = 'processing'
		}
		checkScope(task)
		if (status === 'ready') return
		if (status !== 'processing' && status !== 'pending') {
			task.id = undefined
			throw new Error('文件无法处理，请更换照片或视频')
		}
		confirm = status === 'pending'
		await new Promise(resolve => setTimeout(resolve,delay))
		delay = Math.min(3000,delay + 500)
	}
	throw new Error('文件仍在处理，稍后重试会继续确认')
}

async function transfer(task: Transfer, video: boolean, progress: Progress) {
	if (!task.id) {
		if (!task.form || task.form.expires <= Date.now()) {
			task.form = await uploadForm(task.src,'record',task.space,video)
		}
		checkScope(task)
		await uploadFile(task.form,task.src,percent => {
			if (task.generation === mediaGeneration.value) progress(Math.floor(percent * .95))
		})
		checkScope(task)
		task.id = task.form.id
		task.form = undefined
	}
	progress(95)
	await confirmUpload(task,task.id)
	task.done = true
	progress(100)
	return task.id
}

export async function uploadMedia(space: string, item: StoryMedia, progress: Progress): Promise<string> {
	if (item.id) {
		progress(100)
		return item.id
	}
	if (item.durationMs > 60000) throw new Error('请将视频剪至 60 秒以内')
	const key = toRaw(item)
	let task = transfers.get(key)
	if (task && task.src === item.src && task.space === space) {
		checkScope(task)
		if (task.done && task.id) {
			progress(100)
			return task.id
		}
		if (task.active) return task.active
	} else {
		task = { src: item.src, space, generation: mediaGeneration.value }
		transfers.set(key,task)
	}
	try {
		task.active = transfer(task,item.kind === 'video',progress)
		return await task.active
	} catch (error) {
		if (error instanceof ApiError) {
			if ([404,410,422].includes(error.status) || error.code === 'original_missing' || error.code === 'upload_expired') transfers.delete(key)
			if (error.code === 'video_quota_exceeded') throw new Error('视频存储空间已满')
			if (error.code === 'image_quota_exceeded') throw new Error('上传次数或存储空间已达上限')
			if (error.status === 422) throw new Error('文件无法处理，请更换照片或视频')
			if (error.code === 'upload_expired') throw new Error('上传凭证已过期，请重试')
		}
		throw error
	} finally {
		task.active = undefined
	}
}
