<template>
	<view class="life travel reading" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view class="travel-header">
			<hako-header :title="item ? '' : '旅行笔记'" glass />
			<view v-if="item" class="row author" :style="{ right: authorRight + 'px' }">
				<image v-if="item.author.avatar && !failedFaces[item.author.avatar]" :src="item.author.avatar" class="face" mode="aspectFill" @error="failedFaces[item.author.avatar] = true" />
				<view v-else class="face center"><hako-icon name="user" color="#71717a" :size="17" /></view>
				<view class="grow">
					<view class="strong ellipsis">{{ item.author.name }}</view>
					<view class="hint ellipsis">{{ item.city }}{{ item.category ? ' · ' + item.category : '' }}</view>
				</view>
			</view>
		</view>
		<template v-if="item">
			<view v-if="item.images.length" class="gallery">
				<swiper class="slides" :current="slide" :duration="180" :style="{ height: slideHeight }" @change="slide = $event.detail.current">
					<swiper-item v-for="(src,i) in item.images" :key="i">
						<button hover-class="none" v-if="broken[i]" class="center retry" @click="broken[i] = false">图片加载失败，点击重试</button>
						<image v-else-if="Math.abs(i - slide) <= 1" class="frame" :src="src" mode="aspectFill" @load="measureImage(i,$event)" @click="preview(src)" @error="broken[i] = true" />
					</swiper-item>
				</swiper>
				<text v-if="item.images.length > 1" class="position">{{ slide + 1 }} / {{ item.images.length }}</text>
			</view>
			<view class="copy">
				<view class="headline">{{ item.title }}</view>
				<text v-if="body" selectable class="prose">{{ body }}</text>
				<button hover-class="none" class="row map-link" :disabled="opening" @click="showMap">
					<image :src="!thumbFailed && item.cover || fallbackCover" @error="thumbFailed = true" class="thumb" mode="aspectFill" />
					<view class="grow">
						<view class="strong ellipsis">{{ item.location || item.city }}</view>
						<view class="hint">{{ opening ? '正在打开地图…' : '在' + item.city + '地图里选点排行程' }}</view>
					</view>
					<hako-icon name="next" :color="theme.accent" :size="17" />
				</button>
				<view class="section">公开评论{{ total ? ' · ' + total : '' }}</view>
				<view v-for="c in replies" :key="c.id" class="row response">
					<image v-if="c.author.avatar && !failedFaces[c.author.avatar]" class="face" :src="c.author.avatar" lazy-load mode="aspectFill" @error="failedFaces[c.author.avatar] = true" />
					<view v-else class="face center"><hako-icon name="user" color="#71717a" :size="17" /></view>
					<view class="grow">
						<view class="between hint"><text>{{ c.author.name }}{{ c.replyTo ? ' 回复 ' + c.replyTo : '' }}</text><text v-if="c.likes">{{ c.likes }} 赞</text></view>
						<hako-comment-text class="reply-text" :text="c.content" />
					</view>
				</view>
				<hako-skeleton v-if="loading && !replies.length" layout="comment" label="正在加载评论" />
				<hako-comments-loading v-else-if="loading" />
				<button hover-class="none" v-else-if="failed" class="hint touch" @click="loadComments">评论加载失败，点击重试</button>
				<button hover-class="none" v-else-if="!replies.length" class="hint touch" @click="compose">还没有评论，分享你的旅行经验</button>
				<button hover-class="none" v-else-if="hasMore" class="accent touch small" @click="loadComments">查看更多评论</button>
			</view>
			<view v-if="others.length" class="recommend">
				<view class="section">相关笔记</view>
				<note-grid :items="others" />
			</view>
			<view class="row footer">
				<button hover-class="none" class="compose row grow" @click="compose"><hako-icon name="edit" :size="16" color="#71717a" />写一条公开评论…</button>
				<button hover-class="none" class="row touch" :disabled="actions.pending[id]" :aria-label="state?.liked ? '取消点赞' : '点赞'" @click="actions.update(id,'like')">
					<hako-icon :name="state?.liked ? 'heartOn' : 'heart'" :color="state?.liked ? theme.accent : '#334155'" />{{ state?.likes ?? item.likes }}
				</button>
				<button hover-class="none" class="row touch" :disabled="actions.pending[id]" :aria-label="state?.collected ? '取消收藏' : '收藏笔记'" @click="actions.update(id,'collect')">
					<hako-icon :name="state?.collected ? 'bookmarkOn' : 'bookmark'" :color="state?.collected ? theme.accent : '#334155'" />{{ state?.collects ?? item.collects }}
				</button>
			</view>
		</template>
		<view v-else class="status center">
			<travel-prompt v-if="unavailable" image="folded-map" title="暂时无法打开这篇笔记" action="重新加载" @press="load" />
			<hako-skeleton v-else layout="note" label="正在加载笔记" />
		</view>
		<hako-sheet travel v-if="writing" title="发布公开评论" @close="writing = false">
			<view class="row hint"><hako-icon name="globe" :size="16" color="#71717a" />所有读者都能看到你的昵称和评论。</view>
			<view class="comment-field">
				<textarea v-model="draft" focus maxlength="300" placeholder="有什么旅行经验想分享？" />
				<view class="hint">{{ draft.length }}/300</view>
			</view>
			<button hover-class="none" class="pill" :disabled="sending || !draft.trim()" @click="send">{{ sending ? '发布中…' : '公开发布' }}</button>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import HakoCommentText from '@/components/hako-comment-text/hako-comment-text.vue'
	import HakoCommentsLoading from '@/components/hako-comments-loading/hako-comments-loading.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { computed, ref, watch } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useAuthStore } from '@/stores/auth'
	import { account } from '@/utils/navigation'
	import { comments, getNote, publish, related, type Comment, type Note, type NoteDetail } from './discover'
	import { findMap, getCatalog } from './atlas'
	import { failure, toast } from './actions'
	import { fallbackCover } from './breeze'
	import { openAtlas } from './map-directory'
	import { useNoteActions } from './note-actions'
	import { travelNoticeAccepted } from './notice'
	import NoteGrid from './note-grid.vue'
	import TravelPrompt from './travel-prompt.vue'

	const { theme } = useTheme()
	let authorRight = 104
	// #ifdef MP-WEIXIN
	const capsule = uni.getMenuButtonBoundingClientRect()
	const { windowWidth } = uni.getWindowInfo()
	const pageRight = (windowWidth + Math.min(windowWidth, 480)) / 2
	authorRight = Math.max(96, Math.ceil(pageRight - capsule.left + 10))
	// #endif
	const failedFaces = ref<Record<string,boolean>>({})
	const auth = useAuthStore()
	const actions = useNoteActions()
	const id = ref('')
	const item = ref<NoteDetail>()
	const body = computed(() => {
		const note = item.value
		if (!note || note.content === note.title) return ''
		return note.content.startsWith(note.title + '\n') ? note.content.slice(note.title.length).trim() : note.content
	})
	const state = computed(() => actions.states[id.value])
	const slide = ref(0)
	const thumbFailed = ref(false)
	const ratios = ref<Record<number,number>>({})
	const slideHeight = computed(() => {
		const ratio = ratios.value[slide.value] || ratios.value[0] || 1.12
		return 'min(' + Math.min(78, Math.max(50,ratio*100)) + 'vw,42vh,460px)'
	})
	function measureImage(index:number, event: Event) {
		const size = (event as CustomEvent<{ width:number; height:number }>).detail
		if (size?.width && size.height) ratios.value[index] = size.height / size.width
	}
	const broken = ref<Record<number, boolean>>({})
	const unavailable = ref(false)
	const others = ref<Note[]>([])
	const opening = ref(false)
	const replies = ref<Comment[]>([])
	const total = ref(0)
	const loading = ref(false)
	const failed = ref(false)
	const hasMore = ref(false)
	const writing = ref(false)
	const draft = ref('')
	const sending = ref(false)
	let page = 1
	let commentVersion = 0
	let collected = false

	onLoad(q => {
		if (!travelNoticeAccepted.value || !q?.id) {
			uni.redirectTo({ url: '/subpackages/travel/index' })
			return
		}
		collected = q.collection === '1'
		id.value = q.id
		void load()
	})
	watch(() => auth.user?.userId, () => {
		if (collected && item.value) {
			item.value = undefined
			unavailable.value = true
		}
		draft.value = ''
		writing.value = false
		if (item.value) void actions.update(id.value)
	})
	async function load() {
		unavailable.value = false
		try {
			const owner = auth.user?.userId
			const detail = await getNote(id.value, collected)
			if (collected && owner !== auth.user?.userId) {
				unavailable.value = true
				return
			}
			slide.value = 0
			ratios.value = {}
			broken.value = {}
			thumbFailed.value = false
			item.value = detail
		} catch {
			unavailable.value = true
			return
		}
		void actions.update(id.value)
		commentVersion++
		loading.value = false
		total.value = 0
		page = 1
		replies.value = []
		void loadComments()
		try {
			const data = await related(id.value)
			others.value = data.filter(n => n.id !== id.value).slice(0,6)
		} catch {
			others.value = []
		}
	}
	function preview(src: string) {
		if (item.value) uni.previewImage({ urls: item.value.images, current: src })
	}
	async function showMap() {
		const note = item.value
		if (!note || opening.value) return
		opening.value = true
		try {
			const linked = note.linkedMapId ? await findMap(note.cityId, note.linkedMapId).catch(() => undefined) : undefined
			const map = linked || (await getCatalog(note.cityId)).items[0]
			if (map) openAtlas(map)
			else toast('这个目的地暂时没有可用地图')
		} catch (error) {
			failure(error)
		} finally {
			opening.value = false
		}
	}
	async function loadComments() {
		if (loading.value) return
		const version = commentVersion
		loading.value = true
		failed.value = false
		try {
			const data = await comments(id.value, page)
			if (version !== commentVersion) return
			total.value = data.total
			const before = replies.value.length
			const seen = new Set(replies.value.map(c => c.id))
			for (const comment of data.items) {
				if (seen.has(comment.id)) continue
				seen.add(comment.id)
				replies.value.push(comment)
			}
			hasMore.value = replies.value.length > before && replies.value.length < total.value
			page++
		} catch {
			if (version === commentVersion) failed.value = true
		} finally {
			if (version === commentVersion) loading.value = false
		}
	}
	function compose() {
		if (!auth.signedIn) return account('login')
		writing.value = true
	}
	async function send() {
		const text = draft.value.trim().replace(/[\r\n\t]+/g,' ')
		if (!text || sending.value) return
		sending.value = true
		try {
			const result = await publish(id.value, text)
			replies.value.unshift(result)
			total.value++
			draft.value = ''
			writing.value = false
			toast('已发布评论')
		} catch (error) {
			failure(error)
		} finally {
			sending.value = false
		}
	}

	usePullRefresh(async () => {
		if (!writing.value) await load()
	})
