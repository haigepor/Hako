<template>
	<view class="life main" :class="[background, { 'themed-top': themeId !== 'lake' }]" :style="{ '--accent': theme.accent, '--tint': theme.tint, '--sky': theme.sky, '--sun': theme.sun, '--ridge': theme.ridge }">
		<view v-if="store.tab === 0" class="morning" :style="{ opacity: skyOpacity }" aria-hidden="true">
			<image v-if="themeId === 'lake'" class="clouds" :src="artwork + 'life/home-sky.webp'" mode="scaleToFill" />
			<view v-else class="clouds themed-sky" />
			<image class="vapor" :src="artwork + 'life/cloud.webp'" mode="scaleToFill" />
			<view v-for="n in 7" :key="n" class="meteor" :class="'star-' + n" />
		</view>
		<image v-else-if="store.tab === 2" class="journal-sky" :src="artwork + 'life/story-sky.webp'" mode="scaleToFill" aria-hidden="true" />
		<image v-else-if="themeId === 'lake'" class="sky tab-backdrop" :src="artwork + 'life/morning.webp'" mode="scaleToFill" aria-hidden="true" />
		<hako-header :title="store.tab === 0 ? 'Hako' : store.tab === 2 ? (space.demo && memories.length ? '' : '我们的日常') : tabs[store.tab].label"
			:brand="store.tab <= 2" :joined="store.tab === 0" :raised="store.tab === 0 ? ideasStuck : store.tab !== 2 && scrolled" root>
			<view v-if="store.tab === 2 && !(space.demo && memories.length)" class="journal-heart" aria-hidden="true">
				<hako-icon name="journalHeart" :size="32" :color="theme.accent" />
			</view>
		</hako-header>
		<view v-if="store.tab === 2 && space.demo && memories.length" class="between timeline-title">
			<text>我们的日常</text>
			<button class="pill soft" hover-class="none" @click="startRecord">
				<hako-icon name="add" :size="17" :color="theme.accent" />记录
			</button>
		</view>
		<view v-if="store.tab === 2 && !space.demo" class="journal-bar">
			<hako-journal-tools :active="albumOpen ? 1 : 0" @switch="switchJournal"
				@search="store.scope ? kitchen('archive','tab=search') : personal('space')" @create="startRecord" />
		</view>
		<view v-if="store.tab === 0 || store.tab === 2" class="journal-deck">
			<scroll-view :key="store.tab" scroll-y class="content" :class="{ 'pane-hidden': albumOpen }" :aria-hidden="albumOpen" refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="pull"
				:show-scrollbar="false" :scroll-into-view="ideasAnchor" :lower-threshold="280" @scroll="onScroll($event.detail.scrollTop)" @scrolltolower="feed?.more()">
				<home-head v-if="store.tab === 0" :shown="shown" />
				<view class="journal">
					<story-feed v-if="store.tab === 2" :items="memories" :shown="shown" @preview="preview" />
					<view v-if="store.tab === 0" class="row journal-title">
						<view class="row fill journal-heading">
							<text>我们的日常</text>
							<hako-icon name="journalHeart" :size="22" :color="theme.accent" />
						</view>
						<button v-if="memories.length" class="row touch all" hover-class="none" @click="store.tab = 2">
							全部<hako-icon name="next" :size="14" color="#71717a" />
						</button>
						<button v-if="memories.length" class="center touch" aria-label="发布记录" hover-class="none" @click="startRecord">
							<view class="pill publish"><hako-icon name="add" color="#fff" :size="17" />记录</view>
						</button>
					</view>
					<view v-if="memories.length && store.tab === 0" class="moments">
						<button v-for="(item, i) in memories" :key="item.id || i" class="moment" :class="{ note: !item.photo }" hover-class="none" @click="read(item)">
							<view v-if="item.photo" class="moment-image">
								<hako-photo eager :src="item.photo" />
								<view v-if="item.photos && item.photos.length > 1" class="row media-count">
									<hako-icon name="copy" color="#fff" :size="14" />{{ item.photos.length }}
								</view>
							</view>
							<view v-else class="center words"><hako-icon name="book" :color="theme.accent" :size="24" /></view>
							<view class="moment-copy">
								<view class="moment-title">{{ item.title }}</view>
								<view class="row moment-date">
									<hako-icon name="calendar" :size="14" :color="item.photo ? '#fff' : '#656e7e'" />
									{{ momentDate(item.time) }}
								</view>
							</view>
						</button>
					</view>
					<hako-skeleton v-else-if="waiting && !memories.length" layout="journal" label="正在加载日常" :rows="1" />
					<button v-else-if="!memories.length" class="diary-empty" hover-class="none" @click="recordsUnavailable ? retryRecords() : startRecord()">
						<image class="diary-art" :src="artwork + 'life/diary.webp'" mode="aspectFit" />
						<view class="diary-title">{{ recordsUnavailable ? '日常加载失败' : '记下第一篇日常' }}</view>
						<view class="diary-hint">{{ recordsUnavailable ? '检查网络后再试试。' : '拍张照片，写两句日常。' }}</view>
						<view v-if="recordsUnavailable" class="pill diary-action">
							<hako-icon name="retry" color="#fff" :size="18" />重新加载
						</view>
						<view v-else class="pill diary-action">
							<hako-icon :name="space.signedIn && !space.pair ? 'add' : 'camera'" color="#fff" :size="18" />
							{{ !space.signedIn ? '登录后记录' : !space.pair ? '邀请另一半' : '写第一篇' }}
						</view>
					</button>
					<button hover-class="none" v-if="store.tab === 2 && store.moreRecords" class="center more-records" :disabled="store.recordsLoading" @click="store.loadRecords()">
						{{ store.recordsLoading ? '加载中…' : store.recordsFailed ? '重新加载' : '更早的日常' }}
					</button>
					<button v-if="past" class="row past" hover-class="none" @click="openPast">
						<view v-if="past.photo" class="past-print">
							<view class="past-photo"><hako-photo :src="past.photo" /></view>
						</view>
						<image v-else class="past-art" :src="artwork + 'life/story-memories.webp'" mode="aspectFit" aria-hidden="true" />
						<view class="fill">
							<view class="row past-heading">
								<text>往年今日</text>
								<text class="past-year">{{ past.year }}年</text>
							</view>
							<view class="past-title ellipsis">{{ past.title }}</view>
						</view>
						<hako-icon name="next" :size="17" color="#92745c" />
					</button>
				</view>
				<view v-if="store.tab === 0" id="ideas-start">
					<idea-feed ref="feed" :stuck="ideasStuck" @restart="restartFeed" />
				</view>
			</scroll-view>
			<view v-if="store.tab === 2 && albumVisited && !space.demo" class="album-pane" :class="{ 'pane-hidden': !albumOpen }" :aria-hidden="!albumOpen">
				<story-album ref="albumPane" :initial-month="initialMonth" :refreshing="refreshing" @refresh="pull" @overlay="albumOverlay = $event" />
			</view>
		</view>
		<scroll-view v-else-if="store.tab === 1" class="content" scroll-y refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="pull" :show-scrollbar="false" @scroll="scrolled = $event.detail.scrollTop > 0">
			<toolbox :shown="shown" />
		</scroll-view>
		<scroll-view v-else :key="store.tab" class="content" refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="pull" scroll-y :show-scrollbar="false" @scroll="scrolled = $event.detail.scrollTop > 0">
			<view class="profile">
					<button class="row identity" hover-class="none" @click="space.signedIn ? personal('edit') : account('login')">
						<view v-if="!space.signedIn" class="avatar center guest"><hako-icon name="userOn" color="#a2b6d1" :size="49" /></view>
						<image v-else class="avatar" :src="store.avatar" mode="aspectFill" />
						<view class="fill">
							<view class="ellipsis">{{ space.signedIn ? store.me : "登录 Hako" }}</view>
							<view class="muted row">{{ space.signedIn ? '编辑资料' : '登录后同步两个人的日常' }}<hako-icon name="next" :size="14" color="#71717a" /></view>
						</view>
					</button>
					<button class="house" hover-class="none" @click="personal('space')">
						<image class="sky" :src="artwork + 'life/house.jpg'" />
						<view class="house-copy">
							<view class="ellipsis">{{ space.pair ? "我和" + store.partner : spaceLabel }}</view>
							<view v-if="space.pair?.anniversary" class="row">在一起<text>{{ space.pair.daysTogether }}</text>天<hako-icon name="next" :size="13" /></view>
							<view v-else class="row">{{ space.pair ? '设置恋爱纪念日' : '开启我们的空间' }}　›</view>
						</view>
					</button>
				<view v-for="(section, i) in mine" :key="i" class="panel">
					<button v-for="item in section" :key="item.label" class="entry row" hover-class="none" @click="open(item)">
						<hako-icon :name="item.icon" :color="item.color" :size="21" />
						<text class="fill">{{ item.label }}</text>
						<hako-icon name="next" color="#71717a" :size="15" />
					</button>
				</view>
				<button hover-class="none" v-if="space.demo && store.tab === 3" class="link center exit-demo" @click="space.preview('off')">退出交互预览</button>
			</view>
		</scroll-view>
		<hako-gallery v-if="gallery >= 0" class="viewer" :photos="fullPhotos" :thumbnails="photos" :start="gallery" @close="gallery = -1" />
		<idea-filters v-if="store.tab === 0 && ideas.panel" />
		<hako-main-nav v-if="!albumOpen || !albumOverlay" :active="store.tab" @select="store.tab = $event" />
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { computed, getCurrentInstance, nextTick, ref, watch } from 'vue'
	import { onLoad, onShow } from '@dcloudio/uni-app'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import HakoMainNav from '@/components/hako-main-nav/hako-main-nav.vue'
	import { tabs } from '@/components/hako-main-nav/tabs'
	import HakoJournalTools from '@/components/hako-journal-tools/hako-journal-tools.vue'
	import StoryAlbum from './story-album.vue'
	import StoryFeed from './story-feed.vue'
	import type { JournalItem } from './story-flow'
	import { beijingDate, type Story } from '@/api/records'
	import { archiveRecords } from '@/api/record-archive'
	import { useIdeas } from '@/stores/ideas'
	import HomeHead from './home-head.vue'
	import IdeaFeed from './idea-feed.vue'
	import IdeaFilters from './idea-filters.vue'
	import Toolbox from './toolbox.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoGallery from '@/components/hako-gallery/hako-gallery.vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useAuthStore } from '@/stores/auth'
	import { useDinner } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { account, kitchen, personal } from '@/utils/navigation'

	const store = useDinner()
	const feed = ref<InstanceType<typeof IdeaFeed>>()
	const space = useSpace()
	const auth = useAuthStore()
	const albumOpen = ref(false)
	const albumVisited = ref(false)
	const albumOverlay = ref(false)
	const initialMonth = ref('')
	const albumPane = ref<InstanceType<typeof StoryAlbum>>()

	function switchJournal(index: number) {
		albumOpen.value = index === 1
		if (albumOpen.value) albumVisited.value = true
	}
	onLoad(options => {
		if (options?.journal !== 'album') return
		store.tab = 2
		const month = options.month || ''
		initialMonth.value = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month) && month <= beijingDate(Date.now()).slice(0, 7) ? month : ''
		switchJournal(1)
	})
	watch([() => store.tab, () => space.demo], ([tab, demo]) => {
		if (tab === 2 && !demo) return
		albumOpen.value = albumVisited.value = albumOverlay.value = false
		initialMonth.value = ''
	})

	// 两个面板共用一条日常同步连接，首次进入相册前不请求媒体。
	useSpaceSync({ records: async () => {
		const [, , synced] = await Promise.all([store.loadRecords(true), space.refresh(), albumPane.value?.reload()])
		return !store.recordsFailed && !space.failed && synced !== false
	} })
	const shown = ref(0)
	const scrolled = ref(false)
	const ideasStuck = ref(false)
	const ideasAnchor = ref('')
	async function restartFeed() {
		if (!ideasStuck.value) return
		// 先复位上一次锚点，再发新的滚动指令，留到下一次操作才清除。
		if (ideasAnchor.value) {
			ideasAnchor.value = ''
			await nextTick()
		}
		if (store.tab === 0) ideasAnchor.value = 'ideas-start'
	}
	const owner = getCurrentInstance()?.proxy
	// 观察灵感区上一段的实际底边，兼容日常空态、往年今日和异步加载后的高度变化。
	watch(feed, (current, _, cleanup) => {
		if (!current || !owner) return
		const scope = (owner as unknown as { $scope?: { createIntersectionObserver?: (options?: Record<string, unknown>) => UniNamespace.IntersectionObserver } })?.$scope
		const observer = scope?.createIntersectionObserver ? scope.createIntersectionObserver({ nativeMode: true }) : uni.createIntersectionObserver(owner, { nativeMode: true })
		// scroll-into-view 会将小数像素取整，预留 1px 避免切换分类时吸顶状态闪断。
		observer.relativeTo('.content', { top: -1 }).observe('.journal', result => {
			ideasStuck.value = result.intersectionRatio === 0 && result.boundingClientRect.bottom <= result.relativeRect.top + 1
		})
		cleanup(() => observer.disconnect())
	}, { flush: 'post' })
	const skyOpacity = ref(1)
	watch(() => store.tab, () => {
		scrolled.value = false
		ideasStuck.value = false
		ideasAnchor.value = ''
		skyOpacity.value = 1
	})
	function onScroll(top: number) {
		if (store.tab === 2) return
		if (store.tab !== 0) {
			scrolled.value = top > 0
			return
		}
		// 头像区仍在时保留整幅天空，随工具区上移整体淡出。
		const progress = Math.min(1, Math.max(0, (top - 64) / 160))
		skyOpacity.value = 1 - Math.round(progress * 32) / 32
	}
	onShow(() => {
		store.showToday()
		shown.value++
		if (auth.hasSession && !auth.signedIn && !auth.busy) void auth.restore().catch(() => {})
		// 已配对时由 useSpaceSync 在取得游标后读取资料，避免错过初始化期间的更新。
		if (!store.scope && (space.pair !== undefined || space.failed)) void space.refresh()
	})
	const waiting = computed(() => store.recordsLoading || auth.busy ||
		(space.signedIn && space.pair === undefined && !space.failed))
	const recordsUnavailable = computed(() => space.failed || store.recordsFailed)
	function retryRecords() {
		if (space.failed) void space.refresh()
		if (store.scope && store.recordsFailed) void store.loadRecords(true)
	}
	const spaceLabel = computed(() => {
		if (space.failed) return '重新加载空间'
		if (space.signedIn && space.pair === undefined) return '正在加载空间'
		return space.pair ? '设置恋爱纪念日' : space.waiting ? '等待对方加入' : '邀请另一半'
	})
	const { themeId, theme } = useTheme()
	const background = computed(() => ['home', 'tools', 'timeline', 'mine'][store.tab])
	const ideas = useIdeas()
	watch([() => store.tab, shown], ([tab, active]) => {
		if (tab !== 0 || !active || refreshing.value) return
		feed.value?.syncOnShow()
	})
	const previous = ref<Story>()
	watch([() => store.scope, () => store.tab, shown], async ([scope, tab], old, cleanup) => {
		if (scope !== old[0]) previous.value = undefined
		if (!scope || tab !== 0) return
		let active = true
		cleanup(() => { active = false })
		try {
			const data = await archiveRecords(scope, 'memories', { date: beijingDate(Date.now()).slice(0,10), limit: 1 })
			if (active) previous.value = data.items[0]
		} catch {
			if (active) previous.value = undefined
		}
	})
	const past = computed(() => {
		if (space.demo) return { photo: artwork + 'life/lights.jpg', title: '第一次一起看灯会', year: Number(beijingDate(Date.now()).slice(0, 4)) - 1 }
		const story = previous.value
		if (store.tab === 0 && story) return { photo: story.photo, title: story.title, year: story.time.slice(0, 4) }
	})
	function openPast() {
		if (space.demo) preview(artwork + 'life/lights.jpg')
		else if (store.scope) kitchen('archive', 'tab=memories')
	}
	function samplePhoto(file: string, title: string, daysAgo: number, clock: string) {
		const day = new Date(Date.parse(store.today) - daysAgo * 86400000).toISOString().slice(0, 10)
		const label = daysAgo === 1 ? '昨天' : Number(day.slice(5, 7)) + '月' + Number(day.slice(8)) + '日'
		return { photo: artwork + 'life/' + file, title, time: label + ' ' + clock, day }
	}
	const records = computed<JournalItem[]>(() => !space.demo ? store.memories : [
		...store.memories,
		samplePhoto('dinner.jpg', '两个人的晚餐', 1, '19:20'),
		samplePhoto('sea.jpg', '一起去看海', 3, '17:36'),
		samplePhoto('flowers.jpg', '给你带了花', 9, '16:25'),
		samplePhoto('coffee.jpg', '第一次做拿铁', 11, '09:08')
	])
	const memories = computed(() => store.tab === 0 ? records.value.slice(0, 2) : records.value)
	function momentDate(time: string) {
		return time.replace(/^(\d{4})-0?(\d+)-0?(\d+)$/, '$1年$2月$3日')
	}
	const mine = computed(() => [
		[
			{ label: '我的收藏', icon: 'star', color: theme.value.accent, target: 'favorites' },
			{ label: '口味偏好', icon: 'menu', color: '#e84c69', target: 'taste' },
			{ label: '菜品管理', icon: 'pot', color: '#ec881c', target: 'manage' }
		],
		[
			{ label: '双人厨房', icon: 'pot', color: '#d27b32', target: 'choose' },
			{ label: '今晚菜单', icon: 'menu', color: theme.value.accent, target: 'menu' },
			{ label: '买菜清单', icon: 'cart', color: '#15855e', target: 'shopping' }
		],
		[
			{ label: '账号与安全', icon: 'shield', color: theme.value.accent, target: 'account' },
			{ label: '外观设置', icon: 'swatch', color: '#885ad4', target: 'appearance' },
			{ label: '帮助与反馈', icon: 'chat', color: '#15855e', target: 'help' }
		]
	] as const)
	function open({ target }: (typeof mine.value)[number][number]) {
		if (target === 'choose' || target === 'menu' || target === 'shopping') return kitchen(target)
		if (!space.signedIn && target === 'taste') return account('login')
		if (store.tab === 3 && !space.signedIn && !['appearance', 'help'].includes(target)) return account('login')
		if (target === 'manage') kitchen(target)
		else personal(target)
	}

	const gallery = ref(-1)
	const photos = computed(() => space.demo ? [...memories.value.map(item => item.photo), artwork + 'life/lights.jpg'] : [])
	const originals = new Map(['lights', 'flowers', 'coffee'].map(name => [
		artwork + 'life/' + name + '.jpg', artwork + 'life/full/' + name + '.webp'
	]))
	const fullPhotos = computed(() => photos.value.map(photo => originals.get(photo) || photo))
	watch(photos, list => {
		if (!list.length) gallery.value = -1
	})
	function startRecord() {
		if (!space.demo && !space.pair) return personal('space')
		kitchen('record')
	}
	function read(item: { id?: string; photo: string; title: string; photos?: string[] }) {
		if (space.demo) return preview(item.photo)
		if (item.id) kitchen('record', 'record=' + item.id)
	}
	function preview(photo: string) {
		gallery.value = photos.value.indexOf(photo)
	}

	const { refreshing, pull } = usePullRefresh(async () => {
		if (space.signedIn && !space.demo) await space.refresh()
		shown.value++
		if (albumOpen.value) return albumPane.value?.reload()
		await Promise.all([store.tab === 0 ? feed.value?.reload() : undefined,
			(store.tab === 0 || store.tab === 2) && store.scope ? store.loadRecords(true) : undefined])
	})
