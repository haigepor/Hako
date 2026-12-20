import { Agent, fetch } from 'undici'
import { redisAvailable } from '../public-cache.ts'
import { recipeCache } from './cache.ts'
import { sharedLists, sharedDetails } from './redis.ts'
import { type ListRoute, type RecipePage, pageKey, restoreLists, saveLists } from './list-snapshot.ts'
import { load } from 'cheerio'
import { setTimeout as delay } from 'node:timers/promises'
import { BusinessError } from '../../errors.ts'
import { canonical, displayName } from './model.ts'

const origin = 'https://www.douguo.com'
const mobileOrigin = 'https://m.douguo.com'
const cap = 2 * 1024 * 1024
const minute = 60000

// 小程序请求限时 20 秒。排队、重试和不同入口共用预算，为本地降级留出时间。
const requestBudget = 16500
const attemptTimeout = 8500
// 两站分别复用 HTTPS 连接，避免用户读完一道菜再翻页就重新建连。
// 实测冷建连可能超过 7 秒；已建立的连接在空闲 35 秒后仍可继续翻页。
const dispatcher = new Agent({ connections: 1, connectTimeout: 7800, keepAliveTimeout: minute, keepAliveMaxTimeout: minute })

// 主站和移动站的公开页面共用限速器，不转发客户端请求头、会话或页面令牌。
let nextStart = 0
let blockedUntil = 0
const denied = new Map<string, number>()

// 仅服务端保存匿名浏览会话，搜索之外的请求不带 Cookie。
type Session = { cookie: string; expiresAt: number }
let session: Session | undefined
let warming: Promise<Session> | undefined
class SessionExpired extends Error {}

// 固定来源、固定 Cookie；只保留公开搜索所需的匿名会话。Max-Age 优先于绝对日期。
export function updateSession(current: Session | undefined, headers: Pick<Headers, 'getSetCookie'>, now: number) {
	const field = headers.getSetCookie().find(c => c.startsWith('laravel_session='))
	if (!field) return current
	const cookie = field.split(';')[0]
	const seconds = /;\s*max-age=(-?\d+)(?:;|$)/i.exec(field)?.[1]
	const expires = /;\s*expires=([^;]+)/i.exec(field)?.[1]
	const expiresAt = seconds !== undefined ? now + Number(seconds) * 1000
		: expires ? Date.parse(expires) : Infinity
	if (cookie === 'laravel_session=' || !(expiresAt > now)) return undefined
	return { cookie, expiresAt }
}

type PageOptions = { mobile: true } | { guest?: Session; refreshable?: boolean }

async function page(path: string, deadline: number, options: PageOptions = {}) {
	const mobile = 'mobile' in options
	const guest = mobile ? undefined : options.guest
	const now = Date.now()
	if (blockedUntil > now || (denied.get(path) ?? 0) > now) {
		throw new BusinessError(503, 'recipes_rate_limited')
	}
	const start = Math.max(now, nextStart)
	// 只在请求预算内预留时隙。不同查询可以排队，相同查询由缓存层合并。
	if (deadline - start < 1000) throw new BusinessError(503, 'recipes_rate_limited')
	nextStart = start + 2100
	if (start > now) await delay(start - now)
	if (blockedUntil > Date.now()) throw new BusinessError(503, 'recipes_rate_limited')
	const remaining = deadline - Date.now()
	if (remaining <= 0) throw new BusinessError(502, 'recipes_unavailable')
	const res = await fetch((mobile ? mobileOrigin : origin) + path, {
		dispatcher, redirect: 'manual', signal: AbortSignal.timeout(Math.min(remaining, attemptTimeout)),
		headers: {
			Accept: 'text/html', 'Accept-Language': 'zh-CN,zh;q=0.9', 'User-Agent': 'Hako/1.0',
			...(guest ? { Cookie: guest.cookie } : {})
		}
	})
	if (!res.ok || !res.body || !res.headers.get('content-type')?.includes('text/html')) {
		await res.body?.cancel()
		// 旧响应不能清掉并发请求刚换到的新会话。
		if (res.status === 403 && guest && guest === session) session = undefined
		if (res.status === 403 && !mobile && options.refreshable) throw new SessionExpired()
		if (res.status === 429) {
			const retry = res.headers.get('retry-after')
			const until = retry && Date.parse(retry)
			blockedUntil = Math.max(Date.now() + minute, Number(retry) > 0 ? Date.now() + Number(retry) * 1000 : until || 0)
		}
		if (res.status === 403 || res.status === 429) {
			if (denied.size >= 128) denied.delete(denied.keys().next().value!)
			denied.set(path, Date.now() + 10 * minute)
			throw new BusinessError(503, 'recipes_restricted')
		}
		if (res.status === 404) throw new BusinessError(404, 'recipe_not_found')
		throw new BusinessError(502, 'recipes_unavailable')
	}
	const chunks: Uint8Array[] = []
	let length = 0
	for await (const chunk of res.body) {
		length += chunk.length
		if (length > cap) throw new BusinessError(502, 'recipes_unavailable')
		chunks.push(chunk)
	}
	if (!mobile && (path === '/' || guest && guest === session)) {
		session = updateSession(session, res.headers, Date.now())
	}
	return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
}

