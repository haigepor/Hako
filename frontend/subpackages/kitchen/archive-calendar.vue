<template>
	<view class="calendar panel">
		<view class="row tools">
			<button hover-class="none" class="row month touch" @click="openPicker">
				{{ year }}年{{ month }}月<hako-icon name="down" :size="15" />
			</button>
			<button hover-class="none" class="touch center" aria-label="上个月" @click="jump(year,month-1)"><hako-icon name="back" :size="18" /></button>
			<button hover-class="none" class="touch center" @click="emit('pick',today)"><text class="now">今天</text></button>
			<button hover-class="none" class="touch center" aria-label="下个月" :class="{ unavailable: lastMonth }" :disabled="lastMonth" @click="jump(year,month+1)"><hako-icon name="next" :size="18" /></button>
		</view>
		<view class="grid">
			<text v-for="name in week" :key="name" class="weekday">{{ name }}</text>
			<view v-for="offset in first" :key="'offset'+offset" />
			<button hover-class="none" v-for="cell in cells" :key="cell.date" class="cell center" :class="{ unavailable: cell.date > today }" :disabled="cell.date > today"
				:aria-label="cell.description" :aria-selected="day === cell.date" @click="emit('pick',cell.date)">
				<text class="digit" :class="{ today: today === cell.date, selected: day === cell.date }">{{ cell.number }}</text>
				<view v-if="counts[cell.date]" class="dot" aria-hidden="true" />
			</button>
		</view>
	</view>
	<hako-sheet v-if="showPicker" title="选择月份" @close="showPicker = false">
		<view class="row center year">
			<button hover-class="none" class="touch center" aria-label="上一年" @click="pickYear--"><hako-icon name="back" :size="17" /></button>
			<text>{{ pickYear }}年</text>
			<button hover-class="none" class="touch center" aria-label="下一年" :class="{ unavailable: pickYear >= currentYear }" :disabled="pickYear >= currentYear" @click="advanceYear"><hako-icon name="next" :size="17" /></button>
		</view>
		<view class="months">
			<button hover-class="none" v-for="m in 12" :key="m" class="touch center month-option" :class="{ active: m === pickMonth, unavailable: pickYear === currentYear && m > currentMonth }"
				:disabled="pickYear === currentYear && m > currentMonth" @click="pickMonth = m">
				<hako-icon v-if="m === pickMonth" name="check" :color="theme.accent" :size="14" />{{ m }}月
			</button>
		</view>
		<button hover-class="none" class="pill" @click="jump(pickYear,pickMonth)">确定</button>
	</hako-sheet>
</template>

<script setup lang="ts">
	import { computed, ref, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { useTheme } from '@/composables/useTheme'

	const props = defineProps({
		day: { type:String, required:true },
		today: { type:String, required:true },
		counts: { type:Object as PropType<Record<string,number>>, required:true }
	})
	const emit = defineEmits<{ pick: [date:string] }>()
	const { theme } = useTheme()
	const year = computed(() => Number(props.day.slice(0,4)))
	const month = computed(() => Number(props.day.slice(5,7)))
	const currentYear = computed(() => Number(props.today.slice(0,4)))
	const currentMonth = computed(() => Number(props.today.slice(5,7)))
	const lastMonth = computed(() => props.day.slice(0,7) === props.today.slice(0,7))
	const week = ['日','一','二','三','四','五','六']
	const first = computed(() => new Date(Date.UTC(year.value,month.value-1,1)).getUTCDay())
	const cells = computed(() => {
		const end = new Date(Date.UTC(year.value,month.value,0)).getUTCDate()
		return Array.from({length:end}, (_,i) => {
			const number = i+1
			const date = props.day.slice(0,8) + String(number).padStart(2,'0')
			const count = props.counts[date]
			const description = [date, date === props.day ? '已选中' : '', date === props.today ? '今天' : '',
				date > props.today ? '不可选' : count ? count + '条记录' : '没有记录'].filter(Boolean).join('，')
			return { number,date,description }
		})
	})
	const showPicker = ref(false)
	const pickYear = ref(0)
	const pickMonth = ref(0)
	function openPicker() {
		pickYear.value = year.value
		pickMonth.value = month.value
		showPicker.value = true
	}
	function advanceYear() {
		pickYear.value++
		if (pickYear.value === currentYear.value) pickMonth.value = Math.min(pickMonth.value,currentMonth.value)
	}
	function jump(y: number,m: number) {
		showPicker.value = false
		const d = Math.min(Number(props.day.slice(8)), new Date(Date.UTC(y,m,0)).getUTCDate())
		const date = new Date(Date.UTC(y,m-1,d)).toISOString().slice(0,10)
		emit('pick',date > props.today ? props.today : date)
	}
</script>

<style scoped>
	.calendar { padding: 8px 10px 14px; }
	.tools { padding-left: 6px; }
	.calendar .month { flex: 1; gap: 6px; font-size: 19px; font-weight: 650; }
	.now { color: var(--accent); background: var(--tint); font-size: 13px; border-radius: 18px; padding: 5px 10px; }
	.grid { display: grid; grid-template-columns: repeat(7,minmax(0,1fr)); }
	.weekday { color: var(--quiet); text-align: center; font-size: 13px; padding: 9px 0; }
	.calendar .cell { position: relative; height: 46px; padding-bottom: 6px; min-width: 0; }
	.unavailable { opacity: .35; }
	.digit { font-size: 15px; font-weight: 500; display: block; box-sizing: border-box; width: 34px; height: 34px; border-radius: 50%; line-height: 34px; text-align: center; }
	.today { box-shadow: inset 0 0 0 1.5px var(--accent); color: var(--accent); }
	.selected { background: var(--accent); color: white; font-weight: 700; }
	.dot { position: absolute; bottom: 1px; left: calc(50% - 2.5px); width: 5px; height: 5px; border-radius: 50%; background: var(--accent); }
	.year { gap: 16px; font-size: 17px; font-weight: 600; }
	.months { display: grid; grid-template-columns: repeat(4,1fr); gap: 9px; margin: 12px 0 24px; }
	.months .month-option { gap: 3px; border-radius: 14px; background: #f4f4f5; }
	.months .active { background: var(--tint); color: var(--accent); font-weight: 600; }
	@media (max-width: 355px) { .calendar .month { font-size: 16px; gap: 3px; } }
</style>
