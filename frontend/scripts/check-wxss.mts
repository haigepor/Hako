import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { resolve, sep } from 'node:path'

const compiler = process.argv[2]
if (!compiler) throw new Error('请传入微信开发者工具的 wcsc 可执行文件路径')
const root = resolve(import.meta.dirname, '../unpackage/dist/build/mp-weixin')
const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
	.filter(file => file.endsWith('.wxss'))
	.map(file => './' + file.split(sep).join('/'))
if (!files.includes('./app.wxss')) throw new Error('请先构建微信小程序')

// 普通 uni-app 构建不会执行微信上传时的 WXSS 语法检查。
const result = spawnSync(compiler, ['-pc', String(files.length), ...files], {
	cwd: root, stdio: ['ignore', 'ignore', 'inherit']
})
if (result.error) throw result.error
if (result.status !== 0) process.exitCode = result.status ?? 1
else console.log('微信 WXSS 编译通过：' + files.length + ' 个文件')
