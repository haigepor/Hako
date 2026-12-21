import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { getReactions, react, type Reactions } from './discover'
import { useAuthStore } from '@/stores/auth'
import { account } from '@/utils/navigation'
import { failure } from './actions'

export function openNote(id: string, collected = false) {
	const url = '/subpackages/travel/note?id=' + id + (collected ? '&collection=1' : '')
	if (getCurrentPages().length >= 9) uni.redirectTo({ url })
	else uni.navigateTo({ url })
}

export const useNoteActions = defineStore('travel-notes', () => {
	const auth = useAuthStore()
	const states = ref<Record<string, Reactions>>({})
	const pending = ref<Record<string, boolean>>({})
	watch(() => auth.user?.userId, () => { states.value = {} }, { flush: 'sync' })

	async function update(id: string, kind?: 'like' | 'collect' | 'removeCollection') {
		if (pending.value[id]) return
		if (kind && !auth.signedIn) return account('login','resume=1')
		const user = auth.user?.userId
		pending.value[id] = true
		try {
			if (kind === 'removeCollection') {
				const next = await react(id, 'collect', true)
				if (user === auth.user?.userId) {
					states.value[id] = next
					return !next.collected
				}
				return
			}
			const current = (kind && states.value[id]) || await getReactions(id, !!user)
			if (user !== auth.user?.userId) return
			states.value[id] = current
			if (kind) {
				const next = await react(id, kind, kind === 'like' ? current.liked : current.collected)
				if (user === auth.user?.userId) states.value[id] = next
			}
		} catch (error) {
			if (kind) failure(error)
		} finally {
			delete pending.value[id]
		}
	}
	return { states, pending, update }
})