</script>

<style scoped>
	@import '@/styles/journal.css';
	.main {
		height: 100vh; position: relative; display: flex; flex-direction: column;
		background: var(--page-glow);
	}
	.main.themed-top:not(.home) {
		background: linear-gradient(180deg, var(--sky) 0%, var(--tint) 128px, var(--color-background) 340px);
	}
	.tab-backdrop {
		opacity: .58;
		-webkit-mask-image: linear-gradient(#000, transparent 380px);
		mask-image: linear-gradient(#000, transparent 380px);
	}
	.main.home, .main.timeline:not(.themed-top) { background: var(--color-background); }
	.morning { background: linear-gradient(var(--sky), var(--color-background)); transition: opacity 100ms linear; position: absolute; inset: 0 0 auto; height: clamp(218px, 62vw, 270px); overflow: hidden; pointer-events: none; }
	.morning .clouds {
		position: absolute;
		left: -6%;
		width: 112%;
		height: 100%;
		animation: drift 9s ease-in-out -4s infinite alternate;
	}
	.morning .themed-sky {
		left: 0;
		width: 100%;
		animation: none;
		background:
			radial-gradient(circle at 78% 18%, var(--sun) 0%, transparent 48%),
			radial-gradient(circle at 22% 14%, rgba(255, 255, 255, .45) 0%, transparent 44%),
			linear-gradient(180deg, var(--ridge) 0%, var(--sky) 54%, var(--tint) 88%, var(--color-background) 100%);
	}
	.morning::after {
		content: '';
		position: absolute;
		inset: 0;
		background: linear-gradient(#ffffff0f, #f0f5ff08 50%, var(--color-background) 100%);
	}
	@keyframes drift {
		from { transform: translateX(-4.5%); }
		to { transform: translateX(4.5%); }
	}
	.vapor {
		position: absolute; left: 0; top: 53%; width: 60%; height: 32%;
		animation: low-cloud 26s linear -4s infinite;
	}
	@keyframes low-cloud {
		0% { transform: translate(-100%,12%); }
		25%, 78% { opacity: .8; }
		50% { opacity: .12; }
		100% { transform: translate(170%,-18%); }
	}
	/* 四组流星错峰掠过。长轨迹的尾迹也移出左边缘后才重置。 */
	.meteor {
		position: absolute; height: 2px;
		background: linear-gradient(90deg,#fffde3,#ffffffdf 24%,#e8faff80 60%,transparent);
		border-radius: 50%;
		transform-origin: left center; opacity: 0;
		animation: shoot 8s linear infinite;
	}
	.meteor::before {
		content: ''; position: absolute; left: -2px; top: -1px;
		width: 5px; height: 5px; border-radius: 50%; background: #fffef3;
		box-shadow: 0 0 4px 2px #fff, 0 0 10px 3px #ffefa9, 0 0 18px 5px #ffffff91;
	}
	.meteor::after {
		content: ''; position: absolute; left: 0; top: -7px;
		width: 1px; height: 16px; transform: rotate(18deg);
		background: linear-gradient(transparent,white,transparent);
	}
	.star-1 { top: 13%; left: 72%; width: 20%; animation-delay: .15s; }
	.star-2 { top: 21%; left: 68%; width: 13%; animation-delay: .56s; }
	.star-3 { top: 15%; left: 57%; width: 15%; animation-delay: 1.98s; }
	.star-4 { top: 10%; left: 106%; width: 25%; animation-delay: 3.57s; }
	.star-5 { top: 12%; left: 62%; width: 11%; animation-delay: 4.2s; }
	.star-6 { top: 14%; left: 64%; width: 17%; animation-delay: 5.9s; }
	.star-7 { top: 24%; left: 74%; width: 12%; animation-delay: 6.55s; }
	.star-1, .star-4, .star-6 { animation-name: cross-sky; }
	.star-2, .star-5, .star-7 { height: 1px; }
	.star-2::before, .star-5::before, .star-7::before { transform: scale(.6); }
	.star-2::after, .star-5::after, .star-7::after { display: none; }
	@keyframes shoot {
		0% { transform: rotate(-18deg) translateX(0) scaleX(.2); opacity: 0; }
		4%, 13% { opacity: 1; }
		12% { transform: rotate(-18deg) translateX(-200%) scaleX(1); }
		21%, 100% { transform: rotate(-18deg) translateX(-342%) scaleX(.3); opacity: 0; }
	}
	@keyframes cross-sky {
		0% { transform: rotate(-14deg) translateX(0) scaleX(.3); opacity: 0; }
		3% { opacity: 1; }
		10% { transform: rotate(-14deg) translateX(-188%) scaleX(1); }
		28% { transform: rotate(-14deg) translateX(-540%) scaleX(.85); opacity: 1; }
		29%, 100% { transform: rotate(-14deg) translateX(-560%) scaleX(.85); opacity: 0; }
	}

	.main .sky { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
	.journal-bar { flex: none; position: relative; padding: 12px 12px 0; }
	.journal-deck { flex: 1; min-height: 0; position: relative; }
	.content { flex: 1; height: 0; min-height: 0; z-index: 1; }
	.journal-deck .content { height: 100%; }
	.album-pane { position: absolute; inset: 0; }
	.timeline .content, .album-pane { transition: opacity 160ms ease-out; }
	.journal-deck .pane-hidden { visibility: hidden; opacity: 0; pointer-events: none; }
	.home .journal {
		padding: 20px 12px 16px;
		background: linear-gradient(transparent, var(--color-background) 100px);
	}
	.journal { padding: 18px 16px calc(88px + var(--safe)); color: var(--ink); }
	.journal-title { min-height: 44px; margin-bottom: 8px; color: #18181b; }
	.journal-heading { gap: 4px; font-size: 20px; font-weight: 650; line-height: 26px; }
	.journal-title .publish { height: 32px; padding: 0 13px 0 10px; gap: 3px; font-size: 14px; }
	.journal-title .all { gap: 2px; font-size: 14px; color: #52525b; padding: 0 12px; }
	.journal-title button:active { opacity: .7; }
	.moments { display: flex; gap: 8px; }
	.main .moment { overflow: hidden; position: relative; box-shadow: 0 4px 12px #394e7d0d; }
	.home .moment {
		flex: 1; min-width: 0; height: clamp(138px, 39vw, 184px);
		border-radius: 18px; background: var(--tint); color: white;
		transition: transform 140ms ease;
	}
	.home .moment:active { transform: scale(.98); }
	.home .moment-image { height: 100%; }
	.media-count {
		position: absolute; top: 10px; right: 10px; gap: 3px;
		padding: 3px 7px; border-radius: 12px; background: #10172770; font-size: 12px;
	}
	.home .moment-copy {
		position: absolute; inset: auto 0 0; padding: 36px 12px 12px; pointer-events: none;
		background: linear-gradient(transparent, rgba(10,16,28,.56) 52%, rgba(10,16,28,.78));
	}
	.moment-title { font-weight: 500; line-height: 22px; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
	.moment-date { gap: 4px; margin-top: 3px; font-size: 12px; line-height: 17px; opacity: .92; }
	.home .moment:only-child .moment-copy { padding: 40px 16px 14px; font-size: 17px; }
	.home .note { background: linear-gradient(130deg, #fff 12%, var(--tint)); color: #18181b; }
	.home .words { position: absolute; top: 14px; left: 14px; }
	.home .note .moment-copy { background: none; }
	.home .note .moment-title {
		display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3;
		white-space: normal; overflow-wrap: anywhere;
	}
	.home .note .moment-date { color: var(--quiet); }
	.main .diary-empty, .main .diary-status {
		position: relative;
		padding: 22px 20px;
		border-radius: 23px;
		background: linear-gradient(108deg, #fff 9%, var(--tint) 100%);
		box-shadow: inset 0 0 0 1px #ffffffc9, 0 6px 18px rgba(24, 24, 27, .05);

	}
	.main .diary-status { min-height: 152px; gap: 10px; }
	.main .more-records { height: 48px; color: var(--accent); margin-top: 10px; }
	.diary-title { font-weight: 700; font-size: 19px; line-height: 28px; }
	.diary-hint { margin-top: 4px; color: #55647d; font-size: min(3.65vw,14px); line-height: 21px; }
	.diary-empty .diary-action { width: 130px; height: 44px; margin-top: 14px; font-size: 15px; }
	.diary-art {
		position: absolute;
		right: 5%;
		top: 0;
		width: min(36%,132px);
		height: 100%;

	}
	.timeline .diary-empty {
		background: transparent; box-shadow: none; text-align: center;
		padding: clamp(20px, 8vh, 84px) 0 24px;
	}
	.timeline .diary-art { position: static; width: 165px; height: 165px; margin: 0 auto 24px; }
	.timeline .diary-title { font-size: 22px; line-height: 34px; }
	.timeline .diary-hint { font-size: 15px; margin-top: 8px; }
	.timeline .diary-action { width: 168px; height: 48px; margin: 24px auto 0; font-size: 16px; }
	.main .past {
		margin-top: 10px; height: 92px; padding: 0 14px 0 18px; gap: 16px;
		border-radius: 18px; background: linear-gradient(110deg, #ffebd5, #fff7ed 48%, #fffbf5);
		box-shadow: inset 0 0 0 1px #ffffffb3, 0 4px 12px #70421b08;
		transition: transform 140ms ease;
	}
	.home .past { margin-top: 16px; }
	.main .past:active { transform: scale(.985); }
	.past-print, .past-art { flex: none; width: 80px; height: 64px; }
	.past-print {
		position: relative; box-sizing: border-box; padding: 4px 4px 9px;
		background: #fff; border-radius: 5px; transform: rotate(-6deg);
		box-shadow: 0 2px 4px #75421914, 0 4px 10px #7542191a;
	}
	.past-print::after {
		content: ''; position: absolute; top: -5px; left: 23px; width: 34px; height: 11px;
		background: #f7d293cc; transform: rotate(10deg); pointer-events: none;
	}
	.past-photo { height: 100%; border-radius: 3px; overflow: hidden; }
	.past-heading { gap: 10px; font-size: 17px; line-height: 24px; font-weight: 650; color: #30251f; }
	.past-year { border-left: 1px solid #e8d4bf; padding-left: 10px; font-size: 12px; line-height: 14px; font-weight: 400; color: #886246; }
	.past-title { margin-top: 5px; font-size: 14px; line-height: 20px; color: #68564a; }
	.timeline-title { z-index: 1; font-size: 21px; font-weight: 700; padding: 21px 18px 12px; }
	.timeline-title .pill { height: 40px; width: 104px; }
	.timeline .journal { padding: 0 12px calc(100px + var(--safe)); }
	.main .panel { padding: 2px 0; }
	.main .entry { height: 57px; box-sizing: border-box; }
	.profile { padding: 21px 16px calc(124px + var(--safe)); }
	.main .identity { font-size: 22px; font-weight: bold; height: 100px; padding-left: 7px; gap: 20px; }
	.guest, .invite-face { background: var(--tint); }
	.identity .avatar { width: 86px; height: 86px; }
	.identity .muted { margin-top: 8px; gap: 5px; }
	.main .house { height: 116px; margin-top: 24px; border-radius: 20px; overflow: hidden; position: relative; }
	.house-copy { position: relative; width: 65%; height: 100%; padding: 24px 17px; box-sizing: border-box; font-weight: 600; font-size: 19px; background: linear-gradient(90deg,#ffebdb 79%,transparent); }
	.house-copy .row { margin-top: 5px; gap: 6px; white-space: nowrap; font-size: 15px; font-weight: 500; }
	.house-copy text { color: #f47718; font-size: 25px; font-weight: 700; }
	.profile .panel { margin-top: 14px; }
	.profile .house + .panel { margin-top: 18px; }
	@media (max-height: 728px) {
		.main.home .diary-empty { padding-block: 15px; }
		.home .diary-art { max-width: 112px; }
		.timeline .diary-empty { padding-top: 20px; }
	}
	.profile .exit-demo { margin: 32px 0 8px; }
</style>
