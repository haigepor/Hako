import { cachedRead, invalidateReads, readLifetime } from './read-cache'
import { clearToken, getToken, saveToken } from '@/utils/session'

export const apiOrigin = __HAKO_LOCAL_API__ || 'https://api.haioup.top'

export class ApiError extends Error {
	constructor(
		public readonly status: number,
		public readonly code: string,
		message: string,
		public readonly requestId?: string
	) {
		super(message)
		this.name = 'ApiError'
	}
}

// #ifdef MP-WEIXIN
const environment = 'haige-d9gf1y7vl0d52bff4'
declare const wx: {
	cloud: {
		init(options:{ env:string }):void
		callFunction(options:{ name:string; data:{ ticket:string }; config:{ env:string } }):Promise<{ result:unknown }>
	}
}
let initialized = false
async function runCloud(ticket:string) {
	let response
	try {
		if (!initialized) {
			wx.cloud.init({ env:environment })
			initialized = true
		}
		response = await wx.cloud.callFunction({ name:'hakoAI',data:{ ticket },config:{ env:environment } })
	} catch {
		return request('/ai/resume',v => v,{ method:'POST',data:{ ticket },timeout:45000 })
	}
	const data = response.result
	if (!isRecord(data) || data.ok !== true) {
		const code = isRecord(data) && typeof data.code === 'string' ? data.code : 'ai_unavailable'
		throw new ApiError(502,code,'智能服务暂不可用')
	}
	return data.result
}
// #endif

type Options = {
	cloud?: boolean
	method?: UniNamespace.RequestOptions['method']
	data?: Record<string, unknown>
	timeout?: number
	onTask?: (task: UniNamespace.RequestTask) => void
} & (
	| { auth: 'public'; origin?: string }
	| { auth?: 'required' | 'login'; origin?: never }
)

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function header(headers: unknown, name: string) {
	if (!isRecord(headers)) return
	const key = Object.keys(headers).find(key => key.toLowerCase() === name)
	const value = key && headers[key]
	return typeof value === 'string' ? value : undefined
}

export async function request<T>(path: `/${string}`, parse: (value: unknown) => T, options: Options = {}): Promise<T> {
	const guest = options.auth === 'public'
	const reading = (!options.method || options.method === 'GET') && !options.data
	const ttl = reading && !options.onTask ? readLifetime(path, guest) : 0
	const fetch = () => send(path, options, raw => raw)
	if (!ttl) {
		const value = await send(path, options, parse)
		if (!reading) invalidateReads()
		return value
	}
	const key = [guest ? 'public' : 'member', options.origin || apiOrigin, !!options.cloud, path].join('|')
	const persistent = guest && /^\/(ideas\?|maps\/catalog\?|recipes\?)/.test(path) &&
		!/[?&](q|keyword|seed|spaceId|query)=[^&]/.test(path)
	return cachedRead(key, ttl, persistent, fetch, parse)
}

async function send<T>(path: `/${string}`, options: Options, parse: (raw: unknown) => T) {
	const auth = options.auth ?? 'required'
	const token = getToken()
	const headers: Record<string, string> = {}
	if (auth === 'required') {
		if (!token) throw new ApiError(401, 'UNAUTHORIZED', '请先登录')
		headers.Authorization = 'Bearer ' + token
	}
	// #ifdef MP-WEIXIN
	if (options.cloud && !__HAKO_LOCAL_API__) headers['X-Hako-AI'] = 'cloudbase'
	// #endif
	if (options.data) headers['Content-Type'] = 'application/json'
	// 微信和 H5 都可能给空 DELETE 自动添加 JSON 类型，Fastify 会因此尝试解析空正文。
	else if (options.method === 'DELETE') headers['Content-Type'] = 'text/plain'
	const origin = options.auth === 'public' && options.origin ? options.origin.replace(/\/$/, '') : apiOrigin
	const result = await new Promise<UniNamespace.RequestSuccessCallbackResult>((resolve, reject) => {
		const task = uni.request({
			url: origin + '/api' + path,
			method: options.method ?? 'GET',
			header: headers, data: options.data, timeout: options.timeout ?? 20000,
			success: resolve,
			fail({ errMsg }) {
				if (errMsg.includes('url not in domain list')) {
					reject(new ApiError(0, 'DOMAIN_NOT_ALLOWED', '请检查微信小程序的 request 合法域名'))
					return
				}
				reject(new ApiError(0, 'NETWORK_ERROR', '网络请求失败，请稍后重试'))
			}
		})
		options.onTask?.(task)
	})
	const { data, statusCode: status } = result
	const id = header(result.header, 'x-request-id')
	// 旧会话的迟到响应不能覆盖新登录，也不能使新会话失效。
	if (auth !== 'public' && token !== getToken()) {
		throw new ApiError(0, 'SESSION_CHANGED', '登录状态已变化', id)
	}
	if (status < 200 || status >= 300) {
		const body = isRecord(data) ? data : {}
		const code = typeof body.code === 'string' ? body.code
			: typeof body.error === 'string' ? body.error : 'HTTP_' + status
		if (auth === 'required' && status === 401 && (!path.startsWith('/auth/') || code === 'UNAUTHORIZED')) {
			clearToken()
		}
		throw new ApiError(status, code, typeof body.message === 'string' ? body.message : '请求失败：' + status, id)
	}
	let payload: unknown = data
	// #ifdef MP-WEIXIN
	if (options.cloud && isRecord(data) && typeof data.cloudTicket === 'string') {
		payload = await runCloud(data.cloudTicket)
		if (token !== getToken()) throw new ApiError(0,'SESSION_CHANGED','登录状态已变化',id)
	}
	// #endif
	const value = parse(payload)
	const next = header(result.header, 'set-auth-token')
	if (auth === 'login' && !next) throw new ApiError(status, 'TOKEN_MISSING', '登录响应缺少会话凭证', id)
	if (auth !== 'public' && next && next !== token) saveToken(next)
	return value
}
