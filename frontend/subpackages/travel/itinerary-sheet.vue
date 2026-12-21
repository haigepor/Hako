<template>
	<hako-sheet :title="preview ? '行程预览' : '安排空白日'" @close="emit('close')">
		<view class="journey">
			<template v-if="!preview">
				<picker :range="counts" :value="count-1" :disabled="busy" @change="count = Number($event.detail.value)+1">
					<view class="field">安排几天<text class="accent">{{ counts[count-1] }} ›</text></view>
				</picker>
				<view class="hint dates">{{ dates }} · 已有站点的日子会跳过</view>
				<view class="row">
					<button hover-class="none" v-for="p in paces" :key="p.id" :disabled="busy" class="grow pace"
						:class="{ active:p.id === pace.id }" :aria-pressed="p.id === pace.id" @click="pace = p">
						<view class="strong">{{ p.label }}</view><view class="small">每天最多 {{ p.size }} 站</view>
					</button>
				</view>
				<view class="between">
					<text class="strong">想去清单 · 已选 {{ picks.length }} 站</text>
					<button hover-class="none" class="accent touch" :disabled="busy" @click="picks = picks.length ? [] : places.slice(0,limit)">
						{{ picks.length ? '清空' : places.length > limit ? '选前 ' + limit + ' 站' : '全选' }}
					</button>
				</view>
				<scroll-view scroll-y class="places" :style="{ height:'min(26vh,' + places.length * 62 + 'px)' }">
					<button hover-class="none" v-for="p in places" :key="placeKey(p)" class="row place" :disabled="busy"
						:aria-pressed="selected.has(placeKey(p))" @click="toggle(p)">
						<view class="grow">{{ p.name }}<view v-if="p.address" class="hint">{{ p.address }}</view></view>
						<hako-icon :name="selected.has(placeKey(p)) ? 'checkCircle' : 'add'" :size="20"
							:color="selected.has(placeKey(p)) ? theme.accent : '#71717a'" />
					</button>
				</scroll-view>
				<!-- #ifdef MP-WEIXIN -->
				<view v-if="picks.length > 1" class="between touch">
					<text>用 AI 比较分日方案</text>
					<switch :checked="ai" :color="theme.accent" :disabled="busy" @change="onAiChange" />
				</view>
				<view v-if="ai && picks.length > 1" class="hint">只发送站点编号、距离和时间约束，不发送地名、坐标或备注。AI 不可用时显示本地建议。</view>
				<!-- #endif -->
				<button hover-class="none" class="pill submit" :disabled="busy || !fits" @click="generate">
					{{ busy ? '正在安排…' : fits ? '预览 ' + count + ' 天行程' : '请选择 ' + count + ' 至 ' + limit + ' 站' }}
				</button>
			</template>
			<template v-else>
				<view class="hint">{{ preview.byAi ? 'AI 分日建议' : '本地建议' }} · {{ pace.label }} · 共 {{ picks.length }} 站</view>
				<scroll-view scroll-y class="review" :style="{ height:'min(48vh,' + (preview.days.length * 78 + picks.length * 36) + 'px)' }">
					<view v-for="day in preview.days" :key="day.index" class="group">
						<view class="strong">第 {{ day.index + 1 }} 天 · {{ nextDate(trip.startDate,day.index) }}</view>
						<view v-if="trip.days[day.index].origin" class="hint">从 {{ trip.days[day.index].origin?.name }} 出发</view>
						<view v-for="visit in day.stops" :key="visit.pick" class="row visit">
							<text class="accent strong">{{ visit.time }}</text>
							<text class="grow">{{ picks[visit.pick].name }}</text><text class="hint">{{ visit.minutes }} 分钟</text>
						</view>
					</view>
				</scroll-view>
				<view class="hint">建议时间写入备注，不设为预约。请核对路程和营业时间。保存后两人都能看到安排，原行程提醒需重新设置。</view>
				<view class="row submit">
					<button hover-class="none" class="pill soft grow" :disabled="busy" @click="preview = undefined">重新选择</button>
					<button hover-class="none" class="pill grow" :disabled="busy" @click="apply">确认保存</button>
				</view>
			</template>
		</view>
	</hako-sheet>
