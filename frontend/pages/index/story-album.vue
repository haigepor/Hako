<template>
	<view class="album-page">
		<scroll-view class="album-scroll" scroll-y :show-scrollbar="false" :scroll-top="scrollTop"
			:refresher-enabled="!sheet && !preview" :refresher-triggered="refreshing" :lower-threshold="240"
			@refresherrefresh="emit('refresh')" @scroll="track($event.detail.scrollTop)" @scrolltolower="more(false)">
			<view class="album-body">
				<template v-if="!scope">
					<hako-skeleton v-if="auth.busy || (auth.signedIn && !space.failed && space.pair === undefined)" layout="grid" label="正在读取双人空间" />
					<hako-empty v-else-if="space.failed" failed title="无法读取双人空间" action="重试" @action="space.refresh()" />
					<hako-empty v-else :art="artwork + 'kitchen/diary.png'" title="一起留下日常"
						:hint="auth.signedIn ? '和另一半配对后，就能一起回看日常。' : '登录后查看你们的记录。'"
						:action="auth.signedIn ? '去配对' : '登录'" @action="account(auth.signedIn ? 'space' : 'login')" />
				</template>
				<template v-else>
					<view class="between album-controls">
						<view class="row media-picker">
							<view class="indicator" :style="{ transform: 'translateX(' + mediaIndex * 100 + '%)' }" />
							<button v-for="(option,i) in mediaOptions" :key="option.label" class="media-type center"
								hover-class="none" :class="{ selected: mediaIndex === i }" :aria-selected="mediaIndex === i"
								@click="selectMedia(i)">{{ option.label }}</button>
						</view>
						<view class="row album-actions">
							<button class="touch center" hover-class="none" aria-label="日历回顾" @click="calendar">
								<hako-icon name="calendar" :size="21" color="#344159" />
							</button>
							<view class="divider" />
							<button class="row touch refine" hover-class="none" @click="sheet = true">
								<hako-icon name="filter" :size="19" :color="chips.length ? theme.accent : '#344159'" />
								<text :class="{ accent: chips.length }">筛选{{ chips.length || '' }}</text>
							</button>
						</view>
					</view>
					<view v-if="month" class="between month-selection">
						<picker mode="date" fields="month" :value="month" :end="today.slice(0,7)" @change="setMonth(String($event.detail.value))">
							<view class="row month-label">{{ monthLabel(month) }}<text v-if="loaded" class="amount">{{ total }} 项</text><hako-icon name="down" :size="15" /></view>
						</picker>
						<button hover-class="none" class="touch accent" @click="setMonth('')">全部月份</button>
					</view>
					<view v-if="chips.length" class="chips active-filters">
						<button hover-class="none" v-for="chip in chips" :key="chip.id" class="chip chosen" :aria-label="'移除筛选：' + chip.label" @click="drop(chip.id)">
							{{ chip.label }}<hako-icon name="x" :size="14" :color="theme.accent" />
						</button>
					</view>
					<hako-empty v-if="failure && !loaded" failed title="相册加载失败" :hint="failure" action="重试" @action="load()" />
					<view v-else-if="!loaded" class="mosaic featured loading-grid" aria-label="正在读取相册" aria-busy="true">
						<view v-for="n in 6" :key="n" class="asset placeholder" />
					</view>
					<template v-else>
						<button v-if="failure && !appendFailed" class="row center retry" hover-class="none" @click="load()">
							<hako-icon name="retry" :color="theme.accent" :size="16" />同步失败，点此重试
						</button>
						<view v-for="group in albums" :key="group.month" class="album-group">
							<view v-if="!month" class="between month-row">
								<button class="row month-label" hover-class="none" @click="setMonth(group.month)">
									{{ monthLabel(group.month) }}<hako-icon name="next" :size="16" color="#344159" />
								</button>
								<text class="amount">{{ group.count }} 项</text>
							</view>
							<view class="mosaic" :class="{ single: group.items.length === 1, featured: group.items.length >= 5 }">
								<button v-for="(p,i) in group.items" :key="p.recordId + p.photo.id" class="asset" :class="{ wide: i >= group.pairStart }"
									hover-class="pressed" :hover-start-time="20" :hover-stay-time="90"
									:aria-label="beijingDate(p.occurredAt) + ' ' + p.author.name + (p.photo.kind === 'video' ? '的视频' : '的照片')" @click="openMedia(group.month,i)">
									<hako-photo :src="p.photo.thumb" />
									<view v-if="p.favorite" class="flag"><hako-icon name="bookmarkOn" :size="19" color="#fff" /></view>
									<view v-if="p.photo.kind === 'video'" class="duration row"><hako-icon name="play" color="#fff" :size="14" />{{ duration(p.photo.durationMs) }}</view>
								</button>
							</view>
						</view>
						<view v-if="!photos.length && !failure" class="empty-panel">
							<image :src="kitchenArt + 'archive-album.png'" mode="aspectFit" aria-hidden="true" />
							<view class="heading">{{ empty.text }}</view>
							<button class="pill" hover-class="none" @click="resolveEmpty">{{ empty.action }}</button>
							<button class="link center retry" hover-class="none" @click="calendar">
								<hako-icon name="calendar" :size="17" :color="theme.accent" />打开日历
							</button>
						</view>
						<button v-if="appendFailed || (!failure && total > photos.length)" class="center retry" :disabled="busy" hover-class="none" @click="more(true)">
							{{ busy ? '加载中…' : appendFailed ? '读取更早的内容失败，点此重试' : '加载更多' }}
						</button>
					</template>
				</template>
			</view>
		</scroll-view>
		<archive-filter v-if="sheet" :selected-month="month" album :today="today" :filters="filters" @close="sheet = false" @apply="applyFilters" />
		<story-media-viewer v-if="preview" :items="preview.items" :start="preview.start" :story="preview.story"
			album :story-failed="preview.failed" @retry="refreshPreview" @close="closePreview" @select-media="changePreview" @favorite="favorite" />
	</view>
