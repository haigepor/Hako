<template>
	<hako-sheet :title="copy.title" @close="emit('close')">
		<view class="summary row">
			<view class="illustration center">
				<hako-icon v-if="failed" name="bell" :size="32" :color="theme.accent" />
				<image v-else class="bell-sprite" :src="artwork + 'life/objects.webp'" @error="failed = true" />
			</view>
			<view class="fill">
				<view class="subject">{{ state.subject }}</view>
				<view class="timing">{{ state.timing }}</view>
			</view>
		</view>
		<view class="explanation">{{ copy.hint }}</view>
		<view class="decisions">
			<button hover-class="none" class="pill cancel" @click="emit('close')">{{ copy.action ? '暂不开启' : '知道了' }}</button>
			<button v-if="copy.action" hover-class="none" class="pill" :disabled="state.busy" @click="emit('confirm')">
				{{ state.busy ? '请稍候…' : copy.action }}
			</button>
		</view>
	</hako-sheet>
</template>

<script setup lang="ts">
	import { computed, ref } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import type { SubscriptionPrompt } from '@/composables/useSubscription'
	import { useTheme } from '@/composables/useTheme'
	import { artwork } from '@/utils/artwork'

	const props = defineProps<{ state: SubscriptionPrompt }>()
	const emit = defineEmits<{ close: []; confirm: [] }>()
	const { theme } = useTheme()
	const failed = ref(false)
	const messages = {
		ask: { title: '微信提醒', hint: '通过微信「服务通知」发送一次，仅你可见。', action: '开启本次提醒' },
		bind: { title: '先绑定微信', hint: '在「账号与安全」绑定微信后，回来开启这次提醒。', action: '去绑定微信' },
		off: { title: '微信通知已关闭', hint: '在小程序设置中打开「接收订阅消息」，再回来确认本次提醒。', action: '去微信设置' },
		blocked: { title: '这类提醒已关闭', hint: '在微信设置的「订阅消息」中允许这类通知，再回来确认本次提醒。', action: '去微信设置' },
		declined: { title: '未开启本次提醒', hint: '你可以稍后再设置。如需现在开启，请在微信弹窗中选择「允许」。', action: '重新选择' },
		retry: { title: '微信授权未完成', hint: '暂时无法确认订阅结果，请检查网络后重试。', action: '重试' },
		unavailable: { title: '暂时无法订阅', hint: '这类微信提醒暂不可用，请稍后再试。', action: '' },
		loading: { title: '微信提醒', hint: '正在读取提醒设置…', action: '开启本次提醒' },
		loadFailed: { title: '未能读取提醒设置', hint: '请检查网络后重试。', action: '重新加载' },
		wechat: { title: '微信提醒', hint: '请在 Hako 微信小程序中开启本次提醒。', action: '' }
	}
	const copy = computed(() => messages[props.state.stage])
</script>

<style scoped>
	.summary { gap: 12px; background: var(--tint); padding: 14px 16px 14px 10px; margin-top: 4px; border-radius: 20px; }
	.illustration { flex: none; position: relative; overflow: hidden; width: 68px; height: 68px; mix-blend-mode: multiply; }
	.bell-sprite { position: absolute; width: 300%; height: 300%; max-width: none; top: -200%; left: 0; }
	.subject { font-size: 17px; line-height: 1.4; font-weight: 600; overflow-wrap: anywhere; }
	.timing { margin-top: 5px; font-size: 14px; color: #465267; line-height: 1.5; overflow-wrap: anywhere; }
	.explanation { font-size: 15px; color: #52525b; line-height: 1.6; margin: 16px 4px 0; }
	@media (max-width: 350px) {
		.illustration { width: 54px; height: 54px; }
		.summary { gap: 8px; }
	}
</style>
