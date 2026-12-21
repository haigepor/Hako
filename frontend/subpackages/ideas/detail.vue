<template>
	<view class="life idea" :class="{ note, journal:item && !note }" :style="{ '--accent':theme.accent, '--tint':theme.tint }">
		<view class="topbar" :class="{ floating:immersive, overlay:item && !note }">
			<hako-header :title="immersive ? '' : note ? '灵感笔记' : item?.title || '一起做点什么'" :glass="immersive" :intercept="!!sheet" @back="close" />
		</view>
		<template v-if="item">
			<scroll-view refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="pull" scroll-y class="page" :show-scrollbar="false" @scroll="scrolled = $event.detail.scrollTop > 116">
				<note-gallery v-if="note" :photos="item.images" :index="slide" @slide="slide = $event" @expand="preview(slide)" />
				<view v-else class="album">
					<swiper class="gallery" :duration="220" @change="slide = $event.detail.current">
						<swiper-item v-for="(photo,i) in album" :key="photo.src">
							<button hover-class="none" class="frame" :aria-label="'查看第 ' + (i+1) + ' 张图'" @click="preview(photo.index)">
								<hako-photo v-if="Math.abs(i - slide) <= 1" eager :src="photo.src" mode="aspectFill" />
							</button>
						</swiper-item>
					</swiper>
					<view v-if="album.length > 1" class="center dots">
						<view v-for="(_,i) in album" :key="i" class="dot" :class="{ active:i === slide }" />
					</view>
				</view>
				<view class="paper">
					<template v-if="note">
						<view class="between">
							<text class="source">haok · 已收录笔记</text>
							<button hover-class="none" v-if="item.sourceUrl" class="row link" @click="copySource"><hako-icon name="copy" :color="theme.accent" :size="15" />复制原链接</button>
						</view>
						<note-text :title="item.title" :body="item.body" :tags="item.tags" />
					</template>
					<activity-guide v-else :item="item" :busy="blocked" @open="open" @preview="preview" @toggle="toggle" />

					<view class="experience">
						<button hover-class="none" v-if="item.plan" :disabled="blocked" class="between plan" @click="schedule">
							<view class="fill">
								<view class="row heading"><hako-icon name="calendar" :color="theme.accent" />{{ appointment }}</view>
								<view v-if="item.plan.place" class="plan-field">{{ item.plan.place }}</view>
								<view v-if="item.plan.note" class="muted plan-field">{{ item.plan.note }}</view>
							</view>
							<text class="accent">修改</text>
						</button>
						<view class="between tools">
							<button hover-class="none" v-if="!item.plan && !item.mine" class="row touch" :disabled="blocked" @click="schedule"><hako-icon name="calendar" :size="17" />{{ item.done ? '再来一次' : '安排一下' }}</button>
							<button hover-class="none" v-if="item.done" class="row touch" :disabled="blocked" @click="sheet = 'history'"><hako-icon name="history" :size="17" />完成 {{ item.done }} 次</button>
							<button hover-class="none" v-if="!item.plan" class="row touch" :disabled="blocked" @click="complete"><hako-icon name="checkCircle" :size="18" :color="theme.accent" />做过了</button>
							<button hover-class="none" v-if="item.plan && !item.mine" class="row touch" :disabled="blocked" @click="save({action:'want',value:true})"><hako-icon name="heart" :size="17" />{{ item.partner ? '我也想做' : '我想做' }}</button>
							<button hover-class="none" v-if="item.plan" class="row touch" @click="reminder"><hako-icon name="bell" :size="17" />去倒数日设提醒</button>
						</view>
					</view>

					<note-comments v-if="note" :key="commentsVersion" :id="item.id" :count="item.commentCount" :reported="item.reportedComments" />
					<view v-if="note && item.related.length" class="more">
						<view class="heading">相关灵感</view>
						<view class="grid">
							<button v-for="post in item.related" :key="post.id" class="related" hover-class="none" @click="open(post.id)">
								<view class="media thumbnail"><hako-photo :src="post.cover.src" /></view>
								<view class="ellipsis label">{{ displayText(post.title) }}</view>
								<view class="credit">{{ post.kind === 'note' ? 'haok · 原笔记' : 'Hako 原创' }}</view>
							</button>
						</view>
					</view>
				</view>
			</scroll-view>

			<view class="dock">
				<view v-if="item.mine || item.partner" class="row intent">
					<view class="row portraits" :class="{ mutual:both }">
						<image v-if="item.mine" class="avatar" :src="dinner.avatar" mode="aspectFill" />
						<image v-if="item.partner" class="avatar" :src="space.partnerAvatar" mode="aspectFill" />
						<view v-if="both" class="heart"><hako-icon name="heartOn" color="#fa6067" :size="18" /></view>
					</view>
					<view class="fill">
						<view v-if="both" class="heading mutual-title">你们都想做</view>
						<view v-else-if="item.partner" class="row wanted">
							<hako-icon name="heartOn" color="#fa6067" :size="17" />
							<text class="ellipsis">{{ dinner.partner }}</text><text class="wish-label">想和你一起{{ picnic ? '去' : '做' }}</text>
						</view>
						<view v-else>已告诉另一半你想做</view>
						<view v-if="item.plan || both" class="credit ellipsis">{{ appointment }}</view>
					</view>
					<button hover-class="none" v-if="item.mine" class="touch muted" :disabled="blocked" @click="save({action:'want',value:false})">撤回心愿</button>
				</view>
				<view class="row action-bar">
					<button hover-class="none" class="row touch utility" :aria-label="item.favorite ? '取消收藏' : '收藏'" :disabled="blocked" @click="toggleFavorite">
						<hako-icon :name="item.favorite ? 'bookmarkOn' : 'bookmark'" :color="item.favorite ? theme.accent : '#23242a'" />
						{{ item.favorite ? '已收藏' : '收藏' }}
					</button>
					<view class="divider" />
					<button hover-class="none" class="row touch utility" @click="sheet = 'share'"><hako-icon name="share" />分享</button>
					<button hover-class="none" v-if="item.plan" class="pill fill" :disabled="blocked" @click="complete"><hako-icon name="check" color="#fff" />做过了</button>
					<button hover-class="none" v-else-if="item.mine" class="pill fill" :disabled="blocked" @click="schedule"><hako-icon name="calendar" color="#fff" />安排一下</button>
					<button hover-class="none" v-else class="pill fill" :disabled="blocked" @click="save({action:'want',value:true})">
						<hako-icon name="heart" color="#fff" />{{ item.partner ? '我也想做' : '我想做' }}
					</button>
				</view>
			</view>

			<hako-sheet v-if="sheet === 'access' && space.failed && auth.signedIn" title="双人空间加载失败" @close="close">
				<button hover-class="none" class="pill" @click="retrySpace">重新加载</button>
			</hako-sheet>
			<hako-sheet v-else-if="sheet === 'access'" :title="!auth.signedIn ? '登录 Hako' : '开启双人空间'" @close="close">
				<view class="message">{{ !auth.signedIn ? '登录后可以收藏灵感，配对后还能一起安排。' : '邀请另一半，一起准备、安排和记录这次体验。' }}</view>
				<button hover-class="none" class="pill" @click="access">{{ !auth.signedIn ? '去登录' : '邀请另一半' }}</button>
			</hako-sheet>
			<hako-sheet v-if="sheet === 'share'" title="分享灵感" @close="close">
				<button hover-class="none" class="row option" :disabled="blocked || item.mine" @click="save({action:'want',value:true})">
					<hako-icon name="heart" :color="theme.accent" />
					<view class="fill">{{ item.mine ? '已在双人空间表达想做' : '告诉另一半我想做' }}<view class="muted">在双人空间展示你的心愿</view></view>
				</button>
				<button hover-class="none" v-if="note && item.sourceUrl" class="row option" @click="copySource"><hako-icon name="copy" />复制原文链接</button>
				<template v-else-if="!note">
					<!-- #ifdef MP-WEIXIN -->
					<button hover-class="none" class="row option" open-type="share" @click="close"><image class="wx-mark" src="/static/wechat.png" mode="aspectFit" aria-hidden="true" /><view class="fill">发给微信好友<view class="muted">仅分享灵感，不含两人安排和日常</view></view></button>
					<!-- #endif -->
					<!-- #ifdef H5 -->
					<button hover-class="none" class="row option" @click="copyTitle"><hako-icon name="copy" />复制活动介绍</button>
					<!-- #endif -->
				</template>
			</hako-sheet>
			<plan-sheet v-if="sheet === 'plan'" :plan="item.plan" :version="item.version" :busy="blocked" @close="close" @save="savePlan" />
			<hako-sheet v-if="sheet === 'complete'" title="一起做过了？" @close="close">
				<view class="message">完成后会收起这次的心愿、安排和准备清单。可以稍后再写日常。</view>
				<view class="decisions"><button hover-class="none" class="pill cancel" @click="close">还没</button><button hover-class="none" class="pill" :disabled="blocked" @click="save({action:'complete'})">确认完成</button></view>
			</hako-sheet>
			<hako-sheet v-if="sheet === 'history'" title="我们的体验" @close="close">
				<scroll-view scroll-y class="history">
					<view v-for="entry in item.history" :key="entry.id" class="moment">
						<view class="row heading"><hako-icon name="checkCircle" :color="theme.accent" />{{ beijingDate(entry.at) }}</view>
						<view v-if="entry.recordId" class="row links">
							<button hover-class="none" class="link" @click="read(entry.recordId)">查看日常</button>
							<button hover-class="none" class="muted touch" :disabled="blocked" @click="unlink(entry.id)">解除关联</button>
						</view>
						<view v-else class="row links">
							<button hover-class="none" class="link" :disabled="blocked" @click="create(entry.id)">写日常并关联</button>
							<button hover-class="none" class="link" :disabled="blocked" @click="choose(entry.id)">关联已有日常</button>
						</view>
					</view>
				</scroll-view>
				<button hover-class="none" class="pill" :disabled="blocked" @click="schedule">{{ item.plan ? '查看下次安排' : '再来一次' }}</button>
			</hako-sheet>
			<story-picker v-if="sheet === 'stories'" :space-id="spaceId" :busy="blocked" @close="sheet = 'history'" @select="link" @create="create(selected)" />
			<note-gallery v-if="previewIndex !== null" fullscreen :photos="item.images" :index="previewIndex"
				@slide="previewIndex = $event" @close="previewIndex = null" />
		</template>
		<hako-empty v-else-if="error" failed :title="error" :action="missing ? '返回' : '重新加载'" @action="missing ? goBack() : load()" />
		<hako-skeleton v-else layout="note" label="正在加载灵感" />
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { displayText } from '@/utils/xhs'
	import { computed, ref } from 'vue'
	import { useAuthStore } from '@/stores/auth'
	import { useSpace } from '@/stores/space'
	import { useDinner } from '@/stores/dinner'
	import { useTheme } from '@/composables/useTheme'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import { account, back as goBack, kitchen, personal } from '@/utils/navigation'
	import { beijingDate } from '@/api/records'
	import type { Plan } from '@/api/ideas'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import NoteComments from './note-comments.vue'
	import NoteText from './note-text.vue'
	import NoteGallery from './note-gallery.vue'
	import ActivityGuide from './activity-guide.vue'
	import PlanSheet from './plan-sheet.vue'
	import StoryPicker from './story-picker.vue'
	import { ideaPath, openIdeaPage } from '@/utils/xhs'
	import { useDetail, toast } from './use-detail'

	const { theme } = useTheme()
	const auth = useAuthStore()
	const space = useSpace()
	const dinner = useDinner()
	const { item, error, missing, busy, pending, spaceId, sheet, allow, load, save, toggleFavorite, markStale } = useDetail()
	useSpaceSync('space')
	const commentsVersion = ref(0)
	const slide = ref(0)
	const previewIndex = ref<number | null>(null)
	const scrolled = ref(false)
	const selected = ref('')
	const note = computed(() => item.value?.kind === 'note')
	const picnic = computed(() => item.value?.id === 'park-picnic')
	// 手记的第二张是步骤近照；有独立拍照示例时不在页首重复它。
	const album = computed(() => {
		const photos = (item.value?.images ?? []).map((photo,index) => ({ ...photo, index }))
		return note.value || photos.length < 3 ? photos : photos.filter((_,index) => index !== 1)
	})
	const immersive = computed(() => !!item.value && !note.value && !scrolled.value)
	const blocked = computed(() => busy.value || pending.value)
	const both = computed(() => item.value?.mine && item.value.partner)
	const appointment = computed(() => {
		const plan = item.value?.plan
		return [plan?.date,plan?.time].filter(Boolean).join(' ') || '还没定时间'
	})

	function open(id:string) {
		openIdeaPage(ideaPath(id))
	}
	function preview(index:number) {
		if (!item.value?.images.length) return
		previewIndex.value = Math.max(0, Math.min(index, item.value.images.length - 1))
	}
	function close() { sheet.value = '' }
	function retrySpace() {
		close()
		void space.refresh()
	}
	function access() {
		close()
		if (!auth.signedIn) return account('login')
		personal('space')
	}
	function copySource() {
		if (!item.value?.sourceUrl) return
		uni.setClipboardData({ data:item.value.sourceUrl, fail:() => toast('未能复制原链接') })
		close()
	}
	function copyTitle() {
		if (!item.value) return
		uni.setClipboardData({ data:item.value.title + '\n' + item.value.summary, fail:() => toast('未能复制介绍') })
		close()
	}
	function toggle(index:number,value:boolean) {
		void save({ action:'check', index, value })
	}
	function schedule() {
		if (allow()) sheet.value = 'plan'
	}
	function savePlan(plan:Plan|null) {
		void save({ action:'plan', plan })
	}
	function reminder() {
		uni.showModal({
			title:'去纪念日设置提醒', content:'在纪念日里添加倒数日并单独订阅提醒。之后修改这次安排，不会改动倒数日。',
			confirmText:'去设置', success(result) {
				if (result.confirm) uni.navigateTo({ url:'/subpackages/dates/index' })
			}
		})
	}
	function complete() {
		if (allow()) sheet.value = 'complete'
	}
	function read(id:string) {
		close()
		markStale()
		kitchen('record','record=' + encodeURIComponent(id))
	}
	function create(completionId:string) {
		const idea = item.value
		const entry = idea?.history.find(h => h.id === completionId)
		if (!idea || !entry || !spaceId.value) return
		const query = {
			day:beijingDate(entry.at).slice(0,10), ideaId:idea.id, completionId,
			ideaVersion:idea.version, ideaSpace:spaceId.value
		}
		close()
		markStale()
		kitchen('record',Object.entries(query).map(([k,v]) => k + '=' + encodeURIComponent(v)).join('&'))
	}
	function choose(id:string) {
		selected.value = id
		sheet.value = 'stories'
	}
	function link(recordId:string) {
		void save({ action:'link', completionId:selected.value, recordId })
	}
	function unlink(completionId:string) {
		uni.showModal({
			title:'解除关联？', content:'这篇日常和完成记录都会保留。', confirmText:'解除关联',
			success(result) {
				if (result.confirm) void save({ action:'link', completionId, recordId:null })
			}
		})
	}

	const { refreshing, pull } = usePullRefresh(async () => {
		if (!busy.value && !pending.value) {
			await load()
			if (!error.value) commentsVersion.value++
		}
	})
