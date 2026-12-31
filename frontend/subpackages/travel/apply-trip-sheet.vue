<template>
	<hako-sheet travel :title="existing ? '追加到行程' : '新建行程'" @close="emit('close')">
		<view class="travel">
			<template v-if="pending.length && store.trips.length">
				<view class="small strong">选择行程</view>
				<picker :range="targets" :value="target" @change="target = Number($event.detail.value); startDay = 0; createShared = false">
					<view class="row field">
						<hako-icon name="calendar" :color="theme.accent" :size="18" />
						<text class="grow ellipsis">{{ targets[target] }}</text>
						<hako-icon name="down" :size="16" />
					</view>
				</picker>
				<view v-if="existing" class="small strong">添加日期</view>
				<picker v-if="existing" :range="dayNames" :value="startDay" @change="startDay = Number($event.detail.value)">
					<view class="field">从第 {{ startDay + 1 }} 天追加<hako-icon name="down" :size="16" /></view>
				</picker>
			</template>
			<template v-if="!existing">
				<view v-if="store.spaceId" class="row segment audience-picker">
					<button hover-class="none" class="center grow" :aria-pressed="!createShared" :class="{ raised: !createShared }" @click="createShared = false">
						<hako-icon name="lock" :size="16" :color="!createShared ? theme.accent : '#71717a'" />个人行程
					</button>
					<button hover-class="none" class="center grow" :aria-pressed="createShared" :class="{ raised: createShared }" @click="createShared = true">
						<hako-icon name="users" :size="16" :color="createShared ? theme.accent : '#71717a'" />双人行程
					</button>
				</view>
				<view class="small strong">行程名称</view>
				<view class="row field">
					<hako-icon name="edit" :size="18" color="#71717a" />
					<input class="grow trip-name" v-model="title" maxlength="48" placeholder="例如：厦门的海边周末" />
				</view>
				<view class="row schedule">
					<picker class="grow" mode="date" :value="startDate" @change="startDate = String($event.detail.value)">
						<view class="row field">
							<hako-icon name="calendar" :size="18" :color="theme.accent" />
							<view class="grow">
								<view class="hint">出发日期</view>
								<view class="strong">{{ startDate.split('-').join('.') }}</view>
							</view>
							<hako-icon name="down" :size="14" />
						</view>
					</picker>
					<view class="field length">
						<text class="hint">行程天数</text>
						<view class="row day-stepper">
							<button hover-class="none" class="center step-btn" aria-label="减少一天" :disabled="Number(count) <= Math.max(1, pending.length)" @click="stepCount(-1)">
								<hako-icon name="minus" :size="14" :color="theme.accent" />
							</button>
							<input class="days" type="number" maxlength="2" v-model="count" />
							<button hover-class="none" class="center step-btn" aria-label="增加一天" :disabled="Number(count) >= 30" @click="stepCount(1)">
								<hako-icon name="add" :size="14" :color="theme.accent" />
							</button>
						</view>
					</view>
				</view>
			</template>
			<scroll-view v-if="pending.length" scroll-y class="preview">
				<view v-for="(plan, i) in pending" :key="i" class="preview-day">
					<view class="strong">第 {{ startDay + i + 1 }} 天 · {{ plan.stops.length ? '添加 ' + plan.stops.length + ' 站' : '待安排' }}</view>
					<view v-if="plan.stops.length" class="preview-route">
						<text v-for="(s, j) in plan.stops" :key="j">{{ j ? ' → ' : '' }}{{ s.place.name }}</text>
					</view>
				</view>
			</scroll-view>
			<view class="row hint shared-notice">
				<hako-icon :name="toSpace ? 'users' : 'lock'" :size="16" color="#71717a" />
				<text class="grow">{{ toSpace ? (includesNotes ? '双方都能查看和编辑，包括站点备注和预约' : '你和另一半都能查看和编辑') : '仅自己可见，配对后也不会自动分享' }}</text>
			</view>
			<view v-if="existing" class="hint">保留已有地点，按需延长行程。{{ toSpace ? '保存后需重新设置提醒。' : '' }}</view>
			<button hover-class="none" class="pill submit-trip sheet-submit" :disabled="store.busy" @click="submit">
				{{ existing ? (toSpace ? '追加到双人行程' : '追加到个人行程') : toSpace ? '创建双人行程' : '创建个人行程' }}
			</button>
		</view>
	</hako-sheet>
</template>

