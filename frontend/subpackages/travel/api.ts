import { ApiError, request } from '@/api/request'
import { bool, invalid, list, num, object, str } from '@/api/validation'

function point(v: unknown) {
	const p = object(v)
	const latitude = num(p.latitude)
	const longitude = num(p.longitude)
	if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) invalid()
	return { latitude, longitude }
}
function place(v: unknown) {
	const p = object(v)
	return { ...point(p), name: str(p.name), address: str(p.address) }
}
function stop(v: unknown) {
	const s = object(v)
	return { place: place(s.place), minutes: num(s.minutes), at: str(s.at), note: str(s.note) }
}
function day(v: unknown) {
	const d = object(v)
	return { origin: d.origin === null ? null : place(d.origin), loop: bool(d.loop), stops: list(d.stops, stop) }
}
function trip(v: unknown) {
	const t = object(v)
	return {
		id:str(t.id), version:num(t.version), title:str(t.title), startDate:str(t.startDate), days:list(t.days,day),
		spaceId:t.spaceId === null ? null : str(t.spaceId), sharedId:t.sharedId == null ? null : str(t.sharedId),
		updatedAt:str(t.updatedAt)
	}
}
function board(v: unknown) {
	const b = object(v)
	return {
		roadEnabled: bool(b.roadEnabled),
		marks: list(b.marks, value => {
			const m = object(value)
			const kind = m.kind
			if (kind !== 'wish' && kind !== 'route' && kind !== 'like' && kind !== 'share') return invalid()
			return { kind, target: str(m.target), mine: bool(m.mine), place: kind === 'wish' ? place(m.place) : null }
		}),
		comments: list(b.comments, value => {
			const c = object(value)
			return { id: str(c.id), note: str(c.note), mine: bool(c.mine), content: str(c.content) }
		})
	}
}
function ok(v: unknown) {
	if (!bool(object(v).ok)) invalid()
}

export type Point = ReturnType<typeof point>
export type Place = ReturnType<typeof place>
export type Stop = ReturnType<typeof stop>
export type Day = ReturnType<typeof day>
export type Trip = ReturnType<typeof trip>
export type Draft = Pick<Trip, 'title' | 'startDate' | 'days'>
export type Board = ReturnType<typeof board>
export type Mark = { kind: 'wish'; place: Place } | { kind: 'route' | 'like' | 'share'; target: string }
export type Road = { points: Point[]; meters: number; minutes: number }
export type Pace = 'slow' | 'regular' | 'full'
export type PackingGroup = '证件' | '数码' | '日化' | '衣物' | '其他'
export type PackingOwner = 'me' | 'partner' | 'both'
export type PackingItem = { id: string; title: string; group: PackingGroup; owner: PackingOwner; checked: boolean }

function packingItem(value: unknown): PackingItem {
	const row = object(value)
	const group = str(row.group)
	const owner = str(row.owner)
	if (!['证件', '数码', '日化', '衣物', '其他'].includes(group)) invalid()
	if (!['me', 'partner', 'both'].includes(owner)) invalid()
	return {
		id: str(row.id),
		title: str(row.title),
		group: group as PackingGroup,
		owner: owner as PackingOwner,
		checked: bool(row.checked)
	}
}

function companion(value: unknown) {
	const row = object(value)
	const version = num(row.version)
	const budgetCents = num(row.budgetCents)
	if (!Number.isInteger(version) || version < 0 || !Number.isInteger(budgetCents) || budgetCents < 0) invalid()
	return {
		packing: list(row.packing, packingItem),
		visited: list(row.visited, str),
		budgetCents,
		version
	}
}
export type TripCompanion = ReturnType<typeof companion>

function parsedGuide(value: unknown) {
	const row = object(value)
	return {
		byAi: bool(row.byAi),
		provider: row.provider === undefined ? undefined : str(row.provider),
		cloudModel: row.cloudModel === undefined ? undefined : str(row.cloudModel),
		spots: list(row.spots, entry => {
			const item = object(entry)
			return {
				name: str(item.name),
				day: num(item.day),
				minutes: num(item.minutes),
				note: str(item.note)
			}
		})
	}
}
export type ParsedGuide = ReturnType<typeof parsedGuide>
export type ParsedGuideSpot = ParsedGuide['spots'][number]

function tripExpenses(value: unknown) {
	const row = object(value)
	return {
		startDate: str(row.startDate),
		endDate: str(row.endDate),
		budgetCents: num(row.budgetCents),
		totalCents: num(row.totalCents),
		mineCents: num(row.mineCents),
		partnerCents: num(row.partnerCents),
		count: num(row.count),
		breakdown: list(row.breakdown, entry => {
			const item = object(entry)
			return { category: str(item.category), amountCents: num(item.amountCents) }
		}),
		bills: list(row.bills, entry => {
			const item = object(entry)
			return {
				id: str(item.id),
				spentAt: str(item.spentAt),
				amountCents: num(item.amountCents),
				category: str(item.category),
				merchant: str(item.merchant),
				note: str(item.note),
				mine: bool(item.mine)
			}
		})
	}
}
export type TripExpenses = ReturnType<typeof tripExpenses>

export function parseGuide(text: string, city?: string) {
	return request('/travel/parse-guide', parsedGuide, {
		method: 'POST',
		cloud: true,
		data: city ? { text, city } : { text },
		timeout: 45000
	})
}

