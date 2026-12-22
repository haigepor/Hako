<template>
	<view class="travel feed" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<template v-if="showLead">
			<button v-if="lead" class="row hero" hover-class="none" @click="openAtlas(lead)">
				<image v-if="leadCover && failedCover !== leadCover" class="cover" :src="leadCover"
					mode="aspectFill" @error="failedCover = leadCover" />
				<image v-else class="cover" :src="fallbackCover" mode="aspectFill" />
				<view class="grow">
					<view class="hero-title">{{ lead.title }}</view>
					<view class="small">{{ description(lead) }}</view>
				</view>
				<view class="row launch" :style="{ color: theme.accent }">打开地图<hako-icon name="next" :size="13" :color="theme.accent" /></view>
			</button>
			<view v-else-if="mapBusy" class="skeleton banner" />
			<button hover-class="none" v-else-if="mapError" class="hint touch" @click="loadMaps">地图加载失败，点击重试</button>
		</template>

		<spot-matches v-if="search" :city-id="city.id" :query="search" :preview="preview" />
		<template v-if="maps">
			<view class="between heading" :class="{ ordering: !search }">
				<text v-if="search" class="ellipsis">相关地图<text v-if="catalog.length" class="total">{{ total }} 张</text></text>
				<picker :range="sortOptions" range-key="name" :value="sort" @change="sort = Number($event.detail.value)">
					<view class="row hint touch" :aria-label="total + ' 张地图，' + sortOptions[sort].name">{{ sortOptions[sort].name }}<hako-icon name="down" :size="14" color="#657083" /></view>
				</picker>
			</view>
			<scroll-view v-if="categories.length" class="map-topics" scroll-x :show-scrollbar="false" scroll-with-animation :scroll-left="railOffset">
				<view :style="{ minWidth: mapTopics.length * topicWidth + 'px' }">
					<topic-tabs filters :labels="mapTopics" :active="category || '全部'" @select="category = $event === '全部' ? '' : $event" />
				</view>
			</scroll-view>
			<map-grid v-if="catalog.length" :items="catalog" />
		</template>
		<template v-else>
			<view v-if="search" class="between heading notes-heading">
				{{ camera ? '拍照攻略' : '相关笔记' }}
				<button hover-class="none" v-if="search" class="row accent small touch jump" @click="emit('browse')">查看地图<hako-icon name="next" :color="theme.accent" :size="14" /></button>
			</view>
			<topic-tabs v-if="!search" :labels="topics" :active="topic" @select="topic = $event" />
			<note-grid v-if="notes.length" :items="notes" :loading="noteBusy" />
		</template>

		<hako-skeleton v-if="busy && (maps || !hasItems)" :layout="maps ? 'list' : 'feed'" :rows="hasItems ? 1 : 3" label="正在加载旅行内容" />
		<travel-prompt v-else-if="error" image="folded-map" :title="maps ? '地图加载失败' : '笔记加载失败'" action="重新加载" @press="more" />
		<view v-else-if="!hasItems && search" class="center hint touch">{{ maps ? '没有匹配的地图' : '没有匹配的笔记' }}</view>
		<travel-prompt v-else-if="!hasItems" image="folded-map" :title="maps ? '没有找到相关地图' : '没有找到相关笔记'"
			:action="search || topic !== '推荐' || category ? '清除筛选' : '换个目的地'" @press="reset" />
		<button hover-class="none" v-else-if="!busy" class="end center touch hint" :disabled="!hasMore" @click="more">
			{{ hasMore ? '加载更多' : '已经到底了' }}
		</button>
		<button hover-class="none" v-if="error && !hasItems" class="end center touch accent" @click="emit('cities')">切换目的地</button>
	</view>
</template>