<script setup lang="ts">
	import { computed, ref, type PropType } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import type { Day, Stop, Trip } from './api'
	import { emptyDay, placeKey, today } from './guide'
	import { toast } from './actions'
	import { useTravelStore } from './store'

	const props = defineProps({
		pending: { type: Array as PropType<Day[]>, default: () => [] },
		defaultTitle: { type: String, default: '' }
	})

	const emit = defineEmits<{
		close: []
		saved: [trip: Trip, startDay: number]
	}>()

	const { theme } = useTheme()
	const store = useTravelStore()

	const target = ref(0)
	const startDay = ref(0)
	const createShared = ref(false)
	const firstStop = props.pending[0]?.stops[0]
	const title = ref(props.defaultTitle || (firstStop ? firstStop.place.name + '之旅' : ''))
	const startDate = ref(today())
	const count = ref(String(props.pending.length || 1))

	const targets = computed(() => [
		'新建行程',
		...store.trips.map(t => (t.spaceId ? '双人 · ' : '个人 · ') + t.title + ' · ' + t.startDate)
	])
	const existing = computed(() => store.trips[target.value - 1])
	const toSpace = computed(() => {
		if (existing.value) return existing.value.spaceId
		return createShared.value && store.spaceId ? store.spaceId : null
	})
	const dayNames = computed(() => existing.value?.days.map((_, i) => '第 ' + (i + 1) + ' 天') || [])
	const includesNotes = computed(() => props.pending.some(d => d.stops.some(s => s.note || s.at)))

	function stepCount(delta: number) {
		const min = Math.max(1, props.pending.length)
		const current = Number.isFinite(Number(count.value)) ? Math.trunc(Number(count.value)) : min
		count.value = String(Math.max(min, Math.min(30, current + delta)))
	}

	async function submit() {
		if (store.busy) return
		const t = existing.value
		const n = t ? Math.max(t.days.length, startDay.value + props.pending.length) : Number(count.value)
		if (!t && !title.value.trim()) return toast('请填写行程名称')
		if (!Number.isInteger(n) || n < 1 || n > 30 || n < props.pending.length) {
			return toast('请选择能容纳路线的天数，最多 30 天')
		}
		let added = 0
		let skipped = 0
		const days = Array.from({ length: n }, (_, i) => {
			const base = t?.days[i] || emptyDay()
			const incoming = props.pending[i - startDay.value]?.stops || []
			if (!incoming.length) return base
			const seen = new Set(base.stops.map(s => placeKey(s.place)))
			const unique: Stop[] = []
			for (const s of incoming) {
				const key = placeKey(s.place)
				if (seen.has(key)) { skipped++; continue }
				seen.add(key)
				unique.push(s)
				added++
			}
			return { ...base, stops: [...base.stops, ...unique] }
		})
		if (t && props.pending.length && !added) return toast('这些地点已在该天行程中')
		if (days.some(d => d.stops.length > 20)) return toast('每天最多 20 站，请换一天')
		const saved = await store.saveTrip(
			{ title: t?.title || title.value.trim(), startDate: t?.startDate || startDate.value, days },
			toSpace.value,
			t
		)
		if (!saved) return
		if (skipped) toast(`已加入 ${added} 站，跳过 ${skipped} 个重复地点`)
		emit('saved', saved, startDay.value)
	}
</script>

<style scoped>
	@import './travel.css';
	.ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.segment { padding: 4px; border-radius: 999px; background: #f4f4f5; margin: 0 0 12px; gap: 4px; }
	.segment button { height: 44px; border-radius: 999px; font-size: 13.5px; font-weight: 550; color: #52525b; gap: 6px; }
	.segment button.raised { background: #ffffff; color: #18181b; font-weight: 600; box-shadow: 0 2px 6px rgba(15, 23, 42, .08); }
	.schedule { gap: 10px; }
	.schedule .field { height: 66px; margin: 0; gap: 9px; font-variant-numeric: tabular-nums; }
	.schedule .length { width: 144px; flex-direction: column; align-items: stretch; justify-content: center; gap: 2px; padding: 8px 10px; }
	.day-stepper { justify-content: space-between; gap: 2px; }
	.step-btn { width: 44px; height: 44px; border-radius: 50%; background: var(--tint); flex: none; }
	.schedule .days { flex: 1; min-width: 0; text-align: center; color: var(--accent); font-size: 17px; font-weight: 600; }
	.trip-name { font-size: 16px; font-weight: 550; }
	.preview { max-height: 21vh; margin-top: 8px; }
	.preview-day { font-size: 14px; line-height: 22px; padding: 6px 0; }
	.preview-route { margin-top: 2px; font-size: 13px; color: #52525b; }
	.shared-notice { margin: 8px 0; }
	.submit-trip { width: 100%; margin-top: 16px; }
	@media (max-width: 359px) {
		.schedule { display: block; }
		.schedule .length { width: 100%; flex-direction: row; align-items: center; justify-content: space-between; }
		.day-stepper { width: 132px; }
	}
</style>