</template>

<script setup lang="ts">
	import { computed, ref, type PropType } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { ApiError } from '@/api/request'
	import { travel,type Trip,type Place,type Day } from './api'
	import { nextDate,placeKey } from './guide'
	import { confirm,failure,toast } from './actions'

	const props = defineProps({
		spaceId: { type: String, required: true },
		trip: { type: Object as PropType<Trip>, required: true },
		places: { type: Array as PropType<Place[]>, required: true },
		saving: Boolean
	})
	const emit = defineEmits<{ close:[]; reload:[]; apply:[days:Day[]] }>()
	const { theme } = useTheme()
	const paces = [
		{ id:'slow',label:'悠闲',size:2 },{ id:'regular',label:'适中',size:3 },{ id:'full',label:'紧凑',size:4 }
	] as const
	const pace = ref<typeof paces[number]>(paces[1])
	const empty = props.trip.days.flatMap((day,i) => day.stops.length ? [] : [i])
	const counts = empty.slice(0,props.places.length).map((_,i) => (i+1)+' 天')
	const count = ref(counts.length)
	const dates = computed(() => empty.slice(0,count.value).map(i => nextDate(props.trip.startDate,i).slice(5)).join('、'))
	const limit = computed(() => Math.min(30,pace.value.size * count.value))
	const picks = ref<Place[]>([])
	const selected = computed(() => new Set(picks.value.map(placeKey)))
	const fits = computed(() => picks.value.length >= count.value && picks.value.length <= limit.value)
	const ai = ref(false)
	function onAiChange(e: Event) {
		const detail = (e as unknown as { detail?: { value?: boolean } }).detail
		ai.value = detail ? Boolean(detail.value) : !ai.value
	}
	const generating = ref(false)
	const busy = computed(() => props.saving || generating.value)
	const api = travel(props.spaceId)
	const preview = ref<Awaited<ReturnType<typeof api.itinerary>>>()

	function toggle(place:Place) {
		const index = picks.value.findIndex(p => placeKey(p) === placeKey(place))
		if (index >= 0) picks.value.splice(index,1)
		else if (picks.value.length >= limit.value) toast('当前安排最多选 ' + limit.value + ' 站')
		else picks.value.push(place)
	}
	async function generate() {
		if (busy.value || !fits.value) return
		generating.value = true
		try {
			preview.value = await api.itinerary(props.trip,picks.value.map(placeKey),count.value,pace.value.id,ai.value)
		} catch (error) {
			if (error instanceof ApiError && ['trip_changed','wish_changed'].includes(error.code)) {
				if (await confirm('安排有变化','请刷新行程和想去清单后重新选择。','刷新')) emit('reload')
			} else failure(error)
		} finally { generating.value = false }
	}
	function apply() {
		if (!preview.value || busy.value) return
		const days = [...props.trip.days]
		for (const { index,stops } of preview.value.days) {
			days[index] = { ...days[index],stops:stops.map(({ pick,time,minutes }) => ({
				place:picks.value[pick],minutes,at:'',note:'建议 ' + time + ' 到达'
			})) }
		}
		emit('apply',days)
	}
</script>

<style scoped>
	@import './travel.css';
	.dates { margin-bottom: 14px; }
	.pace { padding: 12px 0; background: #f5f5f5; color: #52525b; border-radius: 16px; text-align: center; }
	.pace.active { background: var(--accent); color: white; }
	.pace .small { margin-top: 4px; }
	.places { margin-bottom: 8px; }
	.place { width: 100%; min-height: 48px; padding: 8px 0; text-align: left; border-bottom: 1px solid #eee; }
	.review { margin: 12px 0; }
	.group { padding: 14px; background: #f5f5f5; border-radius: 18px; margin-bottom: 10px; }
	.visit { margin-top: 12px; gap: 12px; }
	.submit { margin-top: 16px; }
</style>