</script>

<style scoped>
	@import './travel.css';
	.life.reading { color:#18181b; background:white; padding-bottom: calc(120px + env(safe-area-inset-bottom)); }
	.reading .travel-header { background: #fff; border-bottom: 1px solid #0000000a; }
	.author { position: absolute; z-index: 3; left: 55px; right: 104px; bottom: 0; height: 44px; gap: 8px; }
	.author .strong { font-size:15px; font-weight:650; line-height:1.3; }
	.author .face { width:36px; height:36px; }
	.author .hint { color:#71717a; font-size:12px; line-height:1.35; }
	.ellipsis { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
	.copy { background: white; }
	.face { width: 30px; height: 30px; flex: none; border-radius: 50%; background: #edf1f5; }
	.gallery { position:relative; background:white; }
	.slides { transition:height 180ms ease-out; }
	.comment-field { padding: 14px; background: #f4f4f5; border-radius: 18px; margin: 16px 0 20px; }
	.comment-field textarea { width: 100%; height: min(16vh, 128px); line-height: 1.65; color: #18181b; }
	.comment-field .hint { text-align: right; font-variant-numeric: tabular-nums; }
	.frame,.gallery .retry { width: 100%; height: 100%; }
	.position { position: absolute; bottom: 14px; right: 14px; pointer-events: none; font-size: 12px; color: white; padding: 4px 10px; border-radius: 999px; background: rgba(24, 24, 27, 0.58); backdrop-filter: blur(8px); }
	.copy { padding: 20px; }
	.headline { font-size: 20px; font-weight: 700; line-height: 1.44; color: #18181b; letter-spacing: -.015em; }
	.prose,.reply-text { white-space: pre-wrap; display: block; margin-top: 12px; font-size: 15px; line-height: 1.8; color: #3f3f46; }
	.reading .map-link { background: #f4f4f5; width: 100%; margin: 16px 0 4px; padding: 12px 14px; border-radius: 18px; gap: 12px; }
	.section { font-weight: 700; font-size: 16px; color: #18181b; padding: 12px 0; }
	.copy .section { border-top: 1px solid #f4f4f5; margin-top: 20px; padding-top: 18px; }
	.recommend { background: #f5f5f5; }
	.recommend .section { padding: 6px 6px 12px; }
	.copy .response { margin-bottom: 14px; gap: 10px; align-items: flex-start; }
	.reply-text { margin-top: 3px; font-size: 15px; line-height: 1.6; }
	.recommend,.status { padding: 14px; }
	.status { min-height: 45vh; }
	.reading .footer { gap: 12px; font-size: 14px; padding: 10px 16px max(20px, env(safe-area-inset-bottom)); background: white; }
	.footer .touch { gap: 4px; color: #3f3f46; }
	.footer .compose { padding: 0 14px; border-radius: 999px; height: 44px; color: #71717a; background: #f4f4f5; }
</style>