</script>

<style scoped>
	.idea { --ink: #202125; --quiet: #71717a; height: 100vh; position: relative; display: flex; flex-direction: column; overflow: hidden; }
	.topbar { flex: none; z-index: 4; background: #fffffff7; border-bottom: 1px solid #0001; transition: background-color 180ms ease, border-color 180ms ease; }
	.overlay { position: absolute; top: 0; left: 0; right: 0; }
	.floating { background: transparent; border: none; }
	.page { height: 0; flex: 1; min-height: 0; }
	.album { position: relative; }
	.gallery { height: min(52vw,250px); background: #f4efe7; }
	.gallery .frame { height: 100%; width: 100%; }
	.dots { position: absolute; bottom: 32px; width: 100%; gap: 6px; pointer-events: none; }
	.dot { width: 6px; height: 6px; border-radius: 50%; background: #fffa; box-shadow: 0 0 4px #0003; transition: transform 180ms ease, background-color 180ms ease; }
	.active { background: white; transform: scale(1.15); }
	.paper { position: relative; background: white; padding: 17px 20px 26px; margin-top: -23px; border-radius: 27px 27px 0 0; }
	.journal .paper { background: linear-gradient(112deg,#fffefb,#fff 48%,#fffdf8); }
	.journal .experience { border: none; margin: 0; }
	.note { background: white; }
	.note .paper { margin: 0; border-radius: 0; padding-top: 4px; }
	.source { font-size: 14px; color: #686979; }
	.paper .link { gap: 4px; font-size: 13px; }
	.experience { margin: 10px 0 16px; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
	.note .experience { margin-top: 22px; }
	.experience .plan { margin: 14px 0 5px; gap: 16px; padding: 14px; width: 100%; background: var(--tint); border-radius: 15px; }
	.plan-field { overflow-wrap: anywhere; white-space: pre-wrap; margin-top: 6px; }
	.tools { gap: 6px; flex-wrap: wrap; }
	.tools .touch { font-size: 14px; gap: 5px; min-height: 48px; }
	.more .heading { margin: 22px 0 12px; font-size: 18px; }
	.grid { display: flex; flex-wrap: wrap; gap: 14px 10px; margin: 0 -3px; }
	.grid .related { width: calc(50% - 5px); }
	.thumbnail { height: min(54vw,270px); border-radius: 16px; }
	.label { font-size: 15px; font-weight: 500; margin: 6px 2px 2px; }
	.credit { color: #71717a; font-size: 13px; margin: 1px 2px 0; }
	.dock { padding: 0 18px var(--safe); flex: none; box-shadow: 0 -1px 0 #2221; background: white; z-index: 3; }
	.intent { min-height: 60px; padding: 3px 0; gap: 12px; border-bottom: 1px solid #e9e6e0; }
	.portraits { position: relative; }
	.portraits .avatar { width: 49px; height: 49px; }
	.portraits .avatar + .avatar { margin-left: -8px; }
	.portraits .heart { position: absolute; left: calc(50% - 9px); top: 15px; }
	.mutual { margin-left: 10px; }
	.mutual::before,.mutual::after { position: absolute; content: '✧'; color: #f6b502; font-size: 17px; }
	.mutual::before { left: -12px; top: 8px; }
	.mutual::after { right: -8px; top: -4px; }
	.intent .mutual-title { position: relative; display: inline-block; font-size: 18px; font-weight: 800; line-height: 1.5; }
	.mutual-title::after { content: ''; position: absolute; width: 53%; height: 7px; bottom: 0; right: -5px; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 108 10' preserveAspectRatio='none'%3E%3Cpath d='M1 7 Q23 1 27 3 C32 5 19 10 37 7 S64 1 60 5 S57 9 73 6 Q94 2 107 3' stroke='%23ffbf00' fill='none' stroke-linecap='round' stroke-width='1.6'/%3E%3C/svg%3E") center/100% 100% no-repeat; }
	.wanted { gap: 4px; min-width: 0; }
	.wanted .ellipsis { min-width: 0; }
	.wanted .wish-label { flex-shrink: 0; }
	.action-bar { font-size: 15px; gap: 14px; padding-top: 7px; }
	.action-bar .utility,.heading,.links { gap: 6px; }
	.divider { width: 1px; height: 15px; background: #ddd; }
	.action-bar .pill { height: 44px; margin-left: 5px; }
	.idea .option { min-height: 62px; gap: 13px; width: 100%; }
	.option .muted { margin-top: 4px; font-size: 13px; }
	.option + .option { border-top: 1px solid var(--line); }
	.history { max-height: 55vh; margin-bottom: 10px; }
	.moment { padding-top: 14px; }
	.moment + .moment { border-top: 1px solid var(--line); }
	.moment .links { gap: 24px; margin-left: 26px; }
	@media (max-width: 365px) {
		.paper { padding-left: 16px; padding-right: 16px; }
		.dock { padding-left: 12px; padding-right: 12px; }
		.action-bar { gap: 10px; } .portraits .avatar { width: 41px; height: 41px; } .portraits .heart { top: 11px; }
		.tools .touch { gap: 4px; font-size: 13px; }
		.action-bar .pill { font-size: 15px; }
	}
</style>
