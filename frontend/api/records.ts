import { request } from './request'
import { parseMedia } from './record-media'
import { list, num, object, str, bool } from './validation'

function author(raw: unknown) {
	const a = object(raw)
	return { id: str(a.userId), name: str(a.nickname), avatar: str(a.avatarUrl ?? '') }
}

function reply(raw: unknown) {
	const r = object(raw)
	return { id: str(r.id), body: str(r.body), author: author(r.author), createdAt: str(r.createdAt) }
}

export function parseOrder(raw: unknown) {
	const row = object(raw)
	return {
		id: str(row.id), mealDate: str(row.mealDate), slot: str(row.slot),
		dishes: list(row.dishes, rawDish => {
			const d = object(rawDish)
			return {
				dishId: str(d.dishId), name: str(d.name), portions: num(d.portions),
				coverImageId: d.coverImageId == null ? null : str(d.coverImageId), thumbnailUrl: str(d.thumbnailUrl ?? '')
			}
		})
	}
}

export type StoryOrder = ReturnType<typeof parseOrder>
export type Story = ReturnType<typeof parseStory>

export function menuForRecord(space: string, id: string) {
	return request(`/couples/${space}/records/orders?orderId=${encodeURIComponent(id)}`,
		value => list(value, parseOrder).find(menu => menu.id === id))
}

export function beijingDate(timestamp: string | number) {
	return new Date(new Date(timestamp).getTime() + 8 * 3600000).toISOString().slice(0,16).replace('T',' ')
}

export function parseStory(raw: unknown) {
	const row = object(raw)
	const views = list(row.views, rawView => {
		const view = object(rawView)
		return {
			mine: bool(view.mine), body: str(view.body), author: author(view.author),
			createdAt: str(view.createdAt), photos: list(view.photos,parseMedia)
		}
	})
	const media = views.flatMap(v => v.photos)
	const order = row.order ? parseOrder(row.order) : null
	const occurredAt = str(row.occurredAt)
	return {
		id: str(row.id), version: num(row.version), draft: bool(row.draft), mine: bool(row.mine),
		anniversaryDate: str(row.anniversaryDate ?? ''),
		occurredAt, updatedAt: str(row.updatedAt), location: str(row.location ?? ''), tags: list(row.tags,str),
		views, order, liked: bool(row.liked), favorite: bool(row.favorite),
		likeCount: num(row.likeCount), replyCount: num(row.replyCount), replies: list(row.replies ?? [],reply),
		dishes: order?.dishes.map(d => d.dishId) ?? [],
		title: views.map(v => v.body).filter(Boolean).join(' · ') || (media.some(m => m.kind === 'video') ? '视频日常' : media.length ? '照片日常' : '未写完的草稿'),
		photo: media[0]?.thumb ?? '', photos: media.map(m => m.kind === 'video' ? m.thumb : m.src),
		time: beijingDate(occurredAt).slice(0,10)
	}
}

export function timeline(space: string, offset = 0) {
	return request(`/couples/${space}/records?offset=${offset}&limit=20`,value => {
		const page = object(value)
		return { items: list(page.items,parseStory), total: num(page.total) }
	})
}

export function album(space: string, filters: Record<string,string|number>) {
	const query = Object.entries(filters).map(([key,v]) => key + '=' + encodeURIComponent(v)).join('&')
	return request(`/couples/${space}/records/album${query ? '?' + query : ''}`,value => {
		const page = object(value)
		return { total: num(page.total), items: list(page.items, raw => {
			const row = object(raw)
			return {
				recordId: str(row.recordId), occurredAt: str(row.occurredAt), author: author(row.author),
				favorite: bool(row.favorite), main: bool(row.main), position: num(row.position), photo: parseMedia(row.photo)
			}
		}) }
	})
}

export function detail(space: string, id: string) {
	return request(`/couples/${space}/records/${id}`,parseStory)
}

export async function removeStory(space: string, story: Story) {
	const path = story.mine ? '' : '/perspective'
	await request(`/couples/${space}/records/${story.id}${path}?confirm=true&version=${story.version}`,object,{ method:'DELETE' })
}

export function markStory(space: string, id: string, fields: { liked?:boolean; favorite?:boolean }) {
	return request(`/couples/${space}/records/${id}/marks`,raw => {
		const data = object(raw)
		return { liked:bool(data.liked), favorite:bool(data.favorite) }
	},{ method:'PUT',data:fields })
}

export function responses(space:string, id:string, offset:number) {
	return request(`/couples/${space}/records/${id}/replies?offset=${offset}`,v => list(v,reply))
}

export function respond(space:string, id:string, clientId:string, body:string) {
	return request(`/couples/${space}/records/${id}/replies`,v => str(object(v).id),{ method:'POST',data:{clientId,body} })
}

// 同一编辑会话的重试共用这个去重标识。
export function submissionId() {
	return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
		const n = Math.floor(Math.random()*16)
		return (c === 'x' ? n : (n & 3) | 8).toString(16)
	})
}
