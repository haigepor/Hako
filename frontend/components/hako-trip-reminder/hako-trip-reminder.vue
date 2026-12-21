<template>
	<button v-if="state && (state.available || state.enabled)" class="row reminder" hover-class="none" :disabled="busy" @click="toggle">
		<hako-icon :name="state.enabled ? 'checkCircle' : 'bell'" :color="theme.accent" :size="18" />
		<text class="fill">出发前一天 20:00</text>
		<text class="accent">{{ busy && !prompt ? '处理中…' : state.enabled ? '取消提醒' : '开启微信提醒' }}</text>
	</button>
	<hako-subscription v-if="prompt" :state="prompt" @close="cancel" @confirm="confirm" />
</template>
<script setup lang="ts">
	import { ref, watch } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSubscription from '@/components/hako-subscription/hako-subscription.vue'
	import { useSubscription } from '@/composables/useSubscription'
	import { tripReminder } from '@/api/notifications'
	import { showError } from '@/api/validation'
	import { useTheme } from '@/composables/useTheme'
	const props = defineProps<{ spaceId:string; tripId:string; version:number; title:string }>()
	const { prompt, requestSubscription, confirm, cancel } = useSubscription()
	const { theme } = useTheme()
	const state = ref<Awaited<ReturnType<typeof tripReminder>>>()
	const busy = ref(false)
	let generation = 0
	watch(() => [props.spaceId,props.tripId,props.version], async () => {
		cancel()
		const current = ++generation
		state.value = undefined
		if (!props.spaceId || !props.tripId) return
		try {
			const data = await tripReminder(props.spaceId,props.tripId)
			if (generation === current) state.value = data
		} catch (e) { if (generation === current) showError(e) }
	}, { immediate:true })
	async function toggle() {
		if (busy.value || !state.value) return
		const current = generation
		const enabled = !state.value.enabled
		busy.value = true
		try {
			const { template } = state.value
			if (enabled && !await requestSubscription({
				template: () => template, subject: props.title, timing: '出发前一天 · 20:00（北京时间）'
			})) return
			if (current !== generation) return
			const result = await tripReminder(props.spaceId,props.tripId,{ version:props.version,enabled })
			if (current !== generation) return
			state.value = result
			uni.showToast({ title: result.enabled ? '已开启出发提醒' : '已取消出发提醒', icon: 'none' })
		} catch (e) { showError(e) }
		finally { busy.value = false }
	}
</script>
<style scoped>
	.row.reminder { box-sizing: border-box; width: 100%; min-height: 48px; font-size: 14px; gap: 8px; text-align: left; padding: 10px 12px; margin-top: 12px; border-radius: 16px; background: var(--tint); }
	.reminder .fill { flex: 1; }
</style>
