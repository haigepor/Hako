import { BusinessError } from '../../errors.ts'
import type { Flow } from '../cloud-ai.ts'
import { distance } from './planner.ts'
import type { Day, Place } from './schema.ts'

const rhythms = {
	slow: { minutes:120, times:['10:00','14:30'] },
	regular: { minutes:90, times:['09:30','13:30','16:00'] },
	full: { minutes:60, times:['09:00','10:45','13:30','15:30'] }
}
export type Pace = keyof typeof rhythms
type Visit = { pick:number; time:string; minutes:number }
type Plan = { byAi:boolean; days:{ index:number; stops:Visit[] }[] }

export function wishKey(place:Place) {
	return [place.name.trim().toLowerCase(),place.latitude.toFixed(4),place.longitude.toFixed(4)].join(':')
}

// Keep all names, addresses, coordinates and trip dates out of both the model prompt
// and the cloud function result. Only the caller knows the selected places by index.
export async function* itinerary(days:Day[], places:Place[], count:number, pace:Pace, ai:boolean):Flow<Plan> {
	const { times,minutes } = rhythms[pace]
	const empty = days.flatMap((day,index) => day.stops.length ? [] : [index]).slice(0,count)
	const used = new Set(days.flatMap(day => day.stops.map(stop => wishKey(stop.place))))
	const keys = places.map(wishKey)
	if (keys.some(key => used.has(key)) || new Set(keys).size !== keys.length) throw new BusinessError(400,'duplicate_stop')
	if (count < 1 || empty.length !== count || places.length < count || places.length > count * times.length) {
		throw new BusinessError(400,'itinerary_capacity')
	}
	const nodes = [...places]
	const bases = empty.map(index => {
		const { origin,loop } = days[index]
		return { home:origin ? nodes.push(origin) - 1 : null,loop }
	})
	const matrix = nodes.map(a => nodes.map(b => distance(a,b)))
	const picks = places.map((_,i) => i)
	function length(groups:number[][]) {
		return groups.reduce((sum,group,i) => {
			const { home,loop } = bases[i]
			const path = home === null ? group : [home,...group,...(loop ? [home] : [])]
			return sum + path.slice(1).reduce((n,to,j) => n + matrix[path[j]][to],0)
		},0)
	}

	// Start each day from its own origin. Balance the number of visits, then
	// improve both grouping and ordering by exchanging pairs across all days.
	const remaining = [...picks]
	const local = bases.map(({ home },i) => {
		const size = Math.ceil(remaining.length / (count-i))
		const group:number[] = []
		for (let j=0; j<size; j++) {
			const from = group.at(-1) ?? home
			if (from !== null) remaining.sort((a,b) => matrix[from][a]-matrix[from][b])
			group.push(remaining.shift()!)
		}
		return group
	})
	let best = length(local)
	const slots = local.flatMap(group => group.map((_,index) => ({ group,index })))
	for (let pass=0; pass<picks.length; pass++) {
		const before = best
		for (const [i,a] of slots.entries()) {
			for (const b of slots.slice(i+1)) {
				const first = a.group[a.index], second = b.group[b.index]
				a.group[a.index] = second
				b.group[b.index] = first
				const meters = length(local)
				if (meters < best) best = meters
				else {
					a.group[a.index] = first
					b.group[b.index] = second
				}
			}
		}
		if (before === best) break
	}

	function schedule(groups:number[][],byAi:boolean):Plan {
		return { byAi,days:groups.map((group,i) => ({
			index:empty[i],stops:group.map((pick,j) => ({ pick,time:times[j],minutes }))
		})) }
	}
	if (ai && picks.length > 1) {
		const prompt = [
			'安排多日游。只返回 JSON 对象 {"days":[[地点编号,...],...]}，每天一个数组，按游览顺序排列。',
			'picks 中每个编号用且只用一次。按 bases 的天数与顺序分组，每天至少一站，站数相差最多一站。',
			'每天从 home 出发（null 则任选首站），loop 为真时回到 home。起点不写进 days。',
			'按 matrix 的米数合计每天相邻站及起终点的距离。尽量让相近地点同日游览，总距离不超过 best。',
			JSON.stringify({ picks,bases,matrix,best,times,minutes })
		].join('\n')
		const answer = yield { model:'hy4-flash',prompt }
		if (!answer.stop) {
			let groups:unknown
			try { groups = JSON.parse(answer.text)?.days } catch { return schedule(local,false) }
			if (Array.isArray(groups) && groups.length === count &&
				groups.every(group => Array.isArray(group) && group.length >= Math.floor(picks.length/count)
					&& group.length <= Math.ceil(picks.length/count) && group.every(i => picks.includes(i))) &&
				groups.flat().length === picks.length && new Set(groups.flat()).size === picks.length &&
				length(groups) <= best) return schedule(groups,true)
		}
	}
	return schedule(local,false)
}
