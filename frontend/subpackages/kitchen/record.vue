<template>
	<view class="life journal" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<hako-header v-if="!editing || !store.scope || (id && !story)" :title="store.sample && !id ? '记录这顿饭' : id ? '记录详情' : '我们的日常'" />
		<hako-skeleton v-if="!store.scope && (auth.busy || (space.signedIn && space.pair === undefined && !space.failed))" layout="note" label="正在读取空间" />
		<hako-empty v-else-if="!store.scope && space.failed" :art="artwork + 'life/diary.webp'" title="双人空间加载失败" action="重新加载" @action="space.refresh" />
		<record-sample v-else-if="store.sample && !id" :dish="dish" :day="day" :date-id="dateId" />
		<hako-empty v-else-if="!store.scope" :art="artwork + 'life/diary.webp'"
			:title="id ? '在双人空间查看日常' : '一起记录每一天'" hint="开启双人空间，和另一半分享照片和日常。"
			:action="space.signedIn ? '进入双人空间' : id ? '登录查看' : '登录后记录'" @action="personal('space')" />
		<hako-empty v-else-if="missing" :art="artwork + 'life/diary.webp'" title="找不到这篇日常"
			hint="这篇日常可能已删除，或不在当前空间里。" action="查看所有记录" @action="home(2)" />
		<hako-empty v-else-if="failed && !story" failed title="日常加载失败" action="重新加载" @action="load" />
		<hako-skeleton v-else-if="id && !story" layout="note" label="正在读取日常" />
		<story-editor v-else-if="editing" :key="store.scope" :space="store.scope" :story="story"
			:day="day" :date-id="dateId" :anniversary="anniversary" :order-id="orderId" :revision="revision" @cancel="cancel" @saved="saved" />
		<template v-else-if="story">
			<button hover-class="none" v-if="failed || connection === 'retrying'" class="center sync" @click="load">
				同步中断，正在重连 · 点此刷新
			</button>
			<story-detail :key="story.id" :space="store.scope" :story="story" :focus="focus"
				@edit="beginEdit" @refresh="load" @deleted="deleted" />
		</template>
	</view>
</template>
<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { ref, watch } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import { useAuthStore } from '@/stores/auth'
	import { useDinner } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import { useTheme } from '@/composables/useTheme'
	import { back,home,personal } from '@/utils/navigation'
	import { detail,type Story } from '@/api/records'
	import { change } from '@/api/ideas'
	import { ApiError } from '@/api/request'
	import RecordSample from './record-sample.vue'
	import StoryEditor from './story-editor.vue'
	import StoryDetail from './story-detail.vue'

	const store = useDinner()
	const space = useSpace()
	const auth = useAuthStore()
	const { theme } = useTheme()
	const editing = ref(false)
	const story = ref<Story>()
	const missing = ref(false)
	const failed = ref(false)
	const dish = ref('')
	const day = ref('')
	const dateId = ref('')
	const anniversary = ref(false)
	const id = ref('')
	const orderId = ref('')
	const focus = ref('')
	const revision = ref(0)
	let activity: { id:string; space:string; completionId:string; version:number } | undefined
	let generation = 0
	onLoad(q => {
		id.value = q?.record || ''
		const stack = getCurrentPages()
		if (!id.value && stack[stack.length - 2]?.route === 'subpackages/ideas/detail' &&
			q?.ideaSpace && q.ideaSpace === store.scope && q.ideaId && /^[a-z0-9-]+$/.test(q.ideaId) &&
			q.completionId && /^[a-f0-9-]{36}$/.test(q.completionId) && /^\d+$/.test(q.ideaVersion || '')) {
			activity = { id:q.ideaId, space:q.ideaSpace, completionId:q.completionId, version:Number(q.ideaVersion) }
		}
		day.value = q?.day || ''
		dateId.value = q?.dateId || ''
		anniversary.value = !!day.value && !dateId.value && q?.anniversary === '1'
		orderId.value = q?.orderId || ''
		dish.value = q?.dish || ''
		focus.value = q?.preview || (q?.reply ? 'reply' : q?.second || q?.photoId ? 'second' : q?.manage ? 'manage' : '')
		editing.value = !id.value || q?.edit === '1'
		if (id.value && !/^[a-f0-9-]{36}$/.test(id.value)) missing.value = true
	})
	watch(() => store.scope,(_,previous) => {
		if (previous) {
			activity = undefined
			generation++
			story.value = undefined
			missing.value = true
			editing.value = false
		}
	}, { flush: 'sync' })
	async function load() {
		const version = ++generation
		try {
			const value = await detail(store.scope,id.value)
			if (version !== generation || (story.value && editing.value)) return true
			story.value = value
			if (value.draft) editing.value = true
			failed.value = false
			return true
		} catch (err) {
			if (version !== generation) return true
			if (err instanceof ApiError && err.status === 404) {
				if (err.code === 'couple_not_found') space.update(null)
				missing.value = true
				delete store.recordReplies[id.value]
				story.value = undefined
				return true
			}
			failed.value = true
			return false
		}
	}
	// 编辑时仍监听解除配对和媒体撤回，不用远端快照覆盖用户输入或编辑版本。
	const connection = useSpaceSync({ records: async () => {
		if (editing.value && (!id.value || story.value)) {
			revision.value++
			return true
		}
		return load()
	} }, () => !missing.value)
	function beginEdit() {
		generation++
		focus.value = ''
		editing.value = true
	}
	function cancel() {
		if (!story.value || story.value.draft) return back()
		editing.value = false
		void load()
	}
	async function saved(item:Story) {
		generation++
		if (item.draft) {
			uni.showToast({ title:'已存入草稿箱',icon:'none' })
			back()
			return
		}
		story.value = item
		id.value = item.id
		editing.value = false
		focus.value = ''
		void load()
		if (activity && activity.space === store.scope) {
			const target = activity
			activity = undefined
			try {
				await change(target.id, target.space, target.version, {
					action:'link', completionId:target.completionId, recordId:item.id
				})
				uni.showToast({ title:'已关联到活动',icon:'success' })
			} catch {
				uni.showToast({ title:'日常已保存，请返回活动手动关联',icon:'none',duration:3000 })
			}
			return
		}
		uni.showToast({ title:'已保存',icon:'success' })
	}
	function deleted() {
		delete store.recordReplies[id.value]
		if (getCurrentPages().length > 1) back()
		else home(2)
	}

	usePullRefresh(async () => {
		if (store.scope && id.value && !editing.value) await load()
	})
</script>
<style scoped>
	.journal { --ink: #18181b; --quiet: #71717a; background: var(--page-glow); min-height: 100vh; }
	.journal .sync { width: 100%; min-height: 44px; color: #99551c; font-size: 14px; }
</style>
