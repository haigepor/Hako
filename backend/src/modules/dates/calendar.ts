const dayMs = 86400000

export function today() {
	return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
}

export function shift(day: string, days: number) {
	return new Date(Date.parse(day) + dayMs * days).toISOString().slice(0, 10)
}

// Clamp each occurrence independently: January 31 → February 28 → March 31.
export function occurrence(startDate: string, cadence: 'once' | 'yearly' | 'monthly', now: string) {
	let eventDate = startDate
	if (cadence !== 'once' && startDate < now) {
		const [, month, day] = startDate.split('-').map(Number)
		const [year, current] = now.split('-').map(Number)
		const candidate = (y: number, m: number) => {
			const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
			return new Date(Date.UTC(y, m - 1, Math.min(last, day))).toISOString().slice(0, 10)
		}
		eventDate = cadence === 'monthly' ? candidate(year, current) : candidate(year, month)
		if (eventDate < now) {
			eventDate = cadence === 'monthly' ? candidate(year, current + 1) : candidate(year + 1, month)
		}
	}
	return { eventDate, days: (Date.parse(eventDate) - Date.parse(now)) / dayMs }
}

export function reminderTime(eventDate: string, advance: number, time: string) {
	return new Date(shift(eventDate, -advance) + 'T' + time + ':00+08:00')
}
