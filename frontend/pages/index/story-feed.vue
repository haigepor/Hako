<template>
	<view class="story-shell">
		<hako-journal-tools v-if="!space.demo" :active="0" @switch="archive('album')" @search="archive('search')" @create="emit('create')" />

		<view v-if="store.scope" class="quick-grid">
			<button hover-class="none" class="quick-card memory-card row" @click="archive(history ? 'memories' : 'calendar')">
				<view class="fill">
					<view class="quick-title">{{ history ? '往年今日' : '回忆日历' }}</view>
					<view class="quick-sub">{{ history ? historyLabel : '按日期回顾' }}</view>
				</view>
				<image class="quick-art" :src="artwork + (history ? 'life/story-memories.webp' : 'life/story-calendar.webp')" mode="aspectFit" aria-hidden="true" />
			</button>
			<button hover-class="none" class="quick-card row" @click="archive('drafts')">
				<view class="fill">
					<view class="quick-title">草稿箱</view>
					<view class="quick-sub">{{ draftCount ? draftCount + ' 篇待续' : '私密暂存' }}</view>
				</view>
				<image class="quick-art" :src="artwork + 'life/story-drafts.webp'" mode="aspectFit" aria-hidden="true" />
			</button>
		</view>

		<button
			hover-class="none"
			v-if="items.length && store.recordsFailed && !store.moreRecords"
			class="row retry center"
			@click="store.loadRecords(true)"
		>
			<hako-icon name="retry" :size="16" :color="theme.accent" />
			<text>记录同步失败，点此重试</text>
		</button>

		<view v-for="(month, i) in months" :key="month.key" class="month">
			<view class="between date-head">
				<text>{{ month.label }}</text>
				<button v-if="!i && history" hover-class="none" class="row calendar" aria-label="回忆日历" @click="archive('calendar')">
					<hako-icon name="calendar" :size="18" color="#101d32" />
					<text>日历</text>
				</button>
			</view>
			<view class="flow-grid">
				<view v-for="(column, side) in month.columns" :key="side" class="flow-column">
					<view v-for="card in column" :key="card.id" class="flow-card"
						@touchstart="managing = false" @longpress="manage(card.story)" @click="read(card.story, card.photo)">
						<view class="cover" :class="{ paper: !card.photo }">
							<view v-if="card.photo && card.ratio" class="flow-cover" :style="{ paddingTop: (100 / card.ratio) + '%' }">
								<view class="flow-image"><hako-photo :src="card.photo" mode="aspectFit" /></view>
							</view>
							<hako-photo v-else-if="card.photo" :src="card.photo" mode="widthFix" />
							<view v-else class="paper-body">
								<text class="quote" aria-hidden="true">“</text>
								<view class="words">{{ card.title }}</view>
							</view>
							<view class="row date-tag">
								<hako-icon v-if="card.story?.anniversaryDate" name="heartOn" :size="13" color="#eb6482" />
								{{ card.date }}
							</view>
							<view v-if="card.count > 1" class="row media-total">
								<hako-icon name="copy" :size="13" color="#fff" />{{ card.count }}
							</view>
							<view v-if="card.duration" class="row video-time">
								<hako-icon name="play" :size="12" color="#fff" />{{ duration(card.duration) }}
							</view>
						</view>
						<view v-if="card.photo && card.title" class="flow-title">{{ card.title }}</view>
						<view v-if="card.story?.location" class="row location">
							<hako-icon name="pin" :size="14" color="#71717a" />
							<text class="ellipsis">{{ card.story.location }}</text>
						</view>
						<view class="flow-meta">
							<template v-if="card.story">
								<view class="row faces">
									<image v-for="part in card.story.views" :key="part.author.id" class="flow-face"
										:src="part.author.avatar || (part.mine ? store.avatar : space.partnerAvatar)" mode="aspectFill" lazy-load />
								</view>
								<text class="flow-author">{{ card.story.views.length > 1 ? '我们' : card.story.views[0].author.name }}</text>
								<hako-icon v-if="card.story.favorite" name="bookmarkOn" :size="14" :color="theme.accent" />
								<button class="flow-action" hover-class="none" :aria-label="card.story.liked ? '取消喜欢' : '喜欢'"
									@click.stop="like(card.story)" @longpress.stop>
									<hako-icon :name="card.story.liked ? 'heartOn' : 'heart'" :size="17" :color="card.story.liked ? '#ff726c' : '#71717a'" />
									<text v-if="card.story.likeCount">{{ card.story.likeCount }}</text>
								</button>
							</template>
							<template v-else>
								<image class="flow-face" :src="store.avatar" mode="aspectFill" />
								<text class="flow-author">{{ store.me }}</text>
							</template>
						</view>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { type PropType, computed, ref, watch } from 'vue'
	import { archiveRecords } from '@/api/record-archive'
	import { beijingDate, markStory, type Story } from '@/api/records'
	import { showError } from '@/api/validation'
	import { kitchen, personal } from '@/utils/navigation'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoJournalTools from '@/components/hako-journal-tools/hako-journal-tools.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { storyMonths, type JournalItem } from './story-flow'

	const props = defineProps({ items: { type: Array as PropType<JournalItem[]>, required: true }, shown: Number })
	const emit = defineEmits<{ create: []; preview: [photo: string] }>()
	const { theme } = useTheme()
	const store = useDinner()
	const space = useSpace()
	const busy = ref(false)
	const historyLabel = ref('')
	const history = computed(() => !!historyLabel.value)
	const draftCount = ref(0)

	watch(() => store.scope, () => {
		historyLabel.value = ''
		draftCount.value = 0
	})

	watch([() => store.scope, () => props.shown], async ([scope], _, onCleanup) => {
		if (!scope) return
		let current = true
		onCleanup(() => { current = false })
		const today = beijingDate(Date.now()).slice(0, 10)
		const [past, drafts] = await Promise.allSettled([
			archiveRecords(scope, 'memories', { date: today, limit: 1 }),
			archiveRecords(scope, 'drafts', { limit: 1 })
		])
		if (!current) return
		historyLabel.value = ''
		if (past.status === 'fulfilled') {
			const memory = past.value.items[0]
			if (memory) {
				const years = Number(today.slice(0, 4)) - Number(beijingDate(memory.occurredAt).slice(0, 4))
				historyLabel.value = years === 1 ? '去年的今天' : years + ' 年前的今天'
			} else if (past.value.anniversary) historyLabel.value = '在一起的日子'
		}
		draftCount.value = drafts.status === 'fulfilled' ? drafts.value.total : 0
	}, { immediate: true })

	function archive(tab: string) {
		if (!store.scope) return personal('space')
		kitchen('archive', 'tab=' + tab)
	}
	let managing = false
	function manage(story?: Story) {
		if (!story) return
		managing = true
		kitchen('record', 'record=' + story.id + '&manage=1')
	}
	function read(story: Story | undefined, photo: string) {
		if (managing) return
		if (story) kitchen('record', 'record=' + story.id)
		else emit('preview', photo)
	}
	function duration(seconds: number) {
		return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
	}

	const months = computed(() => {
		const width = (Math.min(uni.getWindowInfo().windowWidth, 480) - 24 - 10) / 2
		return storyMonths(props.items, store.today, width)
	})

	async function like(story: Story) {
		if (busy.value) return
		busy.value = true
		try {
			const changed = await markStory(store.scope, story.id, { liked: !story.liked })
			const row = store.memories.find(m => m.id === story.id)
			if (row && 'liked' in row && row.liked !== changed.liked) {
				row.liked = changed.liked
				row.likeCount += row.liked ? 1 : -1
			}
		} catch (e) { showError(e) }
		finally { busy.value = false }
	}
