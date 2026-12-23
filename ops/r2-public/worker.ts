// The hako bucket itself must have no public domain or r2.dev endpoint.
type PublicObject = {
	body: ReadableStream<Uint8Array>
	size: number
	httpEtag: string
	writeHttpMetadata(headers: Headers): void
}
type Bindings = { HAKO: { get(key: string): Promise<PublicObject | null> } }

export default {
	async fetch(request: Request, env: Bindings): Promise<Response> {
		const url = new URL(request.url)
		const denied = { 'Cache-Control': 'no-store' }
		if (url.hostname !== 'r2-hako.haioup.top' || !['GET','HEAD'].includes(request.method)) {
			return new Response(null, { status: 403, headers: denied })
		}
		// Pass the exact validated key to R2. No decoding, redirects or bucket listings.
		const key = url.pathname.slice(1)
		if (!/^public\/(?:assets|avatars|share)\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*$/.test(key)) {
			return new Response(null, { status: 403, headers: denied })
		}
		const object = await env.HAKO.get(key)
		if (!object) return new Response(null, { status: 404, headers: denied })
		const headers = new Headers()
		object.writeHttpMetadata(headers)
		headers.set('ETag', object.httpEtag)
		headers.set('Content-Length', String(object.size))
		headers.set('X-Content-Type-Options', 'nosniff')
		headers.set('Content-Security-Policy', "default-src 'none'; sandbox")
		if (request.method === 'HEAD') {
			await object.body.cancel()
			return new Response(null, { headers })
		}
		return new Response(object.body, { headers })
	}
}
