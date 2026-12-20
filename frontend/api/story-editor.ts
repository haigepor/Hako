import { request } from './request'
import { list, object, str } from './validation'
import { parseOrder, parseStory, type Story, type StoryOrder } from './records'

export function storyOrders(space: string, offset: number, options?: { limit: number; slot: 'breakfast' | 'lunch' | 'dinner' | 'supper' }) {
	const query = options ? 'limit=' + options.limit + '&slot=' + options.slot : 'limit=50'
	return request(`/couples/${space}/records/orders?${query}&offset=${offset}`, raw => list(raw, parseOrder))
}

export function storyLabels(space: string, kind: 'places' | 'tags', q: string) {
	return request(`/couples/${space}/records/${kind}?q=${encodeURIComponent(q)}`,
		raw => list(raw, row => str(object(row).name)))
}

export type StoryInput = {
	body: string
	imageIds: string[]
	occurredAt?: string
	anniversaryDate?: string
	orderId: string | null
	orderSelection?: Omit<StoryOrder['dishes'][number], 'thumbnailUrl'>[]
	location: string | null
	tags: string[]
	draft: boolean
}

export function saveStory(space: string, clientId: string, story: Story | undefined, input: StoryInput,
	dateLink?: { dateId: string; day: string }) {
	const path = `/couples/${space}/records` as const
	if (!story) return request(path, parseStory, {
		method: 'POST', data: { clientId, ...input, ...(dateLink ? { dateLink } : {}) }
	})
	const version = story.version
	if (!story.mine) return request(`${path}/${story.id}/perspective`, parseStory, {
		method: 'PUT', data: { version, body: input.body, imageIds: input.imageIds }
	})
	return request(`${path}/${story.id}`, parseStory, { method: 'POST', data: { version, ...input } })
}
