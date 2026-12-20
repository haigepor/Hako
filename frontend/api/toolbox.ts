import { request } from './request'
import { num, object, str } from './validation'

export function toolboxSummary(spaceId: string) {
	return request(`/couples/${spaceId}/toolbox`, value => {
		const row = object(value)
		const next = row.next === null ? null : object(row.next)
		const trip = row.trip === null ? null : object(row.trip)
		return {
			netCents:num(row.netCents),
			next:next && { title:str(next.title), days:num(next.days) },
			trip:trip && { id:str(trip.id), title:str(trip.title) }
		}
	})
}
