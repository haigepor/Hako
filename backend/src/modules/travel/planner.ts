import type { Flow } from '../cloud-ai.ts'
import { BusinessError } from '../../errors.ts'
import type { Day, Point } from './schema.ts'

function valid(point: Point) {
	return Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
		&& Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180
}

// 腾讯路线是纬、经交替的一维数组，仅第一对是绝对值。
export function decodeLine(input: unknown): Point[] {
	if (!Array.isArray(input) || input.length < 4 || input.length % 2 !== 0) throw new BusinessError(502, 'route_invalid')
	const result: Point[] = []
	for (let i = 0; i < input.length; i += 2) {
		const prev = result.at(-1)
		if (!Number.isFinite(input[i]) || !Number.isFinite(input[i + 1])) throw new BusinessError(502, 'route_invalid')
		const point = prev
			? { latitude: prev.latitude + input[i] / 1e6, longitude: prev.longitude + input[i+1] / 1e6 }
			: { latitude: input[i], longitude: input[i+1] }
		if (!valid(point)) throw new BusinessError(502, 'route_invalid')
		result.push(point)
	}
	return result
}

export async function road(points: Point[], key: string) {
	const coords = points.map(p => p.latitude + ',' + p.longitude)
	const url = new URL('https://apis.map.qq.com/ws/direction/v1/driving/')
	url.searchParams.set('key', key)
	url.searchParams.set('from', coords[0])
	url.searchParams.set('to', coords[coords.length - 1])
	if (coords.length > 2) url.searchParams.set('waypoints', coords.slice(1, -1).join(';'))
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error' })
		const body = await response.json()
		const route = body?.result?.routes?.[0]
		if (!response.ok || body.status !== 0 || !Number.isFinite(route?.duration) || !Number.isFinite(route?.distance)) {
			throw new BusinessError(502, 'route_failed')
		}
		return { points: decodeLine(route.polyline), meters: route.distance, minutes: route.duration }
	} catch (error) {
		if (error instanceof BusinessError) throw error
		throw new BusinessError(502, 'route_failed')
	}
}

export function distance(a: Point, b: Point) {
	const rad = Math.PI / 180
	const h = Math.sin((a.latitude - b.latitude) * rad / 2) ** 2
		+ Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin((a.longitude - b.longitude) * rad / 2) ** 2
	return Math.round(12742000 * Math.asin(Math.min(1, Math.sqrt(h))))
}

function constraints(day: Day) {
	const { origin, loop, stops } = day
	const original = stops.map((_, i) => i)
	const nodes: Point[] = stops.map(s => s.place)
	const home = origin ? nodes.push(origin) - 1 : null
	const matrix = nodes.map(a => nodes.map(b => distance(a,b)))
	function total(order: number[]) {
		const path = home === null ? order : [home, ...order, ...(loop ? [home] : [])]
		return path.slice(1).reduce((sum, to, i) => sum + matrix[path[i]][to], 0)
	}
	const fixed = original.filter(i => stops[i].at || (i === 0 && !origin) || (i === stops.length - 1 && !loop))
	// 预约是分段边界；不把任何地点从预约前移到预约后。
	const group = original.map(i => fixed.filter(j => j < i).length)
	const prompt = () => [
		'你是路线排序器。返回一个 JSON 对象，唯一字段 order 是从 0 开始的整数数组。不要附加解释。',
		'按访问顺序对相邻两站的 matrix[起点][终点] 米数求和，使总路程最短，不是按编号排序。',
		'order 必须是 original 的完整排列。只固定 fixed 里的位置，允许交换同一段内的其他站点，不能跨越固定站。',
		'home 非空时从 home 出发，loop 为真则还要回到 home。不要把 home 写入 order。',
		'比较原顺序和交换两站的距离，选择总路程最短的可行方案。',
		JSON.stringify({ matrix, original, home, loop, fixed })
	].join('\n')
	return { original, fixed, group, total, prompt }
}

export async function optimize(day: Day, suggest?: (prompt: string) => Promise<string>) {
	const { original, fixed, group, total, prompt } = constraints(day)
	const { stops } = day
	let order = [...original]
	if (suggest) {
		const response = await suggest(prompt())
		let result
		try { result = JSON.parse(response)?.order } catch { throw new BusinessError(502, 'suggestion_invalid') }
		if (!Array.isArray(result) || result.length !== original.length || new Set(result).size !== original.length
			|| result.some((v, i) => !Number.isInteger(v) || group[v] !== group[i] || (fixed.includes(i) && v !== i))) {
			throw new BusinessError(502, 'suggestion_invalid')
		}
		order = result
	} else {
		for (let pass = 0; pass < stops.length; pass++) {
			let best = order
			for (const i of original) {
				if (fixed.includes(i)) continue
				for (let j = i + 1; j < stops.length && !fixed.includes(j); j++) {
					const candidate = [...order.slice(0,i), ...order.slice(i,j+1).reverse(), ...order.slice(j+1)]
					if (total(candidate) < total(best)) best = candidate
				}
			}
			if (best === order) break
			order = best
		}
	}
	return { order, before: total(original), after: total(order) }
}

type Suggestion = Awaited<ReturnType<typeof optimize>> & { byAi:boolean }

export async function* recommend(day:Day): Flow<Suggestion> {
	const local = await optimize(day)
	const prompt = constraints(day).prompt() + '\n原路线为 ' + local.before + ' 米，目标不超过 ' + local.after + ' 米。'
	for (const model of ['hy4-flash','hy4'] as const) {
		const answer = yield { model,prompt }
		if (answer.stop) break
		try {
			const result = await optimize(day,async () => answer.text)
			if (result.after <= local.after) return { ...result, byAi:true }
		} catch (error) {
			if (!(error instanceof BusinessError)) throw error
		}
	}
	return { ...local, byAi:false }
}
