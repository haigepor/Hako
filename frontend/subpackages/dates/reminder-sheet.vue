<template>
	<hako-sheet :title="custom ? '自定义提醒' : '提醒设置'" @close="emit('close')">
		<view class="muted subject">仅提醒我 · {{ title }}</view>
		<view class="options">
			<button hover-class="none" v-for="item in options" :key="item.label" :class="{ chosen: item.days === selected }" :aria-selected="item.days === selected" @click="selected = item.days">
				{{ item.label }}<hako-icon v-if="item.days === selected" name="check" :color="theme.accent" :size="14" />
			</button>
		</view>
		<view v-if="custom" class="between timing">
			<text>提前天数</text>
			<view class="row">
				<button hover-class="none" class="touch center soft" aria-label="减少一天" :disabled="invalid || !advance" @click="stepDays(-1)"><hako-icon name="minus" :color="theme.accent" /></button>
				<label class="amount center">
					<input v-model="days" type="number" maxlength="3" :adjust-position="true" />天
				</label>
				<button hover-class="none" class="touch center soft" aria-label="增加一天" :disabled="!invalid && Number(days) >= 365" @click="stepDays(1)"><hako-icon name="add" :color="theme.accent" /></button>
			</view>
		</view>
		<template v-if="advance !== null">
			<picker mode="time" :value="time" @change="time = $event.detail.value">
				<view class="between timing">提醒时间<view class="row muted">{{ time }}<hako-icon name="next" :size="15" color="#8591a7" /></view></view>
			</picker>
			<view v-if="invalid" class="preview invalid">提前天数请输入 0 到 365 之间的整数。</view>
			<view v-else class="preview row" :class="{ invalid: expired }">
				<hako-icon :name="expired ? 'time' : 'bell'" :color="expired ? '#bf2744' : theme.accent" :size="18" />
				<view class="fill">
					{{ format(day) }} {{ time }} · 北京时间
					<view v-if="expired">时间已过，请重新选择。</view>
				</view>
			</view>
		</template>
		<button hover-class="none" class="pill done" :disabled="invalid || expired" @click="emit('confirm', { advance, time })">{{ advance === null ? '不提醒' : subscribe ? '确认微信提醒时间' : '确定' }}</button>
	</hako-sheet>
</template>

<script setup lang="ts">
	import { computed, ref, type PropType } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import type { Reminder } from './api'
	import { describe, format } from './format'

	const props = defineProps({
		subscribe: Boolean,
		initial: { type: Object as PropType<Reminder>, required: true },
		eventDate: { type: String, required: true },
		title: { type: String, required: true }
	})
	const emit = defineEmits<{ confirm: [value: Reminder]; close: [] }>()
	const { theme } = useTheme()
	const time = ref(props.initial.time)
	const preset = [null, 0, 1, 3, 7]
	const selected = ref(preset.includes(props.initial.advance) ? props.initial.advance : -1)
	const custom = computed(() => selected.value === -1)
	const days = ref(String(props.initial.advance ?? 5))
	const invalid = computed(() => custom.value && (!/^\d{1,3}$/.test(days.value) || Number(days.value) > 365))
	const advance = computed(() => custom.value ? Number(days.value) : selected.value)
	function stepDays(delta: number) {
		const base = /^\d{1,3}$/.test(days.value) ? Number(days.value) : 0
		days.value = String(Math.max(0, Math.min(365, base + delta)))
	}
	const options = [...preset.map(days => ({ days, label: describe({ advance: days, time: '' }) })), { days: -1, label: '自定义' }]
	const day = computed(() => new Date(Date.parse(props.eventDate) - (advance.value || 0) * 86400000).toISOString().slice(0,10))
	const expired = computed(() => advance.value !== null && Date.parse(day.value + 'T' + time.value + ':00+08:00') <= Date.now())
</script>

<style scoped>
	.subject { word-break: break-all; font-size: 14px; color: #5f6a7e; }
	.options { display: flex; flex-wrap: wrap; gap: 8px; margin: 16px 0 8px; }
	.options button, .timing button { background: #f1f4fb; border-radius: 14px; }
	.options button { width: calc((100% - 16px) / 3); height: 46px; display: flex; align-items: center; justify-content: center; font-size: 14px; box-sizing: border-box; }
	.options button.chosen { background: var(--tint); border: 1px solid var(--accent); color: var(--accent); font-weight: 600; }
	.timing { min-height: 58px; }
	.timing .muted { color: #485a77; gap: 8px; }
	.timing button { width: 44px; height: 44px; border-radius: 50%; flex: none; }
	.timing button[disabled] { opacity: .45; }
	.amount { min-width: 74px; }
	.amount input { width: 38px; height: 44px; text-align: center; font-weight: 600; }
	.preview { font-size: 14px; line-height: 1.55; color: var(--accent); background: var(--tint); padding: 12px 14px; border-radius: 16px; gap: 8px; }
	.preview.invalid { color: #bf2744; background: #fff0f3; }
	.pill.done { margin-top: 22px; }
	@media (max-width: 350px) { .options button, .preview { font-size: 13px; } }
</style>
