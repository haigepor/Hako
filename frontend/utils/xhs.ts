import type { Note } from '@/api/xhs'

// 只替换展示文案，搜索词、昵称查询和原文链接保留服务端原值。
export function displayText(value: string) {
	return value.replace(/小[红紅][书書]/g, 'haok')
}

export function noteBody(note: Note) {
	return note.desc.replace(/#([^#\n]+)\[话题\]#/g, (_, name: string) =>
		note.tags.includes(name) ? '' : '#' + name).trim()
}

export function openXhs(page: 'note' | 'author' | 'video', id: string) {
	const url = '/subpackages/ideas/' + page + '?id=' + encodeURIComponent(id)
	if (getCurrentPages().length >= 9) uni.redirectTo({ url })
	else uni.navigateTo({ url })
}

export function amount(value: number) {
	return value >= 10000 ? Number((value / 10000).toFixed(1)) + '万' : String(value)
}

export function meta(fields: Record<string, number | null | undefined>) {
	return Object.entries(fields).map(([label, value]) => value == null ? '' : amount(value) + ' ' + label)
		.filter(Boolean).join(' · ')
}

export function dateLabel(value: number | string | null) {
	if (typeof value === 'string') return value
	if (!value) return ''
	const date = new Date(value)
	return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('.')
}
