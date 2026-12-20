import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import sharp from 'sharp'
import { directory, imageDir, imageName } from './assets.ts'

const version = 'b227b896d650709aa345e639634ecd5c3358e607'
const raw = 'https://raw.githubusercontent.com/zkeq/vibe-cook-backend/' + version + '/'


async function download(url: string, size?: number) {
	const res = await fetch(url, { signal: AbortSignal.timeout(45000) })
	if (!res.ok) throw Error(res.status + ' ' + url)
	const bytes = Buffer.from(await res.arrayBuffer())
	if (size && bytes.length !== size) throw Error('图片长度与清单不符：' + url)
	return bytes
}

async function encodeImage(file: string, fetchImage: () => Promise<Buffer>) {
	const target = new URL(file, imageDir)
	if ((await stat(target).catch(() => null))?.size) return
	const tmp = new URL(file + '.tmp', imageDir)
	const overview = file.startsWith('overview_')
	await sharp(await fetchImage()).resize({ width: overview ? 1080 : 800, withoutEnlargement: true })
		.webp({ quality: overview ? 86 : 81, effort: 3 }).toFile(fileURLToPath(tmp))
	await rename(tmp, target)
}

async function parallel<T>(jobs: T[], worker: (job: T) => Promise<void>) {
	let index = 0, done = 0
	const failed: unknown[] = []
	await Promise.all(Array.from({ length: 8 }, async () => {
		while (index < jobs.length) {
			const job = jobs[index++]
			try {
				await worker(job)
			} catch (err) {
				console.error(String(err))
				failed.push(job)
			}
			if (++done % 100 === 0) console.log(done, '/', jobs.length)
		}
	}))
	if (failed.length) throw Error(failed.length + ' 项下载失败，重新运行可续传')
}

async function prepare() {
	await mkdir(imageDir, { recursive: true })
	for (const path of ['json/recipes.json', 'manifest.tsv', 'LICENSE']) {
		await writeFile(new URL(path.split('/').pop()!, directory), await download(raw + path))
	}
	const rows = (await readFile(new URL('manifest.tsv', directory), 'utf8')).trim().split(/\r?\n/).slice(1)
	const files = rows.map(line => {
		const [path, bytes] = line.split('\t')
		return { path, size: Number(bytes), file: imageName(path) }
	})
	console.log('Vibe Cook:', files.length)
	await parallel(files, async ({ path, size, file }) => {
		await encodeImage(file, async () => {
			try {
				return await download('https://cos.onmicrosoft.cn/cook/' + path, size)
			} catch {
				await wait(500)
				return download('https://media.githubusercontent.com/media/zkeq/vibe-cook-backend/' + version + '/images/' + path, size)
			}
		})
	})
}

await prepare()