<script setup lang="ts">
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { computed, ref, watch, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { getCatalog, type MapSummary } from './atlas'
	import { discover, type Note, type Destination } from './discover'
	import { photoSubject } from './guide'
	import { fallbackCover } from './breeze'
	import { openAtlas } from './map-directory'
	import MapGrid from './map-grid.vue'
	import NoteGrid from './note-grid.vue'
	import TopicTabs from './topic-tabs.vue'
	import SpotMatches from './spot-matches.vue'
	import TravelPrompt from './travel-prompt.vue'

	const props = defineProps({
		city: { type: Object as PropType<Destination>, required: true },
		maps: Boolean, hasTrip: Boolean,
		search: { type: String, required: true },
		bottom: { type: Number, required: true }
	})
	const emit = defineEmits<{ browse: []; reset: []; cities: [] }>()
	const { theme } = useTheme()
	const failedCover = ref('')
	const catalog = ref<MapSummary[]>([])
	const categories = ref<string[]>([])
	const category = ref('')
	const mapTopics = computed(() => ['全部', ...categories.value])
	const topicWidth = 84
	const railOffset = computed(() => Math.max(0, mapTopics.value.indexOf(category.value) - 2) * topicWidth)
	const sortOptions = [{ name: '推荐排序', key: 'recommend' },{ name: '最近更新', key: 'latest' },{ name: '最多点赞', key: 'likes' }]
	const sort = ref(0)
	const total = ref(0)
	const offset = ref<number | null>(0)
	const mapBusy = ref(false)
	const mapError = ref(false)
	const showLead = computed(() => !props.maps && !props.search && !props.hasTrip)
	const lead = computed(() => catalog.value[0])
	const leadCover = computed(() => lead.value?.coverUrl || '')
	function description(item: MapSummary) {
		const size = item.count ? item.count + ' 处' : item.layerCount + ' 个图层'
		return item.durationDays ? size + ' · 建议 ' + item.durationDays + ' 天' : size
	}

	const topics = ['推荐', '情侣', '美食', '景点', '住宿', '攻略']
	const topic = ref(topics[0])
	const notes = ref<Note[]>([])
	const camera = computed(() => /机位|拍照/.test(props.search))
	const subject = computed(() => camera.value ? photoSubject(props.search) : props.search)
	const preview = computed(() => {
		if (!subject.value) return ''
		const matches = notes.value.filter(n => n.cover && (n.title.includes(subject.value) || n.location.includes(subject.value)))
		// 避免地点主图和下方第一排笔记使用同一张照片。
		return matches.find(n => n !== notes.value[0] && n !== notes.value[1])?.cover || matches[0]?.cover || ''
	})
	const page = ref<number | null>(1)
	const noteBusy = ref(false)
	const noteError = ref(false)
	const busy = computed(() => props.maps ? mapBusy.value : noteBusy.value)
	const error = computed(() => props.maps ? mapError.value : noteError.value)
	const hasItems = computed(() => props.maps ? catalog.value.length : notes.value.length)
	const hasMore = computed(() => (props.maps ? offset.value : page.value) !== null)
	let mapTicket = 0
	let noteTicket = 0
	let secondarySearch = false

	async function loadMaps() {
		if (offset.value === null) return
		const ticket = ++mapTicket
		mapError.value = false
		mapBusy.value = true
		try {
			const result = await getCatalog(props.city.id, offset.value, props.maps ? props.search : '', category.value, sortOptions[sort.value].key)
			if (ticket !== mapTicket) return
			total.value = result.total
			categories.value = result.categories
			if (offset.value === 0) catalog.value = result.items
			else catalog.value.push(...result.items)
			offset.value = result.next
		} catch {
			if (ticket === mapTicket) mapError.value = true
		} finally {
			if (ticket === mapTicket) mapBusy.value = false
		}
	}

	async function loadNotes() {
		if (page.value === null) return
		const ticket = ++noteTicket
		noteBusy.value = true
		noteError.value = false
		try {
			const fresh = page.value === 1 && !secondarySearch
			const known = new Set(fresh ? [] : notes.value.map(item => item.id))
			const term = subject.value || (topic.value === '推荐' ? '' : topic.value)
			while (page.value !== null) {
				const photo = camera.value && subject.value !== props.search && !term.endsWith('拍照')
				const query = secondarySearch ? term || props.city.name : photo ? term + '拍照' : term
				const result = await discover(props.city.id, query, page.value)
				if (ticket !== noteTicket) return
				if (camera.value) {
					const score = (n: Note) => Number(n.title.includes(term))*4 + Number(/拍照|机位|摄影|出片/.test(n.title))*2 + Number(!!n.cover)
					result.items.sort((a,b) => score(b) - score(a))
				}
				if (fresh && !known.size) notes.value = []
				const before = known.size
				for (const item of result.items) {
					if (known.has(item.id) || item.cityId !== props.city.id) continue
					known.add(item.id)
					notes.value.push(item)
				}
				// 推荐流用尽时搜城市名；机位先找拍照笔记，再用景点名补充。
				const added = known.size > before
				if (!secondarySearch && (!query || photo) && (!added || !result.next)) {
					secondarySearch = true
					page.value = 1
					if (!added) continue
				} else page.value = added ? result.next : null
				break
			}
		} catch {
			if (ticket === noteTicket) noteError.value = true
		} finally {
			if (ticket === noteTicket) noteBusy.value = false
		}
	}

	async function refresh() {
		if (busy.value) return
		offset.value = 0
		page.value = 1
		secondarySearch = false
		await Promise.all([props.maps || showLead.value ? loadMaps() : undefined, !props.maps ? loadNotes() : undefined])
	}
	defineExpose({ refresh })
	function more() {
		if (busy.value) return
		if (props.maps) void loadMaps()
		else void loadNotes()
	}
	function reset() {
		if (!props.search && !category.value && topic.value === '推荐') return emit('cities')
		topic.value = '推荐'
		category.value = ''
		emit('reset')
	}
	watch(() => props.bottom, () => { if (!error.value && hasMore.value) more() })
	watch(() => props.search, () => { category.value = ''; topic.value = '推荐' })
	watch([() => props.city.id, () => props.maps], () => {
		category.value = ''
		sort.value = 0
		topic.value = '推荐'
		categories.value = []
	})
	watch([() => props.city.id, () => props.maps, showLead, category, sort, () => props.maps ? props.search : ''], (_,__,cleanup) => {
		mapTicket++
		if (!props.maps && !showLead.value) return
		mapBusy.value = true
		mapError.value = false
		catalog.value = []
		offset.value = 0
		const timer = setTimeout(loadMaps, props.maps && props.search ? 320 : 0)
		cleanup(() => clearTimeout(timer))
	}, { immediate: true })
	watch([() => props.city.id, () => props.maps, topic, () => props.search], (_,__,cleanup) => {
		noteTicket++
		if (props.maps) return
		noteBusy.value = true
		noteError.value = false
		notes.value = []
		secondarySearch = false
		page.value = 1
		const timer = setTimeout(loadNotes, props.search ? 320 : 0)
		cleanup(() => clearTimeout(timer))
	}, { immediate: true })
</script>

<style scoped>
	@import './travel.css';
	.ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.feed { position:relative; }
	.feed .ordering { position:absolute; top:-56px; right:0; margin:0; }
	.feed .hero { width: 100%; padding: 10px; gap: 12px; border-radius: 18px; background: #fff; text-align: left; box-shadow: 0 4px 14px #1c4c8f08; }
	.hero .cover { flex: none; width: 74px; height: 62px; border-radius: 12px; background: #f2f6fb; }
	.hero-title { font-size: 16px; line-height: 22px; font-weight: 600; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.hero .small { margin-top: 4px; color: #626d7d; }
	.launch { flex:none; font-weight:600; padding-left:12px; border-left:1px dashed #d7e2ef; min-height:44px; font-size:13px; gap:2px; }
	@media (max-width:360px) {
		.feed .ordering .hint { font-size:12px; gap:0; }
		.feed .hero { gap:8px; }
		.hero .cover { width:56px; height:56px; }
		.hero .small { font-size:12px; }
	}
	.heading { font-weight: 650; font-size: 19px; margin: 8px 0 4px; min-height: 44px; }
	.heading .hint,.total { font-size: 13px; font-weight: 400; color: #626d7d; gap: 3px; }
	.total { margin-left: 8px; }
	.map-topics { display: block; margin-bottom: 14px; }
	.notes-heading { margin: 12px 0 0; }
	.feed .jump { gap: 2px; font-weight: 550; }
	.end { width: 100%; }
	.skeleton { border-radius: 18px; height: 185px; background: #e6ebf2; }
	.banner { height:82px; }
</style>
