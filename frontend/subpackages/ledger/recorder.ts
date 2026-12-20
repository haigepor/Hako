type Listener = {
	started: () => void
	frame: (bytes:ArrayBuffer) => void
	stopped: (path:string) => void
	failed: () => void
}

// 微信的 RecorderManager 是单例，在整个分包生命周期只绑定一次事件。
let manager: UniNamespace.RecorderManager | undefined
let active: Listener | undefined

export function record(listener:Listener) {
	if (active) return listener.failed()
	if (!manager) {
		manager = uni.getRecorderManager()
		manager.onStart(() => active?.started())
		manager.onFrameRecorded(({ frameBuffer,isLastFrame }) => {
			if (!isLastFrame && frameBuffer instanceof ArrayBuffer) active?.frame(frameBuffer)
		})
		manager.onStop(({ tempFilePath }) => {
			const current = active
			active = undefined
			if (tempFilePath) current?.stopped(tempFilePath)
			else current?.failed()
		})
		manager.onError(() => {
			const current = active
			active = undefined
			current?.failed()
		})
	}
	active = listener
	try {
		manager.start({ duration:45000,sampleRate:16000,numberOfChannels:1,encodeBitRate:48000,format:'mp3',frameSize:18 })
	} catch {
		active = undefined
		listener.failed()
	}
}

export function stopRecording() {
	if (active) manager?.stop()
}

export function audioFile(filePath:string) {
	return new Promise<string>((resolve,reject) => uni.getFileSystemManager().readFile({
		filePath,encoding:'base64',fail:reject,
		success:({ data }) => typeof data === 'string' ? resolve(data) : reject(new Error('录音文件读取失败'))
	}))
}
