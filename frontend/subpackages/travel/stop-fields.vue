<template>
	<view class="stop-editor">
		<view class="editor-section">
			<view class="section-label">时间安排</view>
			<view class="row schedule-row">
				<picker class="schedule-picker" mode="time" :value="at || '09:00'" @change="emit('at', String($event.detail.value))">
					<view class="between time-picker">
						<view class="row time-left">
							<view class="center icon-badge" :style="{ backgroundColor: theme.accent + '12' }">
								<hako-icon name="time" :size="15" :color="theme.accent" />
							</view>
							<view class="time-copy">
								<view class="sub-label">到达 / 预约时间</view>
								<view class="time-val" :class="{ unset: !at }">{{ at || '不固定时间' }}</view>
							</view>
						</view>
						<hako-icon name="down" :size="14" color="#9ca3af" />
					</view>
				</picker>
				<button hover-class="none" v-if="at" class="center clear-time" @click="emit('at', '')">清除</button>
			</view>

			<view class="duration-block">
				<view class="between duration-head">
					<text class="sub-label">预计停留</text>
					<view class="row custom-min">
						<input
							class="minutes"
							type="number"
							maxlength="4"
							:value="duration"
							@input="onDuration"
						/>
						<text class="unit">分钟</text>
					</view>
				</view>
				<view class="preset-grid">
					<button
						hover-class="none"
						v-for="item in durationPresets"
						:key="item.minutes"
						class="center preset-pill"
						:class="{ active: Number(duration) === item.minutes }"
						:style="Number(duration) === item.minutes ? { backgroundColor: theme.accent + '12', borderColor: theme.accent, color: theme.accent } : undefined"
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
			<scroll-view scroll-x :show-scrollbar="false" class="tag-scroll">
				<view class="tag-row">
					<button
						hover-class="none"
						v-for="tag in quickTags"
						:key="tag"
						class="center tag-chip"
						:class="{ used: hasTag(tag) }"
						:style="hasTag(tag) ? { backgroundColor: theme.accent + '12', color: theme.accent, borderColor: theme.accent + '48' } : undefined"
						@click="toggleTag(tag)"
					>
						{{ tag }}
					</button>
				</view>
			</scroll-view>
			<textarea
				class="field memo-box"
				:value="note"
				maxlength="500"
				placeholder="记下预约时段、必拍机位、必吃招牌或避坑提醒…"
				@input="onNote"
			/>
		</view>

		<view class="row visibility-note">
			<hako-icon :name="shared ? 'users' : 'lock'" :size="13" color="#9ca3af" />
			<text class="grow">{{ shared ? '保存后与另一半共享，双人行程中均可查看编辑' : signedIn ? '仅自己可见，加入双人行程时会一并带入' : '当前仅保存在本机，登录后可在多设备同步' }}</text>
		</view>
	</view>
</template>

<script setup lang="ts">
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'

	const props = defineProps<{ note: string; at: string; duration: string; signedIn?: boolean; shared?: boolean }>()
	const emit = defineEmits<{ note: [value: string]; at: [value: string]; duration: [value: string] }>()
	const { theme } = useTheme()

	const durationPresets = [
		{ label: '30分', minutes: 30 },
		{ label: '1小时', minutes: 60 },
		{ label: '1.5小时', minutes: 90 },
		{ label: '2小时', minutes: 120 },
		{ label: '3小时', minutes: 180 },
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
		return props.note.includes(tag)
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
	.stop-editor { display: flex; flex-direction: column; gap: 12px; }
	.editor-section {
		padding-bottom: 14px;
		border-bottom: 1px solid #dfeaf6;
	}
	.editor-section:last-of-type { padding-bottom: 0; border-bottom: 0; }
	.section-head { margin-bottom: 8px; }
	.section-label { font-size: 12px; font-weight: 600; color: #627389; letter-spacing: .04em; margin-bottom: 8px; }
	.section-head .section-label { margin-bottom: 0; }
	.counter { font-size: 11.5px; color: #697f95; font-variant-numeric: tabular-nums; }
	.schedule-row { gap: 8px; }
	.schedule-picker { flex: 1; min-width: 0; }
	.time-picker {
		width: 100%;
		background: #f2f7fc;
		border: 1px solid #dfeaf6;
		border-radius: 15px;
		padding: 8px 11px;
		min-height: 48px;
		box-sizing: border-box;
	}
	.time-left { gap: 9px; min-width: 0; }
	.time-copy { min-width: 0; }
	.icon-badge { width: 30px; height: 30px; border-radius: 11px; flex: none; }
	.sub-label { font-size: 11.5px; line-height: 15px; color: #627389; }
	.time-val { font-size: 14.5px; line-height: 19px; font-weight: 600; color: #15263b; margin-top: 1px; font-variant-numeric: tabular-nums; }
	.time-val.unset { font-weight: 500; color: #697f95; }
	.clear-time {
		flex: none;
		height: 44px;
		padding: 0 12px;
		border-radius: 15px;
		background: #f2f7fc;
		border: 1px solid #dfeaf6;
		font-size: 12.5px;
		font-weight: 500;
		color: #627389;
	}
	.duration-block { margin-top: 11px; }
	.duration-head { margin-bottom: 8px; }
	.custom-min {
		background: #f2f7fc;
		border: 1px solid #dfeaf6;
		border-radius: 11px;
		padding: 0 9px;
		height: 32px;
		gap: 4px;
	}
	.minutes { width: 48px; text-align: right; font-size: 13.5px; font-weight: 600; color: #15263b; font-variant-numeric: tabular-nums; }
	.unit { font-size: 11.5px; color: #627389; }
	.preset-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
	.preset-pill {
		height: 34px;
		padding: 0 6px;
		border-radius: 11px;
		background: #ffffff;
		border: 1px solid #dfeaf6;
		font-size: 12.5px;
		font-weight: 500;
		color: #29415a;
		font-variant-numeric: tabular-nums;
		transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
	}
	.tag-scroll { white-space: nowrap; margin-bottom: 8px; }
	.tag-row { display: inline-flex; gap: 6px; padding-right: 4px; }
	.tag-chip {
		height: 28px;
		padding: 0 10px;
		border-radius: 18px;
		background: #f2f7fc;
		border: 1px solid #dfeaf6;
		font-size: 12px;
		color: #465d72;
		flex: none;
	}
	.tag-chip.used { font-weight: 600; }
	.memo-box {
		display: block;
		width: 100%;
		box-sizing: border-box;
		height: 72px;
		margin: 0;
		padding: 10px 11px;
		line-height: 1.5;
		font-size: 13.5px;
		color: #15263b;
		background: #f2f7fc;
		border: 1px solid #dfeaf6;
		border-radius: 15px;
	}
	.visibility-note {
		align-items: center;
		gap: 5px;
		font-size: 11.5px;
		line-height: 16px;
		color: #8c919e;
	}
</style>
