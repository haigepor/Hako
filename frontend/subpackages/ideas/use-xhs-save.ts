import { computed, ref } from 'vue'
import { onUnload } from '@dcloudio/uni-app'
import { downloadPath, mediaUrl, noWaterImage, type Note } from '@/api/xhs'
import { saveToAlbum } from '@/api/record-media'
import { downloadMedia, usePhotoFiles, type Animation } from './note-media'

// #ifdef MP-WEIXIN
declare const wx: { env: { USER_DATA_PATH: string } }

async function saveAnimation(path: string, ext: Animation) {
	const fs = uni.getFileSystemManager()
	const destPath = wx.env.USER_DATA_PATH + '/hako-motion-' + Date.now() + '.' + ext
	await new Promise<void>((resolve, reject) => fs.copyFile({
		srcPath: path, destPath, success: () => resolve(), fail: reject
	}))
	try {
		return await saveToAlbum(destPath, 'image')
	} finally {
		fs.unlink({ filePath: destPath })
	}
}
// #endif

export function preferredStream(item: Note) {
	const streams = item.video?.streams || []
	return streams.find(s => s.default) || [...streams].sort((a,b) => pixels(b) - pixels(a))[0]
}

type Stream = NonNullable<Note['video']>['streams'][number]
const pixels = (stream: Stream) => (stream.width || 0) * (stream.height || 0)

// 大文件可能超出预览代理的单次传输上限。仅播放失败时降档，不改保存画质。
export function lowerStream(item: Note, current: Stream) {
	return item.video?.streams.filter(s => s.url !== current.url && pixels(s) < pixels(current))
		.sort((a, b) => pixels(b) - pixels(a))[0]
}

// #ifdef H5
async function browserDownload(url: string, name: string) {
	const response = await fetch(url)
	if (!response.ok) throw new Error('下载失败')
	const file = await response.blob()
	if (!file.size) throw new Error('文件为空')
	const link = document.createElement('a')
	link.href = URL.createObjectURL(file)
	link.download = name
	link.click()
	setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
// #endif

export function useXhsSave() {
	const photoFile = usePhotoFiles()
	const pending = ref<{ index: number; total: number }>()
	const saving = computed(() => !!pending.value)
	const compactProgress = computed(() => {
		const file = pending.value
		if (!file) return ''
		return file.total > 1 ? file.index + '/' + file.total : '保存中'
	})
	const progress = computed(() => {
		if (!pending.value) return ''
		return pending.value.total > 1 ? '保存中 ' + compactProgress.value : '保存中…'
	})
	let unloaded = false
	onUnload(() => { unloaded = true })

	async function save(item: Note, kind: 'image' | 'video' | 'motion', index?: number) {
		if (saving.value) return
		const clip = kind === 'motion' ? item.images[index ?? 0]?.motionUrl : preferredStream(item)?.url
		const files = kind !== 'image' ? (clip ? [clip] : [])
			: item.images.filter((_,i) => index === undefined || i === index).map(photo => photo.url)
		if (!files.length) return uni.showToast({ title: '媒体暂不可用，请重新加载笔记', icon: 'none' })
		for (let done = 0; done < files.length;) {
			const src = files[done]
			try {
				if (unloaded) return
				pending.value = { index: done + 1, total: files.length }
				const archived = src.startsWith('/api/')
				const photo = kind === 'image' && !archived ? await photoFile(src) : undefined
				const url = photo?.animation ? photo.path : archived ? mediaUrl(src)
					: downloadPath(kind === 'image' ? await noWaterImage(src) : src)
				if (unloaded) return
				// #ifdef MP-WEIXIN
				if (photo?.animation) {
					if (!await saveAnimation(photo.path, photo.animation)) return
				} else {
					const filePath = await downloadMedia(url)
					if (unloaded || !await saveToAlbum(filePath, kind === 'image' ? 'image' : 'video')) return
				}
				// #endif
				// #ifdef H5
				const ext = kind !== 'image' ? '.mp4' : '.' + (photo?.animation || (archived ? 'webp' : 'jpg'))
				await browserDownload(url, 'hako-' + item.id + '-' + ((index ?? done) + 1) + ext)
				// #endif
				done++
			} catch {
				if (unloaded) return
				const title = kind !== 'image' ? '视频保存失败' : '第 ' + ((index ?? done) + 1) + ' 张保存失败'
				const retry = await uni.showModal({ title, content: '请检查网络和剩余空间，重试当前文件。', confirmText: '重试' })
				if (!retry.confirm) return
			} finally {
				pending.value = undefined
			}
		}
		let title = '已保存到相册'
		// #ifdef H5
		title = '已发起下载'
		// #endif
		if (!unloaded) uni.showToast({ title, icon: 'success' })
	}
	return { progress, compactProgress, saving, save, photoFile }
}
