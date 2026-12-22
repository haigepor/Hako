<template>
	<hako-sheet :title="album ? '筛选相册' : '筛选记录'" @close="emit('close')">
		<view class="filter-body">
			<template v-if="!album">
				<view class="heading">时间</view>
				<view class="chips">
					<button hover-class="none" v-for="item in periods" :key="item" class="chip" :class="{ chosen: period === item }" @click="setTime(item)">
						<hako-icon v-if="period === item" name="check" :size="15" :color="theme.accent" />{{ item }}
					</button>
				</view>
				<view v-if="period === '自定义'" class="row dates">
					<picker class="date-picker" mode="date" :value="draft.from || draft.to || today" :end="draft.to || today" @change="draft.from = String($event.detail.value)">
						<view class="field">{{ draft.from || '开始日期' }}</view>
					</picker>
					<text class="muted">至</text>
					<picker class="date-picker" mode="date" :value="draft.to || today" :start="draft.from" :end="today" @change="draft.to = String($event.detail.value)">
						<view class="field">{{ draft.to || '结束日期' }}</view>
					</picker>
				</view>
			</template>
			<view class="heading">{{ album ? '上传人' : '记录人' }}</view>
			<view class="chips">
				<button hover-class="none" v-for="p in people" :key="p.name" class="chip" :class="{ chosen: draft.person === p.id }" @click="draft.person = p.id">
					<hako-icon v-if="draft.person === p.id" name="check" :size="15" :color="theme.accent" />{{ p.name }}
				</button>
			</view>
			<template v-if="album">
				<view class="heading">月份</view>
				<view class="row dates">
					<picker class="date-picker" mode="date" fields="month" :value="draftMonth || today.slice(0,7)"
						:end="today.slice(0,7)" @change="draftMonth = String($event.detail.value)">
						<view class="row month-field field">
							<hako-icon name="calendar" :size="18" />
							<text class="fill">{{ draftMonth || '全部月份' }}</text>
							<hako-icon name="down" :size="15" />
						</view>
					</picker>
					<button v-if="draftMonth" class="touch accent" hover-class="none" @click="draftMonth = ''">不限</button>
				</view>
			</template>
			<view v-else class="heading">类型</view>
			<view v-if="!album" class="chips">
				<button hover-class="none" v-for="m in media" :key="m.label" class="chip" :class="{ chosen: draft.media === m.id }" @click="draft.media = m.id">
					<hako-icon v-if="draft.media === m.id" name="check" :size="15" :color="theme.accent" />{{ m.label }}
				</button>
			</view>
			<button hover-class="none" class="between toggle" role="switch" :aria-checked="!!draft.withOrder" @click="draft.withOrder = draft.withOrder ? undefined : 'true'">
				<view class="row"><hako-icon name="pot" />已关联菜单</view>
				<view class="track" :class="{ active: draft.withOrder }"><view class="knob" /></view>
			</button>
			<button hover-class="none" class="between toggle" role="switch" :aria-checked="!!draft.favorite" @click="draft.favorite = draft.favorite ? undefined : 'true'">
				<view class="row"><hako-icon name="bookmark" />仅看收藏</view>
				<view class="track" :class="{ active: draft.favorite }"><view class="knob" /></view>
			</button>
			<view v-if="draft.tag || draft.dishId" class="chips">
				<button hover-class="none" v-if="draft.tag" class="chip chosen" @click="draft.tag = undefined">{{ draft.tag }} ×</button>
				<button hover-class="none" v-if="draft.dishId" class="chip chosen" @click="draft.dishId = undefined">指定菜品 ×</button>
			</view>
		</view>
		<view class="row actions">
			<button hover-class="none" class="pill soft" @click="reset">重置</button>
			<button hover-class="none" class="pill" :disabled="period === '自定义' && (!draft.from || !draft.to)" @click="emit('apply',draft,draftMonth)">确定</button>
		</view>
	</hako-sheet>
</template>

<script setup lang="ts">
	import { ref, type PropType } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import type { ArchiveFilters } from '@/api/record-archive'

	const props = defineProps({
		filters: {type:Object as PropType<ArchiveFilters>, required:true},
		today: {type:String, required:true},
		selectedMonth: { type: String, default: '' },
		album: Boolean
	})
	const emit = defineEmits<{ close: []; apply: [filters:ArchiveFilters, month:string] }>()
	const { theme } = useTheme()
	const draftMonth = ref(props.selectedMonth)
	const draft = ref<ArchiveFilters>({...props.filters})
	const people = [{name:'全部',id:undefined},{name:'我',id:'me'},{name:'另一半',id:'partner'}] as const
	const media: {label:string; id:ArchiveFilters['media']}[] = [
		{label:'全部',id:undefined},{label:'照片',id:'image'},{label:'视频',id:'video'}
	]
	if (!props.album) media.push({label:'纯文字',id:'text'})
	const periods = ['全部','近7天','本月','自定义']
	const week = new Date(Date.parse(props.today+'T00:00:00Z')-6*86400000).toISOString().slice(0,10)
	const month = props.today.slice(0,8) + '01'
	const period = ref(!draft.value.from ? '全部' : draft.value.to === props.today && draft.value.from === month ? '本月'
		: draft.value.to === props.today && draft.value.from === week ? '近7天' : '自定义')
	function setTime(item: string) {
		period.value = item
		if (item === '自定义') return
		draft.value.from = item === '本月' ? month : item === '近7天' ? week : undefined
		draft.value.to = draft.value.from ? props.today : undefined
	}
	function reset() {
		draftMonth.value = ''
		draft.value = props.album ? { media: props.filters.media } : {}
		period.value = '全部'
	}
</script>

<style scoped>
	.filter-body { max-height: 62vh; overflow-y: auto; }
	.heading { margin: 14px 0 9px; }
	.filter-body .chip { min-height: 44px; height: auto; gap: 3px; padding: 6px 14px; max-width: 100%; overflow-wrap: anywhere; }
	.filter-body .toggle { width: 100%; min-height: 52px; margin-top: 12px; padding: 0 4px; }
	.filter-body .toggle + .toggle { margin-top: 0; border-top: 1px solid var(--line); }
	.toggle .row { gap: 9px; }
	.track { width: 44px; height: 26px; border-radius: 16px; background: #e4e4e7; display: flex; align-items: center; transition: background-color 180ms ease; }
	.track.active { background: var(--accent); }
	.knob { width: 20px; height: 20px; margin-left: 3px; background: white; border-radius: 50%; box-shadow: 0 1px 3px #18181b29; transition: transform 200ms var(--out); }
	.active .knob { transform: translateX(18px); }
	.dates { margin-top: 8px; gap: 6px; }
	.dates .date-picker { flex: 1; min-width: 0; }
	.dates .field { padding: 12px 3px; font-size: 14px; text-align: center; }
	.dates .month-field { text-align: left; padding-inline: 14px; gap: 10px; }
	.actions { padding-top: 16px; }
</style>
