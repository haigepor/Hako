<template>
	<view class="stop-editor">
		<view class="editor-section">
			<view class="row schedule-row">
				<picker class="schedule-picker" mode="time" :value="at || '09:00'" @change="emit('at', String($event.detail.value))">
					<view class="between time-picker">
						<view class="row time-left">
							<view class="center icon-badge" :style="{ backgroundColor: theme.accent + '12' }">
								<hako-icon name="time" :size="15" :color="theme.accent" />
							</view>
							<text class="section-label">到达时间</text>
						</view>
						<view class="row time-val" :class="{ unset: !at }">
							{{ at || '不固定' }}<hako-icon name="down" :size="15" color="#71717a" />
						</view>
					</view>
				</picker>
				<button hover-class="none" v-if="at" class="center clear-time" @click="emit('at', '')">清除</button>
			</view>

			<view class="duration-block">
				<view class="between duration-head">
					<text class="section-label">预计停留</text>
					<view class="row custom-min">
						<input
							class="minutes" aria-label="自定义停留分钟数"
							type="number"
							maxlength="4"
							:value="duration"
							@input="onDuration"
						/>
						<text class="unit">分钟</text>
					</view>
				</view>
				<view v-if="hint" class="between time-hint">
					<text v-if="hint.departure">预计 {{ hint.departure }} 离开</text>
					<text v-if="hint.warning" class="warning">{{ hint.warning }}</text>
				</view>
				<view class="preset-grid">
					<button
						hover-class="none"
						v-for="item in durationPresets"
						:key="item.minutes"
						class="center preset-pill"
						:aria-pressed="Number(duration) === item.minutes"
						:style="Number(duration) === item.minutes ? { backgroundColor: theme.accent, color: '#fff', fontWeight: 600 } : undefined"
						@click="emit('duration', String(item.minutes))"
					>
						{{ item.label }}
					</button>
				</view>
			</view>
		</view>

		<view class="editor-section">
			<view class="between section-head">
				<text class="section-label">地点备注</text>
				<text class="counter">{{ note.length }}/500</text>
			</view>
			<view class="tag-row">
				<button v-for="tag in quickTags" :key="tag" hover-class="none" class="center tag-chip"
					:aria-pressed="hasTag(tag)" :style="hasTag(tag) ? { backgroundColor: theme.tint, color: theme.accent } : undefined"
					@click="toggleTag(tag)">{{ tag }}</button>
			</view>
			<textarea
				class="memo-box"
				:value="note"
				maxlength="500"
				placeholder="记下预约时段、拍照机位或想吃的招牌菜…"
				@input="onNote"
			/>
		</view>

		<view class="row visibility-note">
			<hako-icon :name="shared ? 'users' : 'lock'" :size="13" color="#9ca3af" />
			<text class="grow">{{ shared ? '双人行程中，双方都能查看和编辑' : signedIn ? '仅自己可见，加入双人行程时会一并带入' : '当前仅保存在本机，登录后可在多设备同步' }}</text>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { computed } from 'vue'
	import type { Stop } from './api'
	import { timeHint } from './route-edit'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'

	const props = defineProps<{ note: string; at: string; duration: string; signedIn?: boolean; shared?: boolean; previous?: Stop; next?: Stop }>()
	const hint = computed(() => timeHint(props.at, props.duration, props.previous, props.next))
	const emit = defineEmits<{ note: [value: string]; at: [value: string]; duration: [value: string] }>()
	const { theme } = useTheme()

	const durationPresets = [
		{ label: '30 分钟', minutes: 30 },
		{ label: '1 小时', minutes: 60 },
		{ label: '1.5 小时', minutes: 90 },
		{ label: '2 小时', minutes: 120 },
		{ label: '3 小时', minutes: 180 },
		{ label: '半天', minutes: 240 }
	]
	const quickTags = ['提前预约', '拍照打卡', '避开高峰', '带好证件', '适合傍晚']

	function onDuration(event: unknown) {
		const value = (event as { detail?: { value?: string | number } })?.detail?.value
		emit('duration', value == null ? '' : String(value))
	}

	function onNote(event: unknown) {
		const value = (event as { detail?: { value?: string } })?.detail?.value
		emit('note', value == null ? '' : String(value))
	}

	function hasTag(tag: string) {
		return props.note.split(/[、，,\s]+/).includes(tag)
	}

	function toggleTag(tag: string) {
		const current = props.note.trim()
		if (hasTag(tag)) {
			const next = current
				.replace(new RegExp(`(^|[、，,\\s]+)${tag}(?=[、，,\\s]|$)`), '')
				.replace(/^[、，,\s]+|[、，,\s]+$/g, '')
			emit('note', next)
			return
		}
		const next = current ? `${current}、${tag}` : tag
		if (next.length <= 500) emit('note', next)
	}
</script>

<style scoped>
	@import './travel.css';
	.stop-editor { display:flex; flex-direction:column; gap:18px; color:#18181b; }
	.section-label { font-size:15px; line-height:22px; font-weight:600; }
	.counter,.visibility-note { color:#71717a; font-size:12px; line-height:18px; }
	.schedule-picker { flex:1; min-width:0; }
	.time-picker { padding:0 14px 0 10px; min-height:52px; background:#f5f7fa; border-radius:16px; }
	.icon-badge { width:32px; height:32px; border-radius:11px; }
	.time-val { font-size:15px; font-weight:600; font-variant-numeric:tabular-nums; }
	.time-val.unset,.clear-time { font-size:14px; font-weight:400; color:#62626b; }
	.clear-time { height:44px; min-width:44px; }
	.duration-block { margin-top:12px; }
	.time-hint { flex-wrap:wrap; gap:3px; font-size:12px; line-height:18px; color:#46647f; margin:0 0 8px; }
	.warning { color:#a44506; font-weight:600; }
	.duration-head { margin-bottom:6px; }
	.custom-min { gap:5px; height:44px; font-size:13px; color:#71717a; }
	.minutes { height:44px; width:66px; text-align:center; font-size:16px; font-weight:600; color:#18181b; background:#f5f7fa; border-radius:14px; }
	.preset-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; }
	.preset-pill { height:44px; font-size:14px; border-radius:14px; color:#3f3f46; background:#f5f7fa; }
	.tag-row { display:flex; flex-wrap:wrap; gap:0 6px; margin:3px 0 4px; }
	.tag-chip { flex:auto; height:44px; min-width:54px; padding:0 4px; color:#52525b; font-size:12px; background:#f5f7fa; background-clip:padding-box; border:solid transparent; border-width:6px 0; box-sizing:border-box; border-radius:18px; }
	.memo-box { display:block; box-sizing:border-box; width:100%; height:88px; padding:12px 14px; line-height:1.6; font-size:14px; background:#f5f7fa; border-radius:16px; }
	.visibility-note { margin-top:-8px; gap:5px; }
</style>