async function warmUpSession(deadline: number) {
	// 低频使用不定时唤醒；距过期不足一分钟时由下一次搜索刷新。
	if (session && session.expiresAt > Date.now() + minute) return session
	session = undefined
	warming ??= readPage('/', deadline).then(() => {
		if (!session) throw new BusinessError(502, 'recipes_unavailable')
		return session
	}).finally(() => { warming = undefined })
	return warming
}

async function searchPage(path: string, deadline: number) {
	const guest = await warmUpSession(deadline)
	try {
		return await readPage(path, deadline, { guest, refreshable: true })
	} catch (err) {
		if (!(err instanceof SessionExpired)) throw err
		return readPage(path, deadline, { guest: await warmUpSession(deadline) })
	}
}

// 未连上时只重新建连一次；收到 HTTP 拒绝、验证或限流响应不在这里重试。
async function readPage(path: string, deadline: number, options: PageOptions = {}) {
	for (let attempt = 0; ; attempt++) {
		try {
			return await page(path, deadline, options)
		} catch (err) {
			if (err instanceof BusinessError || err instanceof SessionExpired) throw err
			if (!(err instanceof Error)) throw err
			const cause = err.cause
			const noConnection = cause instanceof Error && 'code' in cause && cause.code === 'UND_ERR_CONNECT_TIMEOUT'
			const timeout = err.name === 'TimeoutError'
			if (!attempt && deadline - Math.max(nextStart, Date.now()) >= 1000 &&
				(noConnection || (timeout && path.startsWith('/jingxuan/')))) continue
			throw new BusinessError(502, 'recipes_unavailable')
		}
	}
}

