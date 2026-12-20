<template>
	<hako-sheet :title="plan ? '修改安排' : '安排一下'" @close="emit('close')">
		<view class="muted">两人可见 · 可以先定一件事，其他留到以后再填。</view>
		<view class="schedule">
			<view class="row line">
				<picker class="fill" mode="date" :value="draft.date || today" @change="draft.date = String($event.detail.value)">
					<view class="between touch">日期<text class="accent">{{ draft.date || '选择日期' }}</text></view>
				</picker>
				<button hover-class="none" v-if="draft.date" class="center touch" aria-label="清除日期" @click="draft.date = ''"><hako-icon name="x" :size="16" /></button>
			</view>
			<view class="row line">
				<picker class="fill" mode="time" :value="draft.time || '15:00'" @change="draft.time = String($event.detail.value)">
					<view class="between touch">时间<text class="accent">{{ draft.time || '选择时间' }}</text></view>
				</picker>
				<button hover-class="none" v-if="draft.time" class="center touch" aria-label="清除时间" @click="draft.time = ''"><hako-icon name="x" :size="16" /></button>
			</view>
			<view class="row line">地点
				<input v-model="draft.place" class="fill place" placeholder="输入地点" maxlength="80" />
				<!-- #ifdef MP-WEIXIN -->
				<button hover-class="none" class="touch center" aria-label="地图选点" @click="pick"><hako-icon name="pin" :color="theme.accent" /></button>
				<!-- #endif -->
			</view>
		</view>
		<textarea v-model="draft.note" maxlength="300" class="field memo" placeholder="写点备注，比如谁带野餐垫、在哪里碰面" />
		<view v-if="version !== editing" class="error">对方刚更新了活动，输入已保留。当前安排：{{ current }}。核对后再保存。</view>
		<view class="decisions">
			<button hover-class="none" v-if="plan" class="pill cancel" :disabled="busy" @click="cancel">取消安排</button>
			<button hover-class="none" class="pill" :disabled="busy || !hasFields" @click="emit('save',fields)">{{ busy ? '保存中…' : '保存安排' }}</button>
		</view>
	</hako-sheet>
</template>
<script setup lang="ts">
	import { computed, ref, type PropType } from 'vue'
	import { beijingDate } from '@/api/records'
	import type { Plan } from '@/api/ideas'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'

	const props = defineProps({
		plan: { type:[Object,null] as PropType<Plan | null>, required:true },
		version: { type:Number, required:true },
		busy: { type:Boolean, required:true }
	})
	const emit = defineEmits<{ close:[]; save:[plan: Plan|null] }>()
	const { theme } = useTheme()
	const editing = props.version
	const today = beijingDate(Date.now()).slice(0,10)
	const draft = ref<Plan>(props.plan ? { ...props.plan } : { date:'', time:'', place:'', note:'' })
	const fields = computed(() => ({ ...draft.value, place:draft.value.place.trim(), note:draft.value.note.trim() }))
	const hasFields = computed(() => Object.values(fields.value).some(Boolean))
	const current = computed(() => props.plan ? Object.values(props.plan).filter(Boolean).join(' · ') : '尚未安排')

	function pick() {
		uni.chooseLocation({
			success({ name,address }) { draft.value.place = (name || address || '').slice(0,80) },
			fail({ errMsg }) {
				if (!errMsg.includes('cancel')) uni.showToast({ title:'选点失败，请手动填写地点', icon:'none' })
			}
		})
	}
	function cancel() {
		uni.showModal({
			title:'取消这次安排？', content:'双方都将移除这次安排，想做状态和以前的记录会保留。',
			confirmText:'取消安排', cancelText:'保留',
			success(result) { if (result.confirm) emit('save',null) }
		})
	}
</script>
<style scoped>
	.schedule { background: #f5f6fa; padding: 4px 14px; border-radius: 16px; margin: 16px 0 10px; }
	.line { min-height: 50px; }
	.line + .line { border-top: 1px solid #e7e8ec; }
	.line .center { margin-right: -10px; }
	.place { text-align: right; margin-left: 18px; height: 44px; }
	.memo { width: 100%; height: 102px; box-sizing: border-box; font-size: 15px; margin-bottom: 10px; }
</style>