</template>

<script setup lang="ts">
	import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
	import { artwork, kitchenArt } from '@/utils/artwork'
	import { account, kitchen } from '@/utils/navigation'
	import { album, beijingDate, detail, type Story } from '@/api/records'
	import type { ArchiveFilters } from '@/api/record-archive'
	import type { StoryMedia } from '@/api/record-media'
	import { message } from '@/api/validation'
	import { ApiError } from '@/api/request'
	import { useTheme } from '@/composables/useTheme'
	import { useAuthStore } from '@/stores/auth'
	import { useDinner } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import StoryMediaViewer from '@/components/hako-story-media/hako-story-media.vue'
	import ArchiveFilter from '@/components/hako-archive-filter/hako-archive-filter.vue'

	const props = defineProps<{ initialMonth: string; refreshing: boolean }>()
	const emit = defineEmits<{ refresh: []; overlay: [boolean] }>()
	const { theme } = useTheme()
	const auth = useAuthStore()
	const space = useSpace()
	const dinner = useDinner()
	const scope = computed(() => dinner.scope)
	const today = ref(beijingDate(Date.now()).slice(0,10))
	const month = ref(props.initialMonth)
	const filters = ref<ArchiveFilters>({})
	const sheet = ref(false)
	const chips = computed(() => {
		const entries: { id: keyof ArchiveFilters; label: string }[] = []
		const f = filters.value
		if (f.person) entries.push({ id:'person', label: f.person === 'me' ? '我上传' : '另一半上传' })
		if (f.withOrder) entries.push({ id:'withOrder', label:'已关联菜单' })
		if (f.favorite) entries.push({ id:'favorite', label:'仅看收藏' })
		return entries
	})
	type Photo = Awaited<ReturnType<typeof album>>['items'][number]
	const photos = ref<Photo[]>([])
	const mediaOptions = [
		{ label: '全部', id: undefined }, { label: '照片', id: 'image' }, { label: '视频', id: 'video' }
	] as const
	const mediaIndex = computed(() => mediaOptions.findIndex(option => option.id === filters.value.media))
	const calendarDate = computed(() => !month.value ? today.value : photos.value.length
		? beijingDate(photos.value[0].occurredAt).slice(0,10) : month.value + '-01')
	const partialMonth = ref<{ key: string; count: number }>()
	const albums = computed(() => {
		const groups = new Map<string, Photo[]>()
		for (const photo of photos.value) {
			const key = beijingDate(photo.occurredAt).slice(0,7)
			const items = groups.get(key)
			if (items) items.push(photo)
			else groups.set(key, [photo])
		}
		return Array.from(groups, ([key, items], index) => {
			const n = items.length
			// 只在首屏候选中挑收藏封面，避免追加旧照片时整月重新排序。
			const cover = n >= 5 ? items.slice(0, 6).findIndex(p => p.favorite) : -1
			if (cover > 0) items.unshift(...items.splice(cover, 1))
			// 大图与右侧两张占满两行。余一张时，把末尾四张排成两对。
			const pairStart = n === 1 || n % 3 === 0 ? n : n - (n % 3 === 1 ? 4 : 2)
			const pending = index === groups.size - 1 && photos.value.length < total.value
			const count = !pending ? n : partialMonth.value?.key === key ? partialMonth.value.count : n + '+'
			return { month: key, items, pairStart, count }
		})
	})
	const preview = ref<{ items: StoryMedia[]; start: number; current: string; story?: Story; failed?: boolean }>()
	const total = ref(0)
	const busy = ref(false)
	const loaded = ref(false)
	const failure = ref('')
	const appendFailed = ref(false)
	let ticket = 0
	let mediaRevision = 0
	const scrollTop = ref(0)
	let position = 0
	function track(top: number) {
		position = top
	}
	async function resetScroll() {
		if (position <= 0) return
		scrollTop.value = position
		await nextTick()
		scrollTop.value = 0
		track(0)
	}
	watch(() => sheet.value || !!preview.value, visible => emit('overlay', visible))
	onUnmounted(() => { ticket++; mediaRevision++ })
	watch(scope, (id, previous) => {
		if (previous) {
			ticket++
			mediaRevision++
			month.value = ''
			filters.value = {}
			preview.value = undefined
			sheet.value = false
			resetList()
		}
		if (id) void load()
	}, { immediate: true })

	async function reload() {
		today.value = beijingDate(Date.now()).slice(0,10)
		const listed = await load()
		if (!listed || !preview.value) return listed
		const open = preview.value
		const group = albums.value.find(g => g.items.some(p => p.photo.id === open.current))
		if (!group) {
			closePreview()
			return true
		}
		open.items = group.items.map(p => p.photo)
		return refreshPreview()
	}
	defineExpose({ reload })
	function resetList() {
		void resetScroll()
		loaded.value = false
		failure.value = ''
		total.value = 0
		partialMonth.value = undefined
		photos.value = []
	}
	function more(retry: boolean) {
		if (busy.value || !loaded.value || sheet.value || preview.value || photos.value.length >= total.value) return
		if (retry || !failure.value) void load(true)
	}

	async function load(append = false, minimum = 24): Promise<boolean> {
		const id = scope.value
		if (!id) return false
		const active = ++ticket
		busy.value = true
		failure.value = ''
		appendFailed.value = false
		try {
			const options: Record<string,string|number> = {}
			for (const [key, value] of Object.entries(filters.value)) {
				if (value) options[key] = value
			}
			if (month.value) options.month = month.value
			const offset = append ? photos.value.length : 0
			const target = append ? offset + 24 : Math.max(minimum, photos.value.length)
			const images: Photo[] = []
			let size = 0
			let cursor = offset
			do {
				const result = await album(id, { ...options, offset: cursor, limit: Math.min(50, target - cursor) })
				if (active !== ticket) return false
				size = result.total
				images.push(...result.items)
				if (!result.items.length) break
				cursor += result.items.length
			} while (cursor < target && cursor < size)
			// 另一人新增或撤回记录后，原偏移指向的内容已经改变。连同刚请求的页一起刷新。
			if (append && size !== total.value) return load(false, target)
			const all = append ? photos.value.concat(images) : images
			photos.value = [...new Map(all.map(p => [p.recordId + p.photo.id, p])).values()]
			total.value = size
			if (!month.value && photos.value.length && photos.value.length < size) {
				// 只有分页末尾的月份可能被截断。复用当月查询，补齐数量但不阻塞出图。
				const key = beijingDate(photos.value[photos.value.length - 1].occurredAt).slice(0,7)
				if (!append || partialMonth.value?.key !== key) {
					partialMonth.value = undefined
					void album(id, { ...options, month: key, limit: 1 }).then(result => {
						if (active === ticket) partialMonth.value = { key, count: result.total }
					}).catch(() => { /* 离线时仍显示已加载的下限。 */ })
				}
			}
			loaded.value = true
			return true
		} catch (err) {
			if (active === ticket) {
				if (err instanceof ApiError && err.code === 'couple_not_found') space.update(null)
				else {
					failure.value = message(err)
					appendFailed.value = append
				}
			}
			return false
		} finally {
			if (active === ticket) busy.value = false
		}
	}

	function selectMedia(i: number) {
		if (mediaIndex.value !== i) applyFilters({ ...filters.value, media: mediaOptions[i].id })
	}
	function applyFilters(value: ArchiveFilters, selectedMonth = month.value) {
		month.value = selectedMonth
		sheet.value = false
		filters.value = {...value}
		resetList()
		void load()
	}
	function drop(id: keyof ArchiveFilters) {
		const next = { ...filters.value }
		delete next[id]
		applyFilters(next)
	}
	function setMonth(value: string) {
		applyFilters(filters.value, value)
	}
	function calendar() {
		kitchen('archive', 'tab=calendar&day=' + calendarDate.value)
	}
	const empty = computed(() => {
		if (chips.value.length || filters.value.media) return { text: '没有符合筛选条件的内容', action: '清除筛选' }
		if (month.value) return { text: '这个月还没有照片或视频', action: '查看全部月份' }
		return { text: '还没有共同的照片或视频', action: '记录第一刻' }
	})
	function resolveEmpty() {
		if (chips.value.length || filters.value.media) return applyFilters({})
		if (month.value) return setMonth('')
		kitchen('record')
	}

	function openMedia(key: string, start: number) {
		const group = albums.value.find(g => g.month === key)
		if (!group || preview.value) return
		const items = group.items.map(p => p.photo)
		preview.value = { items, start, current: items[start].id }
		void refreshPreview()
	}
	function changePreview(id: string) {
		const open = preview.value
		if (!open || open.current === id) return
		open.current = id
		const selected = photos.value.find(p => p.photo.id === id)
		if (open.story && selected?.recordId === open.story.id) return
		open.story = undefined
		void refreshPreview()
	}
	async function refreshPreview() {
		const open = preview.value
		if (!open) return true
		const photo = photos.value.find(p => p.photo.id === open.current)
		if (!photo) return false
		open.failed = false
		const revision = ++mediaRevision
		try {
			const story = await detail(scope.value, photo.recordId)
			if (revision !== mediaRevision || preview.value !== open) return true
			if (!story.views.some(v => v.photos.some(m => m.id === open.current))) {
				preview.value = undefined
				uni.showToast({ title: '这项内容已移除', icon: 'none' })
				return load()
			}
			open.story = story
			return true
		} catch (err) {
			if (revision !== mediaRevision || preview.value !== open) return true
			if (!(err instanceof ApiError) || (err.status !== 404 && err.status !== 401)) {
				open.failed = !open.story
				return false
			}
			preview.value = undefined
			if (err.code === 'couple_not_found') space.update(null)
			else void load()
			return true
		}
	}
	function favorite(id:string,value:boolean) {
		for (const photo of photos.value) if (photo.recordId === id) photo.favorite = value
		if (preview.value?.story?.id === id) preview.value.story.favorite = value
	}
	function closePreview() {
		preview.value = undefined
		if (filters.value.favorite) void load()
	}

	function duration(ms:number) {
		const seconds = Math.ceil(ms/1000)
		return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
	}
	function monthLabel(value:string) {
		return value.slice(0,4)+'年'+Number(value.slice(5,7))+'月'
	}
