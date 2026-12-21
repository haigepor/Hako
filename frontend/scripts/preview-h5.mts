import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'

const root = resolve(import.meta.dirname, '..', 'unpackage', 'dist', 'build', 'h5')
const version = 'v3'
const artPath = '/hako/ui/' + version + '/'
const localArt = resolve(import.meta.dirname, '..', '..', 'artwork', 'cdn', version)
const apiTarget = (process.env.HAKO_PROXY_TARGET?.trim() || 'https://api.haioup.top').replace(/\/+$/, '')
const artTarget = 'https://img.haioup.top' + artPath
const port = Number(process.env.PORT || 4173)

const mimeTypes: Record<string, string> = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'application/javascript; charset=utf-8',
	'.mjs': 'application/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.webp': 'image/webp',
	'.gif': 'image/gif',
	'.svg': 'image/svg+xml',
	'.woff': 'font/woff',
	'.woff2': 'font/woff2',
	'.mp4': 'video/mp4'
}

function sendFile(file: string, res: import('node:http').ServerResponse) {
	const type = mimeTypes[extname(file).toLowerCase()] || 'application/octet-stream'
	res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' })
	const stream = createReadStream(file)
	stream.on('error', () => { if (!res.destroyed) res.destroy() })
	res.on('close', () => stream.destroy())
	stream.pipe(res)
}

async function proxyRequest(
	targetUrl: string,
	req: import('node:http').IncomingMessage,
	res: import('node:http').ServerResponse,
	extraHeaders: Record<string, string> = {}
) {
	const headers = new Headers()
	for (const key of ['authorization', 'content-type', 'range', 'accept', 'accept-language', 'x-hako-ai']) {
		const val = req.headers[key]
		if (typeof val === 'string' && val) headers.set(key, val)
	}
	for (const [k, v] of Object.entries(extraHeaders)) headers.set(k, v)

	const method = req.method || 'GET'
	let body: Buffer | undefined
	if (method !== 'GET' && method !== 'HEAD') {
		const chunks: Buffer[] = []
		for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
		if (chunks.length) body = Buffer.concat(chunks)
	}

	const controller = new AbortController()
	const headerTimeout = setTimeout(() => controller.abort(), 35000)
	const abortOnClose = () => { if (!res.writableEnded) controller.abort() }
	req.on('close', abortOnClose)

	try {
		const upstream = await fetch(targetUrl, {
			method,
			headers,
			body,
			redirect: 'manual',
			signal: controller.signal
		})
		clearTimeout(headerTimeout)
		const outHeaders: Record<string, string> = {}
		for (const key of [
			'content-type', 'content-length', 'content-range', 'accept-ranges',
			'cache-control', 'content-disposition', 'set-auth-token', 'x-request-id'
		]) {
			const val = upstream.headers.get(key)
			if (val) outHeaders[key] = val
		}
		if (res.writableEnded || res.destroyed) return
		res.writeHead(upstream.status, outHeaders)
		if (upstream.body) {
			const stream = Readable.fromWeb(upstream.body as import('node:stream/web').ReadableStream)
			stream.on('error', () => { if (!res.destroyed) res.destroy() })
			res.on('close', () => {
				stream.destroy()
				controller.abort()
			})
			stream.pipe(res)
		} else {
			res.end()
		}
	} catch {
		clearTimeout(headerTimeout)
		if (!res.headersSent && !res.destroyed) {
			res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
			res.end(JSON.stringify({ error: 'proxy_failed' }))
		} else if (!res.destroyed) {
			res.destroy()
		}
	}
}

const server = createServer(async (req, res) => {
	const rawUrl = req.url || '/'
	const [pathname] = rawUrl.split('?')

	if (pathname.startsWith('/api/')) {
		await proxyRequest(apiTarget + rawUrl, req, res)
		return
	}

	if (pathname.startsWith(artPath)) {
		const rel = decodeURIComponent(pathname.slice(artPath.length))
		const localFile = resolve(localArt, rel)
		if (localFile.startsWith(localArt) && existsSync(localFile) && statSync(localFile).isFile()) {
			sendFile(localFile, res)
			return
		}
		await proxyRequest(artTarget + rel, req, res, { Referer: 'https://haioup.top/' })
		return
	}

	const rel = decodeURIComponent(pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, ''))
	let file = join(root, rel)
	if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) {
		file = join(root, 'index.html')
	}
	sendFile(file, res)
})

server.listen(port, '127.0.0.1', () => {
	console.log(`H5 preview proxy ready at http://127.0.0.1:${port} -> ${apiTarget}`)
})
