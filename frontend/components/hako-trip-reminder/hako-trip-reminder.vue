<template>
	<button v-if="state && (state.available || state.enabled)" class="row reminder" hover-class="pressed" :disabled="busy" @click="toggle">
		<hako-icon name="bell" :color="state.enabled ? theme.accent : '#65728b'" :size="18" />
		<text class="fill">出发前一天 20:00 提醒我</text>
		<text class="accent">{{ state.enabled ? '取消提醒' : '订阅' }}</text>
	</button>
</template>
<script setup lang="ts">
	import { ref, watch } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { tripReminder, subscribe } from '@/api/notifications'
	import { showError } from '@/api/validation'
	import { useAuthStore } from '@/stores/auth'
	import { useTheme } from '@/composables/useTheme'
	const props = defineProps<{ spaceId:string; tripId:string; version:number }>()
	const auth = useAuthStore()
	const { theme } = useTheme()
	const state = ref<Awaited<ReturnType<typeof tripReminder>>>()
	const busy = ref(false)
	let generation = 0
	watch(() => [props.spaceId,props.tripId,props.version], async () => {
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
			if (enabled && !auth.user?.wechatBound) throw new Error('请先在账号与安全中绑定微信')
			if (enabled && !state.value.template) throw new Error('行程提醒模板尚未配置')
			if (enabled && !await subscribe(state.value.template)) throw new Error('未获得微信授权，提醒未开启')
			if (current !== generation) return
			const result = await tripReminder(props.spaceId,props.tripId,{ version:props.version,enabled })
			if (current === generation) state.value = result
		} catch (e) { showError(e) }
		finally { busy.value = false }
	}
</script>
<style scoped>
	.life .reminder { min-height: 46px; font-size: 14px; gap: 8px; text-align: left; }
	.reminder .fill { flex: 1; }
</style>