</script>

<style scoped>
	.album-page, .album-scroll { height: 100%; }
	.album-body { padding: 0 10px calc(100px + var(--safe)); color: #18181b; }
	.album-page .retry { width: 100%; min-height: 48px; color: var(--accent); font-size: 14px; gap: 6px; }
	.album-page .chip { min-height: 44px; max-width: 100%; height: auto; gap: 6px; padding: 7px 14px; }
	.album-controls { padding: 0 2px; color: #344159; margin-top: 0; }
	.media-picker { position: relative; box-sizing: border-box; width: 56%; height: 34px; padding: 0 3px; border-radius: 24px; background: #e7edf6e0; }
	.media-picker .indicator {
		position: absolute; left: 3px; top: 3px; width: calc((100% - 6px) / 3); height: 28px;
		border-radius: 18px; background: #fff; box-shadow: 0 1px 4px #132f5909;
		transition: transform 240ms var(--out);
	}
	.album-page .media-type { position: relative; flex: 1; font-size: 14px; height: 44px; transition: color 160ms ease; }
	.album-page .media-type.selected { color: var(--accent); font-weight: 600; }
	.album-actions .divider { width: 1px; height: 15px; background: #a5b4ca; margin: 0 4px; }
	.album-page .refine { padding: 0 3px 0 11px; font-size: 14px; gap: 5px; }
	.album-actions button:active, .month-label:active { opacity: .55; }
	.album-page .active-filters { margin: 6px 2px; }
	.month-row, .month-selection { margin: 0 2px 2px; }
	.album-group + .album-group { margin-top: 6px; }
	.album-page .month-label { gap: 5px; margin: 0; min-height: 44px; font-size: 18px; font-weight: 700; color: #10192d; }
	.album-page .amount { font-variant-numeric: tabular-nums; font-weight: 400; color: #657187; font-size: 13px; }
	.mosaic {
		display: grid; gap: 4px; margin-inline: -2px;
		grid-template-columns: repeat(6,minmax(0,1fr));
		grid-auto-rows: min(calc((100vw - 24px) / 3),152px);
	}
	.mosaic.single { grid-auto-rows: min(56vw,268px); }
	.mosaic .asset {
		position: relative; overflow: hidden; grid-column: span 2; border-radius: 9px; width: 100%; height: 100%;
		background: #e6ebf2; transition: transform 150ms var(--out), opacity 150ms ease;
	}
	.mosaic .asset.pressed { transform: scale(.975); opacity: .8; }
	.mosaic.featured .asset:first-child { grid-column: span 4; grid-row: span 2; }
	.mosaic .asset.wide { grid-column: span 3; }
	.mosaic.single .asset { grid-column: span 6; border-radius: 12px; }
	.mosaic.loading-grid { margin-top: 46px; }
	.month-selection + .mosaic.loading-grid { margin-top: 0; }
	.mosaic .placeholder { animation: album-pulse 1.2s ease-in-out infinite alternate; }
	@keyframes album-pulse { to { opacity: .45; } }
	.flag { position: absolute; top: 7px; right: 6px; filter: drop-shadow(0 1px 4px #0005); }
	.duration { position: absolute; bottom: 6px; right: 6px; background: #11192a88; border-radius: 14px; color: white; font-size: 12px; gap: 2px; padding: 2px 7px 2px 4px; }
	.asset .duration { right: 0; bottom: 0; left: 0; padding: 18px 7px 6px; justify-content: flex-end; font-weight: 600; background: linear-gradient(transparent,#09172970); border-radius: 0; text-shadow: 0 1px 2px #0005; }
	@media (max-width: 355px) {
		.media-picker { width: 51%; }
		.album-actions .divider { margin: 0 1px; }
		.album-page .refine { padding-left: 6px; }
	}
	.empty-panel { padding: min(8vh,68px) 8px 12px; text-align: center; }
	.empty-panel image { width: 148px; height: 128px; margin: 0 auto 20px; }
	.empty-panel .pill { margin: 20px auto 0; width: min(184px,88%); height: 46px; }
</style>
