import type { ServerResponse } from 'node:http'

// The single API process wakes readers only after commit. PostgreSQL holds the
// authoritative cursor, so reconnects never depend on an in-memory event log.
function channel() {
	const listeners = new Map<string, Set<() => void>>()

	function notify(spaceId: string) {
		for (const wake of listeners.get(spaceId) ?? []) wake()
	}

	async function wait(spaceId: string, after: number, response: ServerResponse, read: () => Promise<number>) {
		const group = listeners.get(spaceId) ?? new Set()
		listeners.set(spaceId, group)
		let wake!: () => void
		const promise = new Promise<void>(resolve => { wake = resolve })
		group.add(wake)
		response.once('close', wake)
		const timer = setTimeout(wake, 10000)
		try {
			const current = await read()
			if (current !== after || response.destroyed) return current
			await promise
			return response.destroyed ? current : read()
		} finally {
			clearTimeout(timer)
			response.off('close', wake)
			group.delete(wake)
			if (!group.size) listeners.delete(spaceId)
		}
	}
	return { notify, wait }
}

export const mealUpdates = channel()
export const recordUpdates = channel()
