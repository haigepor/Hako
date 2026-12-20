import { computed, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { ApiError } from '@/api/request'
import { getStopNotes, parseStopNotes, setMapDraft, setStopNote, type StopNote, type Arrangement, type Stop } from '@/api/travel'
import { failure, toast } from './actions'

// 游客缓存与账号、双人行程分开，登录时不自动上传本机的私人备注。
export function useStopNotes(route:string) {
	const auth = useAuthStore()
	const key = 'travel:guest:arrangements:'+route
	const notes = ref<Record<string,StopNote>>({})
	const draft = ref<{spots:number[]; version:number}>({spots:[],version:0})
	const loading = ref(false)
	const failed = ref(false)
	const saving = ref(false)
	const signedIn = computed(()=>!!auth.user)
	let ticket = 0
	async function load() {
		const request = ++ticket
		failed.value = false
		if (!route) return
		loading.value = true
		try {
			if (!signedIn.value && auth.hasSession) return
			const data = signedIn.value ? await getStopNotes(route) : parseStopNotes(uni.getStorageSync(key) || {items:[]})
			if (request !== ticket) return
			notes.value = Object.fromEntries(data.items.map(row=>[row.station,row]))
			draft.value = data.draft
		} catch {
			if (request === ticket) failed.value = true
		} finally {
			if (request === ticket) loading.value = false
		}
	}
	watch([()=>auth.user?.userId,()=>auth.hasSession],()=>{
		draft.value = { spots:[], version:0 }
		notes.value = {}
		void load()
	},{ immediate:true })
	const pending = computed(()=>!!route && (loading.value || saving.value || (auth.hasSession && !signedIn.value)))
	function apply(station:string, stop:Stop):Stop {
		const entry = notes.value[station]
		if (!entry) return stop
		const { minutes,at,note } = entry
		return { ...stop,minutes,at,note }
	}
	async function persist(write:(current:()=>boolean)=>Promise<void>) {
		if (pending.value || failed.value) return false
		saving.value = true
		const request = ticket
		try {
			await write(()=>ticket===request)
			return ticket===request
		} catch (error) {
			if (request !== ticket) return false
			if (error instanceof ApiError && ['stop_note_changed','map_draft_changed'].includes(error.code)) {
				notes.value = {}
				await load()
				toast('安排已在其他设备修改，请重新查看')
			} else if (!signedIn.value) toast('本机保存失败，请检查存储空间')
			else failure(error)
			return false
		} finally {
			saving.value = false
		}
	}
	function save(station:string,{minutes,at,note}:Arrangement) {
		if (!Number.isInteger(minutes) || minutes<1 || minutes>1440) {
			toast('停留时间为 1 至 1440 分钟')
			return false
		}
		const data = {station,minutes,at,note,version:notes.value[station]?.version || 0}
		return persist(async current=>{
			if (signedIn.value) {
				const saved = await setStopNote(route,data)
				if (current()) notes.value[station] = saved
			} else {
				const next = { ...notes.value,[station]:{...data,version:data.version+1} }
				uni.setStorageSync(key,{ items:Object.values(next),draft:draft.value })
				notes.value = next
			}
		})
	}
	function saveDraft(spots:number[]) {
		const version = draft.value.version
		return persist(async current=>{
			if (signedIn.value) {
				const saved = await setMapDraft(route,{ spots,version })
				if (current()) draft.value = saved
			} else {
				const next = { spots,version:version+1 }
				uni.setStorageSync(key,{ items:Object.values(notes.value),draft:next })
				draft.value = next
			}
		})
	}
	return { notes, draft, pending, failed, signedIn, load, apply, save, saveDraft }
}
