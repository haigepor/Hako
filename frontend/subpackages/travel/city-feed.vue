<template>
	<view class="travel feed" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<spot-matches v-if="search" :city-id="city.id" :query="search" :preview="preview" />
		<template v-if="maps">
			<view class="between heading" :class="{ ordering: !search }">
				<text class="ellipsis">{{ search ? '相关地图' : '精选地图' }}<text v-if="catalog.length" class="total">{{ total }} 张</text></text>
				<picker :range="sortOptions" range-key="name" :value="sort" @change="sort = Number($event.detail.value)">
					<view class="row hint touch" :aria-label="total + ' 张地图，' + sortOptions[sort].name">{{ sortOptions[sort].name }}<hako-icon name="down" :size="14" color="#71717a" /></view>
				</picker>
			</view>
			<topic-tabs v-if="categories.length" filters :labels="mapTopics" :active="category || '全部'" @select="category = $event === '全部' ? '' : $event" />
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
	import MapGrid from './map-grid.vue'
	import NoteGrid from './note-grid.vue'
	import TopicTabs from './topic-tabs.vue'
	import SpotMatches from './spot-matches.vue'
	import TravelPrompt from './travel-prompt.vue'

	const props = defineProps({
		city: { type: Object as PropType<Destination>, required: true },
		maps: Boolean,
		search: { type: String, required: true },
		bottom: { type: Number, required: true }
	})
	const emit = defineEmits<{ browse: []; reset: []; cities: [] }>()
	const { theme } = useTheme()
	const catalog = ref<MapSummary[]>([])
	const categories = ref<string[]>([])
	const category = ref('')
	const mapTopics = computed(() => ['全部', ...categories.value])
	const sortOptions = [{ name: '推荐排序', key: 'recommend' },{ name: '最近更新', key: 'latest' },{ name: '最多点赞', key: 'likes' }]
	const sort = ref(0)
	const total = ref(0)
	const offset = ref<number | null>(0)
	const mapBusy = ref(false)
	const mapError = ref(false)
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
		await (props.maps ? loadMaps() : loadNotes())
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
	watch([() => props.city.id, () => props.maps, category, sort, () => props.maps ? props.search : ''], (_,__,cleanup) => {
		mapTicket++
		if (!props.maps) return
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
	.feed { position: relative; }
	.feed .ordering { margin: 0; }
	.heading { font-weight: 700; font-size: 18px; color: #18181b; margin: 8px 0 4px; min-height: 44px; }
	.heading .hint,.total { font-size: 13px; font-weight: 400; color: #71717a; gap: 3px; }
	.total { margin-left: 8px; }
	.notes-heading { margin: 12px 0 0; }
	.feed .jump { gap: 2px; font-weight: 600; }
	.end { width: 100%; }


</style>
