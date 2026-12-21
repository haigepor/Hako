import type { Story } from '@/api/records'
import { createColumns } from '@/utils/waterfall'

export type JournalItem = Story | {
	id?: string
	title: string
	photo: string
	photos?: string[]
	time: string
	day?: string
}

function cardFor(item: JournalItem, index: number, today: string, yesterday: string) {
	const story = 'views' in item ? item : undefined
	const day = 'views' in item ? item.time : item.day || today
	const media = story?.views.flatMap(view => view.photos) ?? []
	const cover = media[0]
	const title = story
		? story.views.find(view => view.body)?.body || story.order?.dishes.map(dish => dish.name).join('、') || ''
		: item.title
	return {
		id: item.id || 'sample-' + index,
		story,
		month: day.slice(0, 7),
		date: day === today ? '今天' : day === yesterday ? '昨天' : Number(day.slice(5, 7)) + '月' + Number(day.slice(8)) + '日',
		title,
		photo: item.photo,
		ratio: cover?.aspectRatio,
		count: media.length,
		duration: cover?.kind === 'video' ? Math.ceil(cover.durationMs / 1000) : 0
	}
}

type Card = ReturnType<typeof cardFor>

// 只估算分列所需的高度。封面实际高度按原图比例渲染，不套用发现页的取景范围。
function cardHeight(card: Card, width: number) {
	const lines = Math.ceil(card.title.length * 14 / (width - 20))
	const content = card.photo
		? width / (card.ratio || 1) + (lines ? 8 + Math.min(lines, 2) * 20 : 0)
		: 60 + Math.min(lines, 5) * 22
	return content + (card.story?.location ? 22 : 0) + 44 + 10
}

// 接口按发生时间倒序返回。跨页的同一个月沿用前面卡片累计的列高。
export function storyMonths(items: JournalItem[], today: string, width: number) {
	const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10)
	const months = new Map<string, ReturnType<typeof createColumns<Card>>>()
	items.forEach((item, index) => {
		const card = cardFor(item, index, today, yesterday)
		let flow = months.get(card.month)
		if (!flow) {
			flow = createColumns<Card>()
			months.set(card.month, flow)
		}
		flow.push(card, cardHeight(card, width))
	})
	return Array.from(months, ([key, flow]) => ({
		key,
		label: key.slice(0, 4) + '年' + Number(key.slice(5)) + '月',
		columns: flow.columns
	}))
}
