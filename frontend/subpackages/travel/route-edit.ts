import type { Stop } from './api'

export function reordered<T>(items: T[], from: number, to: number) {
	const next = items.slice()
	const [moved] = next.splice(from, 1)
	next.splice(to, 0, moved)
	return next
}

function minutesAt(time: string) {
	const [hours, minutes] = time.split(':').map(Number)
	return hours * 60 + minutes
}

export function timeHint(at: string, duration: string, previous?: Stop, next?: Stop) {
	const stay = Number(duration)
	if (!Number.isInteger(stay) || stay < 1 || stay > 1440) return { warning: '请输入 1 至 1440 分钟' }
	if (!at) return
	const start = minutesAt(at)
	const end = start + stay
	const hour = String(Math.floor(end / 60) % 24).padStart(2, '0')
	const minute = String(end % 60).padStart(2, '0')
	const departure = (end >= 1440 ? '次日 ' : '') + hour + ':' + minute
	const overlapsPrevious = previous?.at && minutesAt(previous.at) + previous.minutes > start
	const overlapsNext = next?.at && end > minutesAt(next.at)
	const warning = overlapsPrevious && overlapsNext ? '与前后站时间重叠'
		: overlapsPrevious ? '与上一站时间重叠' : overlapsNext ? '晚于下一站到达时间' : ''
	return { departure, warning }
}