</script>

<style scoped>
	@import '../../styles/waterfall.css';
	.quick-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
		margin-bottom: 8px;
	}
	.quick-grid .quick-card {
		background: linear-gradient(110deg, #f5f7ff, #e8edff 52%);
		border-radius: 18px;
		padding: 0 4px 0 14px;
		min-height: clamp(76px, 21vw, 92px);
		text-align: left;
		box-shadow: inset 0 0 0 1px #ffffff80;
	}
	.quick-grid .memory-card { background: linear-gradient(110deg, #fff5eb, #ffefdf 52%); }
	.quick-card:active { opacity: .78; }
	.quick-art {
		width: 46%;
		height: clamp(64px, 19vw, 88px);
		flex: none;
	}
	.quick-title { font-size: 16px; font-weight: 650; color: #101d32; }
	.quick-sub { margin-top: 4px; font-size: 13px; color: #656d80; }
	.retry {
		width: 100%;
		min-height: 44px;
		color: var(--accent);
		gap: 6px;
		font-size: 14px;
		background: #ffffff;
		border-radius: 16px;
		margin-bottom: 12px;
	}
	.month + .month { margin-top: 8px; }
	.date-head { min-height: 52px; padding: 0 4px; font-size: 19px; font-weight: 650; color: #101d32; }
	.date-head .calendar { gap: 5px; min-height: 44px; font-size: 14px; font-weight: 400; color: #101d32; }
	.flow-grid .flow-card { border-radius: 16px; padding-bottom: 0; }
	.flow-card:active { opacity: .88; }
	.cover { position: relative; }
	.cover .flow-cover { border-radius: 0; }
	.date-tag, .media-total, .video-time {
		position: absolute; gap: 3px; padding: 0 7px; height: 23px;
		border-radius: 12px; font-size: 12px; line-height: 1; pointer-events: none;
	}
	.date-tag {
		left: 8px; top: 8px; color: #27272a; font-weight: 500;
		background: rgba(255,255,255,.87); box-shadow: inset 0 0 0 1px #ffffff8c;
		-webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px);
	}
	.media-total, .video-time { right: 8px; color: #fff; background: #10172799; }
	.media-total { top: 8px; }
	.video-time { bottom: 8px; }
	.flow-card .flow-title { margin: 8px 10px 0; font-weight: 400; }
	.location { gap: 3px; padding: 5px 10px 0; line-height: 17px; color: #71717a; font-size: 12px; }
	.flow-card .flow-meta { min-height: 44px; }
	.flow-card .flow-action { margin-block: 0; }
	.flow-action:active { transform: scale(.92); }
	.faces .flow-face + .flow-face { margin-left: -6px; box-shadow: 0 0 0 2px white; }
	.paper { background: linear-gradient(145deg, var(--tint), #fff 115%); }
	.paper-body { padding: 46px 12px 14px; }
	.quote { position: absolute; top: 6px; right: 12px; font: 52px/1 Georgia, serif; color: var(--accent); opacity: .32; }
	.words {
		display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 5;
		overflow: hidden; overflow-wrap: anywhere; white-space: pre-line;
		font-size: 15px; line-height: 22px; color: #27272a;
	}
	@media (max-width: 355px) {
		.quick-grid .quick-card { padding-left: 10px; }
		.quick-title { font-size: 15px; }
		.quick-sub { font-size: 12px; }
		.quick-art { width: 42%; }
		.date-head { font-size: 18px; }
	}
</style>
