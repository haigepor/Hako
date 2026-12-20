import { request } from '@/api/request'
import { bool, invalid, list, num, object, str } from '@/api/validation'

export const kinds = ['anniversary','birthday','countdown'] as const
export const covers = ['calendar','house','cake','hearts','case','map','gift'] as const
export const cadences = ['once','monthly','yearly'] as const
export type Kind = typeof kinds[number]
export type Cover = typeof covers[number]
export type Cadence = typeof cadences[number]
export type Reminder = { advance: number | null; time: string }

function choice<T extends string>(keys: readonly T[], value: unknown) {
	return keys.find(key => key === value) ?? invalid()
}
function nullable(value: unknown) {
	return value === null ? null : str(value)
}
function location(value: unknown) {
	if (value === null) return null
	const v = object(value)
	return { name: str(v.name), address: str(v.address), latitude: num(v.latitude), longitude: num(v.longitude) }
}
function date(value: unknown) {
	const v = object(value)
	return {
		id: str(v.id), version: num(v.version), title: str(v.title), startDate: str(v.startDate), eventDate: str(v.eventDate),
		days: num(v.days), cadence: choice(cadences, v.cadence), kind: choice(kinds, v.kind),
		cover: choice(covers, v.cover), coverImageId: nullable(v.coverImageId), location: location(v.location),
		archived: bool(v.archived), enabled: bool(v.enabled), pinned: bool(v.pinned), tripId: nullable(v.tripId)
	}
}
function item(value: unknown) {
	const v = object(value)
	return { ...date(v), dueAt: nullable(v.dueAt), tripTitle: nullable(v.tripTitle), tripStart: nullable(v.tripStart) }
}
export type Day = ReturnType<typeof item>
export type Fields = Pick<Day,'title'|'startDate'|'cadence'|'kind'|'cover'|'coverImageId'|'location'|'pinned'>
export type Change = Partial<Fields & Pick<Day,'tripId'|'enabled'|'archived'>>

export function upcomingDates(space: string) {
	return request(`/couples/${space}/dates`, value => {
		const data = object(value)
		return {
			today: str(data.today), items: list(data.items, item), past: list(data.past, item),
			milestones: list(data.milestones, item), archived: list(data.archived, item)
		}
	})
}
export function createDate(space: string, data: Fields) {
	return request(`/couples/${space}/dates`, date, { method: 'POST', data })
}
export function updateDate(space: string, row: Day, change: Change) {
	return request(`/couples/${space}/dates/${row.id}`, date, { method: 'POST', data: { version: row.version, ...change } })
}
export function removeDate(space: string, row: Day) {
	return request(`/couples/${space}/dates/${row.id}?version=${row.version}&confirm=true`, value => {
		if (object(value).deleted !== true) invalid()
	}, { method: 'DELETE' })
}
export function saveReminder(space: string, row: Day, settings: Reminder) {
	return request(`/couples/${space}/dates/${row.id}/reminder`, value => nullable(object(value).dueAt), {
		method: 'PUT', data: { version: row.version, eventDate: row.eventDate, ...settings }
	})
}
export function dateRecords(space: string, id: string) {
	return request(`/couples/${space}/dates/${id}/records`, value => list(object(value).items, entry => {
		const row = object(entry)
		return { id: str(row.id), title: str(row.title), day: str(row.day) }
	}))
}

export function linkableTrips(space: string) {
	return request(`/couples/${space}/travel/trips`, value => list(object(value).items, v => {
		const row = object(v)
		return { id: str(row.id), title: str(row.title), startDate: str(row.startDate) }
	}))
}
