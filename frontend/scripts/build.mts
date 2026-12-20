import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const platform = process.argv[2]
if (platform !== 'mp-weixin' && platform !== 'h5') {
	throw new Error('请选择 mp-weixin 或 h5')
}

const root = resolve(import.meta.dirname, '..')
const cli = resolve(process.env.HBUILDERX_HOME ?? 'D:/软件/HBuilderX', 'plugins/uniapp-cli-vite')
const modules = resolve(cli, 'node_modules')
const entry = resolve(modules, '@dcloudio/vite-plugin-uni/bin/uni.js')
if (!existsSync(entry)) {
	throw new Error('请将 HBUILDERX_HOME 设置为已安装 uniapp-cli-vite 的 HBuilderX 目录')
}

const result = spawnSync(process.execPath, [entry, 'build', '-p', platform], {
	cwd: cli,
	stdio: 'inherit',
	env: {
		...process.env,
		NODE_PATH: modules,
		UNI_CLI_CONTEXT: cli,
		UNI_INPUT_DIR: root,
		UNI_OUTPUT_DIR: resolve(root, 'unpackage/dist/build', platform)
	}
})
if (result.error) throw result.error
// HBuilderX can stop on a missing preprocessor without a failing exit code.
if (result.status === 0 && !existsSync(resolve(root, 'unpackage/dist/build', platform,
	platform === 'mp-weixin' ? 'app.json' : 'index.html'))) {
	throw new Error('编译未生成应用入口，请检查上方编译器提示')
}
process.exitCode = result.status ?? 1
