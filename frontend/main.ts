import { createSSRApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { loadMiSans } from './utils/font'

export function createApp() {
	const app = createSSRApp(App)
	app.use(createPinia())
	// 首个页面就绪后再读取 5 MB 字体，分包直达也只初始化一次。
	let fontStarted = false
	app.mixin({
		onReady() {
			if (fontStarted) return
			fontStarted = true
			loadMiSans()
		}
	})
	return { app }
}
