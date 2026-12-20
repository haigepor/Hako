import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/postcss'
import { WeappTailwindcss } from 'weapp-tailwindcss/vite'

const root = __dirname
const isWeixin = process.env.UNI_PLATFORM === 'mp-weixin'
// HBuilderX 提供 uni 编译器，项目依赖只负责样式处理。
const compiler = createRequire(resolve(process.env.UNI_CLI_CONTEXT ?? process.cwd(), 'package.json'))
const uni = compiler('@dcloudio/vite-plugin-uni').default

// 仅供本机接口联调。只接受回环地址，单独隔离测试会话。
const localApi = process.env.HAKO_LOCAL_API
if (localApi && !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(localApi)) throw new Error('联调地址必须为 127.0.0.1')

export default {
	define: { __HAKO_LOCAL_API__: JSON.stringify(localApi || '') },
	plugins: [
		uni(),
		isWeixin && WeappTailwindcss({
			cssEntries: [resolve(root, 'styles/tailwind.css')],
			cssOptions: { rem2rpx: true }
		})
	],
	css: {
		postcss: { plugins: isWeixin ? [] : [tailwindcss({ base: root })] }
	}
}
