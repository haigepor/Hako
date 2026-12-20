import { request } from './request'
import { list, num, object, str } from './validation'
import { parseStory } from './records'

export type ArchiveFilters = {
	from?: string
	to?: string
	person?: 'me' | 'partner'
	media?: 'image' | 'video' | 'text'
	favorite?: 'true'
	withOrder?: 'true'
	tag?: string
	dishId?: string
}
export function archiveRecords(space: string, tab: 'calendar' | 'memories' | 'drafts' | 'search', filters: Record<string, string | number>) {
	const path = tab === 'drafts' || tab === 'memories' ? '/' + tab : ''
	const query = Object.entries(filters).map(([key,value]) => key + '=' + encodeURIComponent(value)).join('&')
	return request(`/couples/${space}/records${path}?${query}`, value => {
		const page = object(value)
		const date = page.anniversary == null ? null : object(page.anniversary)
		return {
			items: list(page.items,parseStory),
			total: num(page.total),
			mealCount: page.mealCount === undefined ? undefined : num(page.mealCount),
			anniversary: date && {
				years: num(date.years), start: str(date.start),
				recordId: date.recordId === null ? null : str(date.recordId)
			}
		}
	})
}

export function archiveCalendar(space: string, month: string) {
	return request(`/couples/${space}/records/calendar?month=${encodeURIComponent(month)}`, value => {
		const page = object(value)
		return Object.fromEntries(list(page.days, item => {
			const day = object(item)
			return [str(day.date), num(day.total)] as const
		}))
	})
}

export function archiveTags(space: string) {
	return request(`/couples/${space}/records/tags`, value => list(value, item => str(object(item).name)))
}

export function archiveSuggestions(space: string, q: string) {
	return request(`/couples/${space}/records/suggestions?q=${encodeURIComponent(q)}`, value =>
		[...new Set(list(value, item => str(object(item).name)))]
	)
}
