import { readdirSync, readFileSync, statSync } from 'node:fs'
import { resolve, sep } from 'node:path'

const root = resolve(import.meta.dirname, '../unpackage/dist/build/mp-weixin')
const app: { lazyCodeLoading?: string; pages: string[]; subPackages: { root: string; pages: string[] }[] } =
	JSON.parse(readFileSync(resolve(root, 'app.json'), 'utf8'))
const packages = [{ root: '', pages: app.pages }, ...app.subPackages]
const totals = packages.map(pkg => ({
	name: pkg.root || '主包', pages: pkg.pages.length, bytes: 0, media: 0
}))

// 开发者工具工程配置不随业务代码上传。按路径归属计数，不把分包重复计入主包。
for (const name of readdirSync(root, { recursive: true, encoding: 'utf8', withFileTypes: false })) {
	if (/^project(?:\.private)?\.config\.json$/.test(name)) continue
	const file = statSync(resolve(root, name))
	if (!file.isFile()) continue
	const path = name.split(sep).join('/')
	const pkg = totals.find(item => path.startsWith(item.name + '/')) ?? totals[0]
	pkg.bytes += file.size
	if (/\.(webp|png|jpe?g|gif|svg|avif|mp3|wav|aac|m4a|ogg)$/i.test(path)) pkg.media += file.size
}

console.table(totals)
const sum = totals.reduce((n, pkg) => n + pkg.bytes, 0)
console.log('分包合计:', sum - totals[0].bytes, 'B；含主包:', sum, 'B（未压缩）')

const media = totals.reduce((n, pkg) => n + pkg.media, 0)
console.log('图片和音频合计:', media, 'B')
if (media > 200 * 1024) throw new Error('包内图片和音频超过 200 KiB，请检查新增静态资源')
if (app.lazyCodeLoading !== 'requiredComponents') throw new Error('微信组件未开启按需注入')
