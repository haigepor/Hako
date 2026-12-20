import { apiOrigin } from '@/api/request'

const url = apiOrigin + '/api/fonts/MiSans-Regular.woff'

function unavailable() {
	console.warn('MiSans 加载失败，使用系统字体')
}

function register(source: string, fail: () => void, success?: () => void) {
	uni.loadFontFace({ global: true, family: 'MiSans', source: `url("${source}")`, success, fail })
}

// #ifdef MP-WEIXIN
declare const wx: { env: { USER_DATA_PATH: string } }

// 原版 WOFF 留在文件系统，只有注册字体时才读为 data URL，不占用键值存储。
const cachePath = wx.env.USER_DATA_PATH + '/hako-misans-regular-v1.woff'
const fontBytes = 5_427_584

function readFont(filePath: string, fail: () => void, success?: () => void) {
	uni.getFileSystemManager().readFile({
		filePath, encoding: 'base64', fail,
		success({ data }) {
			if (typeof data !== 'string' || data.length !== Math.ceil(fontBytes / 3) * 4) return fail()
			register('data:font/woff;base64,' + data, fail, success)
		}
	})
}

function download() {
	uni.downloadFile({
		url, fail: unavailable,
		success({ statusCode, tempFilePath }) {
			if (statusCode !== 200 || !tempFilePath) return unavailable()
			readFont(tempFilePath, unavailable, () => {
				uni.getFileSystemManager().copyFile({
					srcPath: tempFilePath, destPath: cachePath,
					fail: () => console.warn('MiSans 本次已加载，但未能保存到本机')
				})
			})
		}
	})
}
// #endif

export function loadMiSans() {
	// #ifdef MP-WEIXIN
	readFont(cachePath, download)
	// #endif
	// #ifndef MP-WEIXIN
	register(url, unavailable)
	// #endif
}
