import { computed, ref } from 'vue'
import { onUnload } from '@dcloudio/uni-app'
import { downloadPath, mediaUrl, noWaterImage, type Note } from '@/api/xhs'
import { saveToAlbum } from '@/api/record-media'

export function preferredStream(item: Note) {
	const streams = item.video?.streams || []
	const pixels = (stream: typeof streams[number]) => (stream.width || 0) * (stream.height || 0)
	return streams.find(s => s.default) || [...streams].sort((a,b) => pixels(b) - pixels(a))[0]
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
	const progress = ref('')
	const saving = computed(() => !!progress.value)
	let unloaded = false
	onUnload(() => { unloaded = true })

	async function save(item: Note, kind: 'image' | 'video', index?: number) {
		if (saving.value) return
		const stream = preferredStream(item)
		const files = kind === 'video' ? (stream ? [stream.url] : [])
			: item.images.filter((_,i) => index === undefined || i === index).map(photo => photo.url)
		if (!files.length) return uni.showToast({ title: '媒体暂不可用，请重新加载笔记', icon: 'none' })
		for (let done = 0; done < files.length;) {
			const src = files[done]
			try {
				if (unloaded) return
				progress.value = files.length > 1 ? '保存中 ' + (done + 1) + '/' + files.length : '保存中…'
				const archived = src.startsWith('/api/')
				const url = archived ? mediaUrl(src) : downloadPath(kind === 'video' ? src : await noWaterImage(src))
				if (unloaded) return
				// #ifdef MP-WEIXIN
				const filePath = await new Promise<string>((resolve, reject) => {
					uni.downloadFile({
						url, timeout: 120000,
						success: res => res.statusCode === 200 && res.tempFilePath ? resolve(res.tempFilePath) : reject(),
						fail: reject
					})
				})
				if (unloaded || !await saveToAlbum(filePath, kind)) return
				// #endif
				// #ifdef H5
				const ext = archived ? '.webp' : kind === 'video' ? '.mp4' : '.jpg'
				await browserDownload(url, 'hako-' + item.id + '-' + ((index ?? done) + 1) + ext)
				// #endif
				done++
			} catch {
				if (unloaded) return
				const title = kind === 'video' ? '视频保存失败' : '第 ' + ((index ?? done) + 1) + ' 张保存失败'
				const retry = await uni.showModal({ title, content: '请检查网络和剩余空间，重试当前文件。', confirmText: '重试' })
				if (!retry.confirm) return
			} finally {
				progress.value = ''
			}
		}
		let title = '已保存到相册'
		// #ifdef H5
		title = '已发起下载'
		// #endif
		if (!unloaded) uni.showToast({ title, icon: 'success' })
	}
	return { progress, saving, save }
}
