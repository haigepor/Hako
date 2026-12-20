<template>
	<view class="travel" :style="{ '--accent':theme.accent }">
		<view class="between note-label">
			<text class="strong">备注与安排</text><text class="hint">{{ note.length }}/500</text>
		</view>
		<textarea class="field memo-input" maxlength="500" v-model="noteValue" placeholder="例如：提前预约门票，在东门集合" />
		<view class="schedule">
			<view class="row schedule-row">
				<picker class="grow" mode="time" :value="at || '09:00'" @change="emit('at',String($event.detail.value))">
					<view class="between touch"><text>预约时间</text><view class="row accent">{{ at || '选择时间' }}<hako-icon name="next" :color="theme.accent" :size="14" /></view></view>
				</picker>
				<button hover-class="none" v-if="at" class="touch hint" @click="emit('at','')">清除</button>
			</view>
			<view class="between schedule-row">
				<text>停留时长</text><view class="row"><input class="minutes" type="number" maxlength="4" v-model="minuteValue" /><text class="hint">分钟</text></view>
			</view>
		</view>
		<view class="hint">{{ shared ? '两人可见。保存后需重新设置行程提醒。' : signedIn ? '仅自己可见，不会同步到双人行程。' : '仅保存在本机。' }}</view>
	</view>
</template>

<script setup lang="ts">
	import { computed } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	const props = defineProps<{ note:string; at:string; duration:string; shared?:boolean; signedIn:boolean }>()
	const emit = defineEmits<{ note:[value:string]; at:[value:string]; duration:[value:string] }>()
	const noteValue = computed({ get:()=>props.note, set:(value:string)=>emit('note',value) })
	const minuteValue = computed({ get:()=>props.duration, set:(value:string)=>emit('duration',value) })
	const { theme } = useTheme()
</script>

<style scoped>
	@import './travel.css';
	.note-label { margin-top:6px; }
	.travel textarea.memo-input { width:100%; height:100px; line-height:1.55; margin-bottom:12px; }
	.schedule { padding:2px 14px; border-radius:16px; background:#f3f6fa; margin-bottom:12px; }
	.schedule-row { min-height:48px; }
	.schedule-row + .schedule-row { border-top:1px solid #e1e7f0; }
	.schedule-row .minutes { width:70px; background:transparent; text-align:right; color:var(--accent); }
</style>