function plan(value:unknown, trip:Trip, count:number, size:number) {
	const row = object(value)
	const visits = new Set<number>()
	const empty = trip.days.flatMap((d,i) => d.stops.length ? [] : [i])
	const days = list(row.days, entry => {
		const d = object(entry)
		const stops = list(d.stops, item => {
			const s = object(item)
			const pick = num(s.pick), minutes = num(s.minutes), time = str(s.time)
			if (!Number.isInteger(pick) || pick < 0 || pick >= size || visits.has(pick)) invalid()
			if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) invalid()
			visits.add(pick)
			return { pick,time,minutes }
		})
		if (!stops.length || stops.length > 4) invalid()
		return { index:num(d.index),stops }
	})
	if (days.length !== count || days.some((d,i) => d.index !== empty[i]) || visits.size !== size) invalid()
	return { days,byAi:bool(row.byAi) }
}

export type Arrangement = Pick<Stop,'minutes'|'note'|'at'>
function stopNote(value:unknown) {
	const row = object(value)
	const minutes = num(row.minutes), at = str(row.at), note = str(row.note)
	const version = num(row.version)
	if (!Number.isInteger(minutes) || minutes<1 || minutes>1440 || !Number.isInteger(version) || version<1 ||
		(at && !/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) || [...note].length>500) invalid()
	return { station:str(row.station), minutes, at, note, version }
}
function mapDraft(value:unknown) {
	const row = object(value)
	const version = num(row.version), spots = list(row.spots,num)
	if (!Number.isInteger(version) || version<0 || spots.length>20 || new Set(spots).size!==spots.length ||
		spots.some(id=>!Number.isSafeInteger(id) || id<=0)) invalid()
	return { spots,version }
}
export function parseStopNotes(value:unknown) {
	const row = object(value)
	return { items:list(row.items,stopNote), draft:row.draft === undefined ? { spots:[], version:0 } : mapDraft(row.draft) }
}
export function setMapDraft(route:string, data:ReturnType<typeof mapDraft>) {
	return request(`/travel/map-drafts/${route}`,mapDraft,{method:'POST',data})
}
export type StopNote = ReturnType<typeof stopNote>
export function getStopNotes(route:string) {
	return request(`/travel/stop-notes/${route}`,parseStopNotes)
}
export function setStopNote(route:string, data:StopNote) {
	return request(`/travel/stop-notes/${route}`,stopNote,{method:'POST',data})
}

export function personalTrips() {
	return request('/travel/trips',v=>{
		const data = object(v)
		return { items:list(data.items,trip), roadEnabled:bool(data.roadEnabled) }
	})
}

export function shareTrip(spaceId:string, source:Trip) {
	return request(`/couples/${spaceId}/travel/trips/${source.id}/share`,trip,{
		method:'POST',data:{ version:source.version }
	})
}

export function travel(spaceId: string | null) {
	const url = spaceId === null ? '/travel' : `/couples/${spaceId}/travel` as const
	return {
		saveNote(t:Trip,day:number,index:number,{minutes,at,note}:Arrangement) {
			return request(`${url}/trips/${t.id}/stop-note`,trip,{method:'POST',data:{day,index,version:t.version,minutes,at,note}})
		},
		trips: () => request(`${url}/trips`, v => list(object(v).items, trip)),
		board: () => request(`${url}/board`, board),
		remove: (t: Trip) => request(`${url}/trips/${t.id}/delete`, ok, { method: 'POST', data: { version: t.version } }),
		save(draft: Draft, edit?: Trip) {
			const { title, startDate, days } = draft
			const body = { title, startDate, days }
			return edit
				? request(`${url}/trips/${edit.id}`, trip, { method: 'POST', data: { ...body, version: edit.version } })
				: request(`${url}/trips`, trip, { method: 'POST', data: body })
		},
		mark: (mark: Mark, active: boolean) => request(`${url}/marks`, ok, { method: 'POST', data: { ...mark, active } }),
		comment: (note: string, content: string) => request(`${url}/comments`, ok, { method: 'POST', data: { note, content } }),
		async itinerary(t:Trip, targets:string[], count:number, pace:Pace, ai:boolean) {
			const preview = (cloud:boolean) => request(`${url}/trips/${t.id}/itinerary`,
				v => plan(v,t,count,targets.length), {
					method:'POST',cloud,data:{ targets,count,pace,ai:cloud,version:t.version }
				})
			try { return await preview(ai) }
			catch (e) {
				if (!ai || !(e instanceof ApiError) || !['ai_unavailable','ai_not_configured','wechat_required',
					'ai_job_expired','travel_limit','recognition_busy'].includes(e.code)) throw e
				return preview(false)
			}
		},
		suggest(t: Trip, day: number, ai: boolean) {
			return request(`${url}/trips/${t.id}/suggestion`, v => {
				const s = object(v)
				const order = list(s.order, num)
				const n = t.days[day].stops.length
				if (new Set(order).size !== n || order.length !== n || order.some(i => !Number.isInteger(i) || i < 0 || i >= n)) invalid()
				return { order, byAi: s.byAi === undefined ? ai : bool(s.byAi), before: num(s.before), after: num(s.after) }
			}, { method: 'POST', cloud: ai, data: { day, ai, version: t.version }, timeout: 45000 })
		},
		road(points: Point[]) {
			return request(`${url}/road`, v => {
				const r = object(v)
				return { points: list(r.points, point), minutes: num(r.minutes), meters: num(r.meters) }
			}, { method: 'POST', data: { points: points.map(({latitude, longitude}) => ({latitude, longitude})) } })
		},
		getCompanion(tripId: string) {
			return request(`${url}/trips/${tripId}/companion`, companion)
		},
		saveCompanion(tripId: string, data: TripCompanion) {
			return request(`${url}/trips/${tripId}/companion`, companion, { method: 'POST', data })
		},
		expenses(tripId: string) {
			return request(`${url}/trips/${tripId}/expenses`, tripExpenses)
		}
	}
}
