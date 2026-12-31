<template>
	<hako-sheet travel :title="preview ? '行程预览' : '安排空白日'" @close="emit('close')">
		<view class="journey">
			<template v-if="!preview">
				<picker :range="counts" :value="count-1" :disabled="busy" @change="count = Number($event.detail.value)+1">
					<view class="between touch">
						<text class="strong">安排天数</text>
						<view class="row accent"><text>{{ counts[count-1] }}</text><hako-icon name="down" :size="15" :color="theme.accent" /></view>
					</view>
				</picker>
				<view class="hint dates">{{ dates }} · 已有站点的日子会跳过</view>
				<view class="row">
					<button hover-class="none" v-for="p in paces" :key="p.id" :disabled="busy" class="grow pace"
						:class="{ active:p.id === pace.id }" :aria-pressed="p.id === pace.id" @click="pace = p">
						<view v-if="p.id === pace.id" class="center tick"><hako-icon name="check" :size="11" color="#fff" /></view>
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
					<button hover-class="none" v-for="place in places" :key="placeKey(place)" class="row place" :disabled="busy"
						:aria-pressed="selected.has(placeKey(place))" @click="toggle(place)">
						<place-thumb :place="place" :size="44" />
						<view class="grow strong">{{ place.name }}<view v-if="place.address" class="hint ellipsis">{{ place.address }}</view></view>
						<hako-icon :name="selected.has(placeKey(place)) ? 'checkCircle' : 'add'" :size="20"
							:color="selected.has(placeKey(place)) ? theme.accent : '#71717a'" />
					</button>
				</scroll-view>
				<!-- #ifdef MP-WEIXIN -->
				<view v-if="picks.length > 1" class="between touch ai">
					<view class="row strong"><hako-icon name="glints" :size="16" :color="theme.accent" />用 AI 比较分日方案</view>
					<switch :checked="ai" :color="theme.accent" :disabled="busy" @change="onAiChange" />
				</view>
				<view v-if="ai && picks.length > 1" class="hint">只发送站点编号、距离和时间约束，不发送地名、坐标或备注。AI 不可用时显示本地建议。</view>
				<!-- #endif -->
				<button hover-class="none" class="pill submit sheet-submit" :disabled="busy || !fits" @click="generate">
					{{ busy ? '正在安排…' : fits ? '预览 ' + count + ' 天行程' : '请选择 ' + count + ' 至 ' + limit + ' 站' }}
				</button>
			</template>
			<template v-else>
				<view class="hint">{{ preview.byAi ? 'AI 分日建议' : '本地建议' }} · {{ pace.label }} · 共 {{ picks.length }} 站</view>
				<scroll-view scroll-y class="review" :style="{ height:'min(48vh,' + (preview.days.length * 88 + picks.length * 54) + 'px)' }">
					<view v-for="day in preview.days" :key="day.index" class="group">
						<view class="between day-head">
							<text class="strong">DAY {{ String(day.index + 1).padStart(2,'0') }}　{{ nextDate(trip.startDate,day.index).slice(5).replace('-','.') }}</text>
							<text class="hint">{{ day.stops.length }} 站 · 停留 {{ dayStay(day.stops) }}</text>
						</view>
						<view v-if="trip.days[day.index].origin" class="hint">从 {{ trip.days[day.index].origin?.name }} 出发</view>
						<view v-for="visit in day.stops" :key="visit.pick" class="row visit">
							<text class="accent strong">{{ visit.time }}</text>
							<place-thumb :place="picks[visit.pick]" :size="40" />
							<text class="grow strong">{{ picks[visit.pick].name }}</text><text class="hint">{{ stay(visit.minutes) }}</text>
						</view>
					</view>
				</scroll-view>
				<view class="row hint advisory">
					<hako-icon name="time" :size="16" :color="theme.accent" />
					<text class="grow">建议时间写入备注，不设为预约。请核对路程和营业时间。保存后两人都能看到安排，原行程提醒需重新设置。</text>
				</view>
				<view class="row submit sheet-submit">
					<button hover-class="none" class="pill soft grow" :disabled="busy" @click="preview = undefined">重新选择</button>
					<button hover-class="none" class="pill grow" :disabled="busy" @click="apply">采用安排</button>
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
	import PlaceThumb from './place-thumb.vue'
	import { nextDate,placeKey,stay } from './guide'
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

	function dayStay(stops: { minutes:number }[]) {
		return stay(stops.reduce((sum,visit) => sum + visit.minutes,0))
	}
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
	.dates { margin-bottom:14px; }
	.advisory { align-items:flex-start; }
	.submit .soft { flex:.72; }
	.pace { position:relative; padding:13px 0; background:#f4f4f5; border:1px solid transparent; border-radius:15px; text-align:center; }
	.pace.active { border-color:var(--accent); background:var(--tint); color:var(--accent); }
	.tick { position:absolute; right:4px; top:4px; height:14px; width:14px; background:var(--accent); border-radius:50%; }
	.pace .small { margin-top:5px; font-size:12px; }
	.places { margin-bottom:8px; }
	.place { width:100%; min-height:62px; gap:12px; padding:8px 0; text-align:left; border-bottom:1px solid #f4f4f5; font-size:14px; }
	.place .hint { font-weight:400; }
	.ai { border-radius:14px; padding:4px 10px 4px 14px; margin:8px 0; background:#f4f4f5; font-size:14px; }
	.review { margin:12px 0; }
	.group { padding:0 12px 12px; border:1px solid #e4e4e7; border-radius:18px; margin-bottom:12px; overflow:hidden; }
	.day-head { margin:0 -12px 6px; padding:12px; background:var(--tint); font-size:14px; }
	.visit { margin-top:12px; gap:12px; font-size:14px; }
	.visit .accent { font-variant-numeric:tabular-nums; }
	.submit { margin-top: 16px; }
</style>
