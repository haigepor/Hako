<template>
	<view class="life main" :class="background" :style="{ '--accent': theme.accent }">
		<view v-if="store.tab === 0" class="morning" :style="{ opacity: skyOpacity }" aria-hidden="true">
			<image class="clouds" src="/static/life/home-sky.jpg" mode="scaleToFill" />
			<image class="vapor" src="/static/life/cloud.png" mode="scaleToFill" />
			<view v-for="n in 7" :key="n" class="meteor" :class="'star-' + n" />
		</view>
		<image v-else class="sky tab-backdrop" src="/static/life/morning.jpg" mode="scaleToFill" aria-hidden="true" />
		<hako-header :title="store.tab === 0 ? 'Hako' : store.tab === 2 ? '我们的日常' : tabs[store.tab].label" :brand="store.tab <= 1" :raised="scrolled" root />
		<view v-if="store.tab === 2 && space.demo && memories.length" class="between timeline-title">
			<text>我们的日常</text>
			<button class="pill soft" hover-class="none" @click="startRecord">
				<hako-icon name="add" :size="17" :color="theme.accent" />记录
			</button>
		</view>
		<scroll-view v-if="store.tab === 0 || store.tab === 2" :key="store.tab" scroll-y class="content" refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="pull"
			:show-scrollbar="false" :lower-threshold="280" @scroll="onScroll($event.detail.scrollTop)" @scrolltolower="feed?.more()">
			<home-head v-if="store.tab === 0" :shown="shown" />
			<view class="journal">
				<story-feed v-if="store.tab === 2 && !space.demo" :items="stories" :shown="shown" @create="startRecord" />
				<view v-if="store.tab === 0" class="row journal-title">
					<text class="fill">我们的日常</text>
					<button v-if="memories.length" class="center touch" aria-label="发布记录" hover-class="none" @click="startRecord">
						<view class="center publish"><hako-icon name="add" color="#fff" :size="20" /></view>
					</button>
					<button v-if="memories.length" class="row touch all" hover-class="none" @click="store.tab = 2">全部<hako-icon name="next" :size="15" color="#505970" /></button>
				</view>
				<view v-if="memories.length && (store.tab === 0 || space.demo)" class="moments">
					<button v-for="(item, i) in memories" :key="item.id || i" class="moment" hover-class="none" @click="read(item)">
						<view v-if="item.photo" class="moment-image"><hako-photo eager :src="item.photo" /></view>
						<view v-else class="center words"><hako-icon name="book" :color="theme.accent" :size="30" /></view>
						<view class="ellipsis">{{ item.title }}</view>
						<text>{{ item.time }}</text>
					</button>
				</view>
				<hako-skeleton v-else-if="waiting && !memories.length" layout="journal" label="正在加载日常" :rows="1" />
				<button v-else-if="!memories.length" class="diary-empty" hover-class="none" @click="recordsUnavailable ? retryRecords() : startRecord()">
					<image class="diary-art" src="/static/life/diary.png" mode="aspectFit" />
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
				<button v-if="past" class="past" hover-class="none" @click="openPast">
					<view v-if="past.photo" class="sky"><hako-photo :src="past.photo" /></view>
					<view class="scrim between">
						<view class="fill">
							<view class="row"><hako-icon name="history" color="white" :size="16" />往年今日</view>
							<view class="past-title ellipsis">{{ past.title }}</view>
						</view>
						<view class="center circle"><hako-icon name="next" :size="16" color="white" /></view>
					</view>
				</button>
				<idea-feed v-if="store.tab === 0" ref="feed" />
			</view>
		</scroll-view>
		<scroll-view v-else-if="store.tab === 1" class="content" scroll-y refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="pull" :show-scrollbar="false">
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
		<hako-gallery v-if="gallery >= 0" class="viewer" :photos="photos" :start="gallery" @close="gallery = -1" />
		<idea-filters v-if="store.tab === 0 && ideas.panel" />
		<view class="dock floating-nav">
			<button v-for="(tab, i) in tabs" :key="tab.label" class="tab center" :aria-selected="i === store.tab"
				:class="{ chosen: i === store.tab }" hover-class="none" @click="store.tab = i">
				<hako-icon :name="i === store.tab ? tab.active : tab.icon" :size="23" :color="i === store.tab ? theme.accent : '#384459'" />
				<text>{{ tab.label }}</text>
			</button>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { computed, ref, watch } from 'vue'
	import { onShow } from '@dcloudio/uni-app'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import StoryFeed from './story-feed.vue'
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
	useSpaceSync('records')
	const shown = ref(0)
	const scrolled = ref(false)
	const skyOpacity = ref(1)
	watch(() => store.tab, () => {
		scrolled.value = false
		skyOpacity.value = 1
	})
	function onScroll(top: number) {
		if (store.tab !== 0) {
			scrolled.value = top > 0
			return
		}
		// 头像区仍在时保留整幅天空；随工具区上移整体淡出，避免导航栏单独变白。
		const progress = Math.min(1, Math.max(0, (top - 64) / 160))
		skyOpacity.value = 1 - Math.round(progress * 32) / 32
	}
	onShow(() => {
		store.showToday()
		shown.value++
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
	const { theme } = useTheme()
	const tabs = [
		{ label: '首页', icon: 'home', active: 'homeOn' },
		{ label: '百宝箱', icon: 'tools', active: 'toolsOn' },
		{ label: '记录', icon: 'history', active: 'historyOn' },
		{ label: '我的', icon: 'user', active: 'userOn' }
	] as const
	const background = computed(() => ['home', 'tools', 'timeline', 'mine'][store.tab])
	const ideas = useIdeas()
	watch([() => store.tab, () => ideas.scope, shown], ([tab, , active]) => {
		if (tab === 0 && active && !refreshing.value) void ideas.refresh()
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
	const past = computed(() => space.demo ? { photo: artwork + 'life/lights.jpg', title: '第一次一起看灯会' }
		: store.tab === 0 ? previous.value : undefined)
	function openPast() {
		if (space.demo) preview(artwork + 'life/lights.jpg')
		else if (store.scope) kitchen('archive', 'tab=memories')
	}
	const records = computed<Array<{ id?: string; title: string; photo: string; time: string; photos?: string[] }>>(() => !space.demo ? store.memories : [
		...store.memories,
		{ photo: artwork + 'life/dinner.jpg', title: '两个人的晚餐', time: '昨天 19:20' },
		{ photo: artwork + 'life/sea.jpg', title: '一起去看海', time: '周日 17:36' },
		{ photo: artwork + 'life/flowers.jpg', title: '给你带了花', time: '12月12日 16:25' },
		{ photo: artwork + 'life/coffee.jpg', title: '第一次做拿铁', time: '12月10日 09:08' }
	])
	const memories = computed(() => store.tab === 0 ? records.value.slice(0, 2) : records.value)
	const stories = computed(() => store.memories.filter((item): item is Story => 'views' in item))
	const favorites = { label: '我的收藏', icon: 'star', color: '#006fee', target: 'favorites' } as const
	const taste = { label: '口味偏好', icon: 'menu', color: '#e84c69', target: 'taste' } as const
	const manage = { label: '菜品管理', icon: 'pot', color: '#ec881c', target: 'manage' } as const
	const mine = [
		[favorites, taste, manage],
		[
			{ label: '双人厨房', icon: 'pot', color: '#d27b32', target: 'choose' },
			{ label: '今晚菜单', icon: 'menu', color: '#006fee', target: 'menu' },
			{ label: '买菜清单', icon: 'cart', color: '#15855e', target: 'shopping' }
		],
		[
			{ label: '账号与安全', icon: 'shield', color: '#006fee', target: 'account' },
			{ label: '外观设置', icon: 'swatch', color: '#885ad4', target: 'appearance' },
			{ label: '帮助与反馈', icon: 'chat', color: '#15855e', target: 'help' }
		]
	] as const
	function open({ target }: (typeof mine)[number][number]) {
		if (target === 'choose' || target === 'menu' || target === 'shopping') return kitchen(target)
		if (!space.signedIn && target === 'taste') return account('login')
		if (store.tab === 3 && !space.signedIn && !['appearance', 'help'].includes(target)) return account('login')
		if (target === 'manage') kitchen(target)
		else personal(target)
	}

	const gallery = ref(-1)
	const photos = computed(() => space.demo ? [...memories.value.map(item => item.photo), artwork + 'life/lights.jpg'] : [])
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
		await Promise.all([store.tab === 0 ? feed.value?.reload() : undefined,
			(store.tab === 0 || store.tab === 2) && store.scope ? store.loadRecords(true) : undefined])
	})
</script>

<style scoped>
	.main {
		height: 100vh; position: relative; display: flex; flex-direction: column;
		background: linear-gradient(#cfe5ff, var(--color-background) 335px);
	}
	.tab-backdrop {
		opacity: .58;
		-webkit-mask-image: linear-gradient(#000, transparent 380px);
		mask-image: linear-gradient(#000, transparent 380px);
	}
	.main.home { background: var(--color-background); }
	.morning { transition: opacity 100ms linear; position: absolute; inset: 0 0 auto; height: clamp(218px, 62vw, 270px); overflow: hidden; pointer-events: none; }
	.morning .clouds {
		position: absolute;
		left: -6%;
		width: 112%;
		height: 100%;
		animation: drift 9s ease-in-out -4s infinite alternate;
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
	.content { flex: 1; height: 0; min-height: 0; z-index: 1; }
	.home .journal {
		padding: 14px 12px calc(80px + var(--safe));
		background: linear-gradient(transparent, var(--color-background) 100px);
	}
	.home .journal-title { margin-bottom: 10px; color: #18181b; }
	.journal { padding: 18px 16px calc(88px + var(--safe)); color: var(--ink); }
	.journal-title { height: 32px; margin-bottom: 14px; font-size: 20px; font-weight: 700; }
	.publish { background: var(--accent); border-radius: 50%; width: 28px; height: 28px; }
	.main .all { gap: 2px; font-size: 15px; color: #505970; font-weight: 500; padding-left: 12px; }
	.moments { display: flex; gap: 12px 10px; flex-wrap: wrap; }
	.main .moment { overflow: hidden; width: calc(50% - 5px); border-radius: 15px; background: rgba(255,255,255,.94); padding-bottom: 7px; box-shadow: 0 4px 12px #394e7d0d; }
	.main .diary-empty, .main .diary-status {
		position: relative;
		padding: 22px 20px;
		border-radius: 23px;
		background: linear-gradient(108deg,#fff 9%,#f4f9ff 56%,#dcecff);
		box-shadow: inset 0 0 0 1px #ffffffc9, 0 6px 18px #364e840a;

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
		padding: min(14vh,125px) 0 24px;
	}
	.timeline .diary-art { position: static; width: 165px; height: 165px; margin: 0 auto 24px; }
	.timeline .diary-title { font-size: 22px; line-height: 34px; }
	.timeline .diary-hint { font-size: 15px; margin-top: 8px; }
	.timeline .diary-action { width: 168px; height: 48px; margin: 24px auto 0; font-size: 16px; }
	.moment .words { background: #eaf3ff; }
	.moment .moment-image, .moment .words { margin: 0; overflow: hidden; border-radius: 15px 15px 0 0; width: 100%; height: min(40.26vw,193px); }
	.home .moment .moment-image, .home .moment .words { height: min(28vw,134px); }
	.moment > view { margin: 4px 10px 0; line-height: 22px; font-weight: 500; }
	.moment text { font-size: 12px; display: block; line-height: 20px; color: #707d99; margin-left: 10px; }
	.main .past { margin-top: 10px; border-radius: 14px; height: 82px; overflow: hidden; position: relative; color: white; font-size: 13px; background: #46678b; }
	.scrim { padding: 0 14px; height: 100%; position: relative; background: linear-gradient(90deg,#141a2b99,#141a2b14); gap: 12px; }
	.scrim .row { gap: 6px; }
	.past-title { margin-top: 4px; font-size: 16px; font-weight: 650; }
	.circle { width: 30px; height: 30px; background: #ffffff38; border-radius: 50%; }
	.timeline-title { z-index: 1; font-size: 21px; font-weight: 700; padding: 21px 18px 12px; }
	.timeline-title .pill { height: 40px; width: 104px; }
	.timeline .journal { padding: 6px 12px calc(100px + var(--safe)); }
	.main .panel { padding: 2px 0; }
	.main .entry { height: 57px; box-sizing: border-box; }
	.profile { padding: 21px 16px 118px; }
	.main .identity { font-size: 22px; font-weight: bold; height: 100px; padding-left: 7px; gap: 20px; }
	.guest, .invite-face { background: #eaf3ff; }
	.identity .avatar { width: 86px; height: 86px; }
	.identity .muted { margin-top: 8px; gap: 5px; }
	.main .house { height: 116px; margin-top: 24px; border-radius: 20px; overflow: hidden; position: relative; }
	.house-copy { position: relative; width: 65%; height: 100%; padding: 24px 17px; box-sizing: border-box; font-weight: 600; font-size: 19px; background: linear-gradient(90deg,#ffebdb 79%,transparent); }
	.house-copy .row { margin-top: 5px; gap: 6px; white-space: nowrap; font-size: 15px; font-weight: 500; }
	.house-copy text { color: #f47718; font-size: 25px; font-weight: 700; }
	.profile .panel { margin-top: 14px; }
	.profile .house + .panel { margin-top: 18px; }
	.dock { position: absolute; z-index: 4; }
	.home .dock { background: linear-gradient(115deg,#ffffffeb,#edf5ffdc); box-shadow: 0 6px 24px #385eb82b, inset 0 1px 3px #fff; }
	@media (max-height: 728px) {
		.main.home .diary-empty { padding-block: 15px; }
		.home .diary-art { max-width: 112px; }
		.timeline .diary-empty { padding-top: 7vh; }
	}
	.profile .exit-demo { margin: 32px 0 8px; }
</style>