function photo(src?: string) {
	const url = src?.replace(/^http:\/\//, 'https://').replace(/^\/\//, 'https://') ?? ''
	return /^https:\/\/cp1\.douguo\.com\/upload\/caiku\/[a-z0-9_./-]+\.(?:jpe?g|png|webp)$/i.test(url) ? url : ''
}

function clean(title: string) {
	const plain = title.replace(/#[^#]*#/g, '').replace(/^[\s—丨|/·]+/, '').trim()
	const short = plain.replace(/^.{2,18}[—丨～]+(?=.{3,}$)/,'')
	return displayName(short) || title.trim()
}

export function parseList(html: string, path = '') {
	const $ = load(html)
	const items = new Map<string, { id: string; name: string; key: string; cover: string; byline: string }>()
	const mobile = $('.feed-recipe .menu-content a.cooka')
	const cards = mobile.length ? mobile : path.startsWith('/jingxuan/')
		? $('a.cover[href*="/cookbook/"]') : $('.cook-list a.cook-img')
	cards.each((_, el) => {
		const a = $(el)
		const id = /^(?:https?:\/\/www\.douguo\.com)?\/cookbook\/(\d{1,16})\.html$/.exec(a.attr('href') ?? '')?.[1]
		if (!id) return
		const img = a.find('img').first()
		const cover = photo(img.attr('data-src')) || photo(img.attr('src'))
		const name = clean(a.find('.recipe-name').text().trim() || img.attr('alt') || a.attr('title') ||
			a.parent().find('.cookname, .name').first().text())
		const key = canonical(name)
		const author = mobile.length ? a.find('.recipe-auth') : a.closest('li').find('a.author, a.headicon')
		const byline = author.first().text().trim().slice(0,40)
		if (key && cover && !items.has(key)) items.set(key, { id: 'dg-' + id, name, key, cover, byline })
	})
	if (!items.size) throw new BusinessError(502, 'recipes_unavailable')
	const more = mobile.length ? !!$('a[href^="/caipu/"] .dg-next').length
		: $('a').toArray().some(el => $(el).text().trim() === '下一页' && !!$(el).attr('href'))
	return { items: [...items.values()], more }
}

export function parseDetail(html: string, path: string) {
	const $ = load(html)
	const name = clean($('h1').first().text())
	const materials = $('table.retamr td').toArray().map(cell => ({
		name: $(cell).find('.scname').text().trim(), unit: $(cell).find('.scnum').text().trim()
	})).filter(t => t.name)
	$('br').replaceWith('\n')
	const steps = $('.step .stepcont').toArray().map(el => {
		const step = $(el)
		const info = step.find('.stepinfo')
		const number = info.find('p').first()
		if (/^步骤\s*\d+$/.test(number.text().trim())) number.remove()
		const desc = info.text().trim().replace(/\s*\n\s*/g,'\n')
		const link = step.find('a').first()
		const img = photo(link.attr('data-origin')) || photo(link.attr('href')) || photo(step.find('img').attr('src'))
		return { title: '', desc, img }
	}).filter(step => step.desc)
	if (!name || !materials.length || !steps.length) throw new BusinessError(502, 'recipes_unavailable')
	const id = path.split('/').pop()!.split('.')[0]
	const tip = $('.tips p').first().text().split('做菜好吃都有技巧')[0].trim()
	const cover = photo($('img[src*="/upload/caiku/"]').first().attr('src'))
	return {
		id: 'dg-' + id, name, cover, author: $('a.author').first().text().trim(),
		sourceUrl: origin + path, grade: '', tip, materials, steps
	}
}

export function parseMobileDetail(html: string, path: string) {
	const $ = load(html)
	$('br').replaceWith('\n')
	const name = clean($('h1').first().text())
	const materials = $('.cate-list .catelink').toArray().map(el => ({
		name: $(el).find('.catename').text().trim(), unit: $(el).find('.catenum').text().trim()
	})).filter(item => item.name)
	const steps = $('.detail-step li').toArray().map(el => {
		const row = $(el)
		const desc = row.find('p').first().text().trim()
		const style = row.find('a.npic').attr('style')
		const img = photo(style?.match(/url\(\s*['"]?([^'")\s]+)/i)?.[1])
		return { title: '', desc, img }
	})
	if (!name || !materials.length || !steps.length || steps.some(step => !step.desc)) {
		throw new BusinessError(502, 'recipes_unavailable')
	}
	const tip = $('.dg-mtitle').filter((_, el) => $(el).text().trim() === '小贴士').first().next().text().split('做菜好吃都有技巧')[0].trim()
	return {
		id: 'dg-' + path.split('/').pop()!.split('.')[0], name, cover: photo($('.header_pic').first().attr('src')),
		author: $('a[href^="/u/"] p').first().text().trim(), sourceUrl: mobileOrigin + path,
		grade: '', tip, materials, steps
	}
}

const list = recipeCache<RecipePage>(200, 10 * minute, Date.now, saveLists, sharedLists)
let restored: Promise<void> | undefined
const detail = recipeCache<ReturnType<typeof parseDetail>>(100, 60 * minute, Date.now, undefined, sharedDetails)
const foodIndex = recipeCache<Map<string, string>>(1, 360 * minute)

// 仅所有可用入口都明确缺页才返回 404，避免另一个站点的 404 清空可用缓存。
export async function tryDouguo<T>(sources: (() => Promise<T>)[]): Promise<T> {
	let unavailable = false
	for (const read of sources) {
		try {
			return await read()
		} catch (err) {
			if (!(err instanceof BusinessError) || err.statusCode === 503) throw err
			if (err.statusCode !== 404) unavailable = true
		}
	}
	if (unavailable) throw new BusinessError(502, 'recipes_unavailable')
	throw new BusinessError(404, 'recipe_not_found')
}

export function douguoDetail(id: string) {
	return detail(id, () => {
		const path = '/cookbook/' + id + '.html'
		const deadline = Date.now() + requestBudget
		return tryDouguo([
			async () => parseMobileDetail(await readPage(path, deadline, { mobile: true }), path),
			async () => parseDetail(await readPage(path, deadline), path)
		])
	})
}

let indexRetryAt = 0
async function ingredientName(keyword: string) {
	const key = canonical(keyword)
	if (knownFoods.has(key)) return knownFoods.get(key)
	// 未知词才需要发现更多食材。队列繁忙时不抢占实际菜谱的请求时隙。
	if (Date.now() < indexRetryAt) return
	try {
		const index = await foodIndex('/shicai', async () => {
			if (nextStart > Date.now()) throw new BusinessError(503, 'recipes_rate_limited')
			const html = await readPage('/shicai', Date.now() + 2100)
			const $ = load(html)
			const names = new Map<string, string>()
			$('a[href^="/ingredients/"]').each((_, el) => {
				const name = decodeURIComponent($(el).attr('href')!.split('/')[2])
				if (name && !/[\\/]/.test(name)) names.set(canonical(name), name)
			})
			if (!names.size) throw new BusinessError(502, 'recipes_unavailable')
			return names
		})
		return index.data.get(key)
	} catch (err) {
		if (!(err instanceof BusinessError)) throw err
		if (err.statusCode !== 503) indexRetryAt = Date.now() + minute
	}
}

// 两站都按原始条数翻页，不能用去重后的列表长度计算偏移量。
export function searchPath(keyword: string, page: number, site: 'mobile' | 'desktop' = 'desktop') {
	const first = '/caipu/' + encodeURIComponent(keyword)
	if (page === 1) return first
	return first + (site === 'mobile' ? '/' + (page - 1) * 16 : '/0/' + (page - 1) * 20)
}

async function readList(route: ListRoute, keyword: string, n: number, deadline: number, warming = false): Promise<RecipePage> {
	const offset = n - 1
	let path: string
	if (route.site === 'featured') path = '/jingxuan/' + (offset ? offset * 24 : '')
	else if (route.site === 'ingredients') path = '/ingredients/' + encodeURIComponent(route.food) + '/' + offset * 20
	else path = searchPath(keyword, n, route.site)
	const options: PageOptions = route.site === 'mobile' ? { mobile: true } : {}
	const html = warming ? await page(path, deadline, options)
		: route.site === 'desktop' ? await searchPage(path, deadline) : await readPage(path, deadline, options)
	return { ...parseList(html, path), route }
}

// 预热每次最多发一个 GET，不预留队列位置，不走索引、会话和备用数据。
export async function warmRecipePage(term: string, n: number, previous?: ListRoute) {
	if (!sharedLists || !redisAvailable()) return
	const key = pageKey(term, n, previous)
	const stored = await sharedLists.get(key)
	if (stored && Date.now() - stored.time < 2 * 3600000) return { ...stored.data, reused: true }
	if (!redisAvailable() || list.pending(key) || nextStart > Date.now()) return
	const food = knownFoods.get(canonical(term))
	const route: ListRoute = previous ?? (!term ? { site: 'featured' }
		: food ? { site: 'ingredients', food } : { site: 'mobile' })
	if (route.site === 'desktop') return
	const data = await readList(route, term, n, Date.now() + attemptTimeout, true)
	const value = { time: Date.now(), data }
	await sharedLists.set(key, value)
	if (!redisAvailable()) return
	list.restore(key, value)
	return { ...data, reused: false }
}

export async function douguoList(keyword: string, page: number) {
	restored ??= restoreLists((key, value) => list.restore(key, value, true))
	await restored
	// 已知食材的同义词指向同一入口，分享同页结果；不同菜名保留原始搜索语义。
	const term = knownFoods.get(canonical(keyword)) ?? keyword
	// 首屏可能刷新后改走另一个入口，不能接上旧入口的分页缓存。
	const first = pageKey(term, 1)
	if (page > 1) await list.hydrate(first)
	const route = page > 1 ? list.peek(first)?.route : undefined
	const key = pageKey(term, page, route)
	return list(key, async () => {
		const deadline = Date.now() + requestBudget
		if (!term) return readList({ site: 'featured' }, term, page, deadline)
		// 翻页沿用首屏命中的站点，不重查索引，不把 16 条的偏移接到 20 条的列表上。
		if (route) return readList(route, term, page, deadline)

		const food = await ingredientName(term)
		const routes: ListRoute[] = [{ site: 'mobile' }, { site: 'desktop' }]
		if (food) routes.unshift({ site: 'ingredients', food })
		return tryDouguo(routes.map(source => () => readList(source, term, page, deadline)))
	})
}

export const ingredients = {
	chicken: '鸡肉', pork: '猪肉', beef: '牛肉', wings: '鸡翅', ribs: '排骨', shrimp: '虾',
	fish: '鱼', tofu: '豆腐', potato: '土豆', tomato: '西红柿', cabbage: '白菜', mushroom: '香菇'
}

const knownFoods = new Map(['鸡蛋', ...Object.values(ingredients)].map(name => [canonical(name), name]))
