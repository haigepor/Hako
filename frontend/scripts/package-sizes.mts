import { readdirSync, readFileSync, statSync } from 'node:fs'
import { resolve, sep } from 'node:path'

const root = resolve(import.meta.dirname, '../unpackage/dist/build/mp-weixin')
const app: { pages: string[]; subPackages: { root: string; pages: string[] }[] } =
	JSON.parse(readFileSync(resolve(root, 'app.json'), 'utf8'))
const packages = [{ root: '', pages: app.pages }, ...app.subPackages]
const totals = packages.map(pkg => ({
	name: pkg.root || '主包', pages: pkg.pages.length, bytes: 0, images: 0
}))

// 开发者工具工程配置不随业务代码上传。按路径归属计数，不把分包重复计入主包。
for (const name of readdirSync(root, { recursive: true, encoding: 'utf8', withFileTypes: false })) {
	if (/^project(?:\.private)?\.config\.json$/.test(name)) continue
	const file = statSync(resolve(root, name))
	if (!file.isFile()) continue
	const path = name.split(sep).join('/')
	const pkg = totals.find(item => path.startsWith(item.name + '/')) ?? totals[0]
	pkg.bytes += file.size
	if (/\.(webp|png|jpe?g|gif|svg|avif)$/i.test(path)) pkg.images += file.size
}

console.table(totals)
const sum = totals.reduce((n, pkg) => n + pkg.bytes, 0)
console.log('分包合计:', sum - totals[0].bytes, 'B；含主包:', sum, 'B（未压缩）')
