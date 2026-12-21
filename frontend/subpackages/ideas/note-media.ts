import { onUnmounted } from 'vue'
import { mediaUrl } from '@/api/xhs'

export type Animation = 'gif' | 'webp'
export type LoadedPhoto = { path: string; animation?: Animation }

// 预览 URL 不带可靠的扩展名。VP8X 的动画标志位在第 21 字节。
function animation(data: string | ArrayBuffer): Animation | undefined {
	const header = typeof data === 'string' ? data : String.fromCharCode(...new Uint8Array(data))
	if (header.startsWith('GIF89a') || header.startsWith('GIF87a')) return 'gif'
	if (header.startsWith('RIFF') && header.slice(8,16) === 'WEBPVP8X' && (header.charCodeAt(20) & 2)) return 'webp'
}

export function downloadMedia(url: string) {
	return new Promise<string>((resolve, reject) => {
		uni.downloadFile({
			url, timeout: 120000,
			success: res => res.statusCode === 200 && res.tempFilePath ? resolve(res.tempFilePath) : reject(),
			fail: reject
		})
	})
}

async function loadPhoto(url: string): Promise<LoadedPhoto> {
	// #ifdef H5
	const response = await fetch(mediaUrl(url))
	if (!response.ok) throw new Error('图片加载失败')
	const blob = await response.blob()
	const bytes = await blob.slice(0,21).arrayBuffer()
	return { path: URL.createObjectURL(blob), animation: animation(bytes) }
	// #endif
	// #ifdef MP-WEIXIN
	const path = await downloadMedia(mediaUrl(url))
	const header = uni.getFileSystemManager().readFileSync(path, 'ascii', 0, 21)
	return { path, animation: animation(header) }
	// #endif
}

// 同一页的轮播、大图、保存共享一次下载；只缓存文件路径，不解码相邻动图。
export function usePhotoFiles() {
	const files = new Map<string, Promise<LoadedPhoto>>()
	onUnmounted(() => {
		// #ifdef H5
		for (const file of files.values()) void file.then(v => URL.revokeObjectURL(v.path), () => {})
		// #endif
		files.clear()
	})
	return (url: string) => {
		const cached = files.get(url)
		if (cached) return cached
		const file = loadPhoto(url).catch(error => {
			files.delete(url)
			throw error
		})
		files.set(url, file)
		return file
	}
}
