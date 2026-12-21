import { invalidateReads } from '@/api/read-cache'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { current, type Invite, type Space } from '@/api/couples'
import { useAuthStore } from './auth'
import { resetMedia } from '@/api/images'
import { taste } from '@/api/kitchen'
import { showError } from '@/api/validation'
import { useDinner } from './dinner'

export const useSpace = defineStore('space', () => {
	const auth = useAuthStore()
	const dinner = useDinner()
	const demo = ref(false)
	const demoLogin = ref(false)
	const demoEmail = ref('xiaoman@example.com')
	const demoWechat = ref(true)
	const demoTablet = ref(true)
	const signedIn = computed(() => demo.value ? demoLogin.value : auth.signedIn)
	const pair = ref<Space | null>()
	const invitation = ref<Invite>()
	const waiting = ref(false)
	watch(invitation, (invite, _, cleanup) => {
		const remaining = invite ? Date.parse(invite.expiresAt) - Date.now() : 0
		waiting.value = remaining > 0
		if (!waiting.value) return
		const timer = setTimeout(() => { waiting.value = false }, remaining)
		cleanup(() => clearTimeout(timer))
	}, { flush: 'sync' })
	const failed = ref(false)
	const partnerAvatar = computed(() => pair.value?.partner.avatarUrl || '/static/life/yu.jpg')
	let revision = 0

	function update(value: Space | null) {
		revision++
		failed.value = false
		if (pair.value?.id !== value?.id) invalidateReads()
		pair.value = value
		if (!demo.value) dinner.switchSpace(value?.id || '')
		if (value) invitation.value = undefined
		dinner.partner = value?.settings.partnerAlias || value?.partner.nickname || '另一半'
		dinner.anniversary = value?.anniversary || ''
		dinner.customAnniversary = Boolean(value?.anniversary)
	}

	async function refresh() {
		if (!auth.signedIn || demo.value) return
		const version = ++revision
		failed.value = false
		try {
			const result = await current()
			if (version === revision) update(result)
		} catch {
			if (version === revision) failed.value = true
		}
	}

	function clear() {
		revision++
		failed.value = false
		pair.value = undefined
		invitation.value = undefined
		resetMedia()
		const tab = dinner.tab
		dinner.$reset()
		dinner.tab = tab
	}

	watch(() => auth.user, (user, previous) => {
		if (user?.userId !== previous?.userId) clear()
		if (!user) return
		dinner.me = user.nickname
		dinner.avatar = user.avatarUrl || '/static/life/man.jpg'
		dinner.signature = user.bio || ''
		dinner.birthday = user.birthday || ''
		const id = user.userId
		if (id === previous?.userId) return
		taste().then(result => { if (id === auth.user?.userId) dinner.$patch(result) }).catch(showError)
		dinner.partner = '另一半'
		dinner.anniversary = ''
		void refresh()
	}, { flush: 'sync' })

	function preview(state: 'off' | 'guest' | 'single' | 'paired') {
		if (auth.hasSession || auth.busy) return
		clear()
		demo.value = state !== 'off'
		if (demo.value) dinner.example()
		demoLogin.value = state === 'single' || state === 'paired'
		demoEmail.value = 'xiaoman@example.com'
		demoWechat.value = true
		demoTablet.value = true
		if (state === 'single') update(null)
		if (state === 'paired') update({
			id: 'preview', anniversary: '2025-06-01', daysTogether: 528,
			partner: { nickname: '阿屿', avatarUrl: null },
			settings: { partnerAlias: null, notifyMenu: true, shareTaste: true }
		})
	}

	return { demo, demoEmail, demoWechat, demoTablet, preview, signedIn, pair, invitation, waiting, failed, partnerAvatar, refresh, update }
})
