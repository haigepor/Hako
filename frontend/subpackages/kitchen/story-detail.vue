<template>
	<view class="detail">
		<view v-for="(part,i) in story.views" :id="'view-'+i" :key="part.author.id" class="panel view">
			<view class="row by">
				<image class="face" :src="part.author.avatar || (part.mine ? store.avatar : pair.partnerAvatar)" mode="aspectFill" />
				<view class="fill">
					<view class="row identity"><text class="ellipsis name">{{ part.author.name }}</text><text v-if="i" class="badge">{{ part.mine ? '我的视角' : '另一半的视角' }}</text></view>
					<text class="sub">{{ beijingDate(i ? part.createdAt : story.occurredAt) }}</text>
				</view>
				<button v-if="part.mine" class="center touch" hover-class="none" :aria-label="i ? '管理我的视角' : '管理记录'" @click="managing=true"><hako-icon name="more" /></button>
			</view>
			<view v-if="part.body" class="copy">{{ part.body }}</view>
			<view v-if="part.photos.length" class="gallery" :class="{ single:part.photos.length===1, two:part.photos.length===2 || part.photos.length===4 }">
				<button hover-class="none" v-for="(item,n) in part.photos" :key="item.id" class="tile" :aria-label="'查看第 ' + (n+1) + (item.kind==='video' ? ' 段视频' : ' 张照片')" @click="preview=(i?story.views[0].photos.length:0)+n">
					<hako-photo :src="part.photos.length===1 && item.kind==='image' ? item.src : item.thumb" />
					<view v-if="item.kind==='video'" class="clip row"><hako-icon name="play" :size="14" color="#fff"/>{{ Math.ceil(item.durationMs/1000) }}秒</view>
				</button>
			</view>
			<template v-if="!i">
				<button v-if="story.order" class="order row" hover-class="none" :aria-expanded="expanded" @click="expanded = !expanded">
					<view class="order-art"><hako-photo v-if="cover" :src="cover" /><image v-else :src="artwork + 'kitchen/dine.png'" mode="aspectFit" /></view>
					<view class="fill">
						<view class="name">{{ story.order.mealDate }} · {{ meal }}菜单</view>
						<view class="sub ellipsis">{{ expanded ? '记录时的菜品和份量' : dishes }}</view>
					</view>
					<hako-icon :name="expanded ? 'down' : 'next'" :size="16" />
				</button>
				<view v-if="story.order && expanded" class="snapshot">
					<view v-for="dish in story.order.dishes" :key="dish.dishId" class="row">
						<view v-if="dish.thumbnailUrl" class="media"><hako-photo :src="dish.thumbnailUrl" /></view>
						<text class="fill">{{ dish.name }}</text><text class="muted">{{ dish.portions }} 份</text>
					</view>
					<button class="link row" hover-class="none" @click="kitchen('menu','mealId='+story.order.id)">查看这天的菜单<hako-icon name="next" :size="14" :color="theme.accent" /></button>
				</view>
				<view v-if="story.tags.length" class="labels row">
					<text v-for="tag in story.tags" :key="tag" class="accent">#{{ tag }}</text>
				</view>
				<view v-if="story.location" class="row place">
					<hako-icon name="pin" color="#71717a" :size="16" />
					<text class="fill ellipsis">{{ story.location }}</text>
				</view>
				<view class="row stats">
					<button class="center touch" :disabled="busy" hover-class="none" :aria-label="story.liked?'取消喜欢':'喜欢'" @click="toggle('liked')">
						<hako-icon :name="story.liked?'heartOn':'heart'" :color="story.liked?'#f15068':'#52525b'"/>{{ story.likeCount || '喜欢' }}
					</button>
					<button class="center touch" :disabled="busy" hover-class="none" :aria-label="story.favorite?'取消收藏':'收藏'" @click="toggle('favorite')">
						<hako-icon :name="story.favorite?'bookmarkOn':'bookmark'" :color="story.favorite?theme.accent:'#52525b'"/>{{ story.favorite ? '已收藏' : '收藏' }}
					</button>
					<button class="center touch" aria-label="写回应" hover-class="none" @click="focusReply"><hako-icon name="chat" color="#52525b"/>{{ story.replyCount || '回应' }}</button>
				</view>
			</template>
		</view>
		<button hover-class="none" v-if="!mine" class="pill soft add-view" @click="emit('edit')"><hako-icon name="camera" :color="theme.accent"/>补上我的视角</button>
		<view v-if="story.replyCount" class="panel discussion">
			<view class="heading">回应 · {{ story.replyCount }}</view>
			<view v-for="r in thread" :key="r.id" class="row comment">
				<image lazy-load class="face" :src="r.author.avatar || (r.author.id===myId ? store.avatar : pair.partnerAvatar)" mode="aspectFill"/>
				<view class="fill"><view class="between identity"><text class="name ellipsis">{{ r.author.name }}</text><text class="sub">{{ beijingDate(r.createdAt).slice(5) }}</text></view><view class="copy">{{ r.body }}</view></view>
			</view>
			<button hover-class="none" v-if="thread.length<story.replyCount" :disabled="paging" class="center touch accent" @click="loadNext">{{ paging ? '正在读取…' : pageFailed ? '读取失败，重试' : '查看更多回应' }}</button>
		</view>
		<view class="footer row respond">
			<input v-model="reply" class="fill" maxlength="500" placeholder="写下回应…" :focus="focused" confirm-type="send" @confirm="send" @blur="focused=false" />
			<button class="center touch send" :class="{ ready: reply.trim() && !busy }" :aria-label="retry ? '重发回应' : '发送回应'" :disabled="!reply.trim() || busy" hover-class="none" @click="send">
				<text v-if="retry">重发</text>
				<hako-icon v-else name="plane" :color="reply.trim() && !busy ? '#fff' : '#71717a'" />
			</button>
		</view>
		<hako-sheet v-if="managing" title="管理记录" @close="managing=false">
			<button hover-class="none" v-if="mine" class="action row" @click="emit('edit')"><hako-icon name="edit" />{{ story.mine?'编辑记录':'编辑我的视角' }}</button>
			<button hover-class="none" v-else class="action row" @click="emit('edit')"><hako-icon name="camera" />补上我的视角</button>
			<button hover-class="none" class="action row" @click="toggle('favorite')"><hako-icon name="bookmark" />{{ story.favorite?'取消收藏':'收藏记录' }}</button>
			<button hover-class="none" v-if="mine" class="action row red" @click="remove"><hako-icon name="trash" color="#ef444e"/>{{ story.mine?'删除记录':'移除我的视角' }}</button>
		</hako-sheet>
		<story-media v-if="preview>=0" :items="media" :start="preview" :story="story" in-detail @close="preview=-1" @favorite="emit('refresh')" />
	</view>
</template>
<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { type PropType, computed, nextTick, onMounted, ref, watch } from 'vue'
	import { beijingDate, markStory, removeStory, respond, responses, submissionId, type Story } from '@/api/records'
	import { ApiError } from '@/api/request'
	import { showError } from '@/api/validation'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner } from '@/stores/dinner'
	import { useAuthStore } from '@/stores/auth'
	import { useSpace } from '@/stores/space'
	import { kitchen } from '@/utils/navigation'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import StoryMedia from '@/components/hako-story-media/hako-story-media.vue'
	const props = defineProps({
		story: { type:Object as PropType<Story>,required:true },
		space: { type:String,required:true },
		focus: { type:String,default:'' }
	})
	const emit = defineEmits<{ edit:[]; deleted:[]; refresh:[] }>()
	const store = useDinner()
	const pair = useSpace()
	const { theme } = useTheme()
	const mine = computed(() => props.story.views.find(v => v.mine))
	const auth = useAuthStore()
	const myId = computed(() => auth.user?.userId)
	const slots: Record<string,string> = { breakfast:'早餐', lunch:'午餐', dinner:'晚餐', supper:'夜宵' }
	const meal = computed(() => slots[props.story.order?.slot ?? ''] || '')
	const cover = computed(() => props.story.order?.dishes.find(d => d.thumbnailUrl)?.thumbnailUrl)
	const dishes = computed(() => props.story.order?.dishes.map(d => d.name+' × '+d.portions).join('、'))
	const media = computed(() => props.story.views.flatMap(p => p.photos))
	const preview = ref(-1)
	const managing = ref(false)
	const expanded = ref(false)
	const busy = ref(false)
	const paging = ref(false)
	const pageFailed = ref(false)
	const failedReply = ref('')
	const focused = ref(false)
	const id = props.story.id
	const retry = computed(() => !!failedReply.value && failedReply.value === store.recordReplies[id]?.clientId)
	const reply = computed({
		get:() => store.recordReplies[id]?.body ?? '',
		set:(body:string) => {
			if (body === store.recordReplies[id]?.body) return
			if (!body) delete store.recordReplies[id]
			else store.recordReplies[id] = { body,clientId:submissionId() }
		}
	})
	const thread = ref([...props.story.replies])
	watch(() => props.story,(story,previous) => {
		// 回应只追加。读到末尾时跟进新回应，不收起已翻过的页。
		const atEnd = thread.value.length >= previous.replyCount
		thread.value = [...story.replies, ...thread.value.slice(story.replies.length)]
		if (atEnd && story.replyCount > thread.value.length) void loadNext()
	})
	onMounted(() => {
		if (props.focus==='manage') managing.value=true
		else if (props.focus==='reply') focusReply()
		else if (props.focus==='second' && props.story.views[1]) uni.pageScrollTo({ selector:'#view-1',duration:200 })
		else if (props.focus) preview.value=media.value.findIndex(p=>p.id===props.focus)
	})
	function focusReply() {
		focused.value=false
		void nextTick(() => { focused.value=true })
	}
	async function loadNext() {
		if (paging.value) return
		paging.value=true
		pageFailed.value=false
		try {
			const more = await responses(props.space,id,thread.value.length)
			const loaded = new Set(thread.value.map(item => item.id))
			thread.value.push(...more.filter(item => !loaded.has(item.id)))
		}
		catch (err) { pageFailed.value=true; showError(err) }
		finally { paging.value=false }
	}
	async function send() {
		const draft = store.recordReplies[id]
		if (!draft?.body.trim() || busy.value) return
		busy.value=true
		try {
			await respond(props.space,id,draft.clientId,draft.body.trim())
			if (store.recordReplies[id]?.clientId===draft.clientId) delete store.recordReplies[id]
			failedReply.value=''
			emit('refresh')
			uni.showToast({ title:'回应已发送',icon:'none' })
		} catch(err) {
			failedReply.value=draft.clientId
			showError(err)
		}
		finally { busy.value=false }
	}
	async function toggle(key:'liked'|'favorite') {
		if (busy.value) return
		managing.value=false
		busy.value=true
		try {
			await markStory(props.space,id,{ [key]:!props.story[key] })
			emit('refresh')
		} catch(err) { showError(err) }
		finally { busy.value=false }
	}
	function remove() {
		managing.value=false
		const target=props.story
		uni.showModal({
			title:target.mine?'删除这条记录？':'移除我的视角？',
			content:target.mine?'双方的照片、视频、回应和收藏也会从这条记录中移除。原菜单不受影响。':'另一半的记录和所有回应都会保留。',
			confirmColor:'#ca3847',confirmText:target.mine?'删除':'移除',
			async success({ confirm }) {
				if (!confirm || busy.value || store.scope!==props.space) return
				busy.value=true
				try {
					await removeStory(props.space,target)
					if (target.mine) emit('deleted')
					else emit('refresh')
				} catch (err) {
					if (err instanceof ApiError && err.status===409) {
						emit('refresh')
						uni.showToast({ title:'记录已更新，请重新确认',icon:'none' })
					} else showError(err)
				} finally { busy.value=false }
			}
		})
	}
</script>
<style scoped>
	.detail { padding: 12px 16px calc(88px + var(--safe)); }
	.detail .view { margin-bottom: 16px; padding: 16px 16px 8px; }
	.by,.comment,.order { gap: 12px; }
	.identity { gap: 8px; }
	.identity .badge { flex: none; background: var(--tint); color: var(--accent); border-radius: 12px; font-size: 12px; padding: 3px 8px; }
	.face { width: 40px; height: 40px; border-radius: 50%; background: #f4f4f5; }
	.name { font-weight: 600; font-size: 15px; }
	.sub,.place { font-size: 13px; color: var(--quiet); }
	.identity .sub { flex: none; }
	.place { gap: 5px; margin: 12px 0; }
	.stats { border-top: 1px solid var(--line); margin-top: 12px; padding-top: 4px; font-size: 14px; color: #52525b; }
	.stats .touch { flex: 1; gap: 6px; }
	.copy { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.65; margin: 14px 0; font-size: 16px; }
	.comment .copy { margin: 4px 0; font-size: 15px; }
	.gallery { display:grid;grid-template-columns:repeat(3,1fr);gap:4px;overflow:hidden;border-radius:16px;margin:10px 0; }
	.gallery.two { grid-template-columns:1fr 1fr; }
	.gallery.single { grid-template-columns:1fr; }
	.tile { position:relative;width:100%;height:28vw;overflow:hidden;background:#f4f4f5; }
	.two .tile { height:40vw; }
	.single .tile { height:60vw;max-height:400px; }
	.clip { position:absolute;right:7px;bottom:7px;gap:2px;background:#0009;border-radius:18px;color:white;padding:3px 7px;font-size:11px; }
	.labels { flex-wrap: wrap; gap: 8px; margin: 12px 0; font-size: 14px; overflow-wrap: anywhere; }
	.labels text { max-width: 100%; }
	.detail .order { width: 100%; border-radius: 16px; background: #fff5ea; text-align: left; padding: 12px; margin: 12px 0; }
	.order-art,.order-art image { width: 44px; height: 44px; border-radius: 12px; overflow: hidden; }
	.order .sub { color: #83644b; margin-top: 3px; }
	.snapshot .link { gap: 4px; }
	.snapshot { padding: 0 12px; }
	.snapshot .row { min-height: 44px; gap: 10px; overflow-wrap: anywhere; }
	.snapshot .media { width: 36px; height: 36px; border-radius: 10px; }
	.add-view,.discussion { margin:12px 0; }
	.discussion { padding:18px 14px; }
	.comment { margin-top:16px;align-items:flex-start; }
	.detail .respond { padding: 12px 16px var(--safe); gap: 10px; background: white; box-shadow: 0 -4px 18px #11254808; }
	.respond input { height: 44px; background:#f4f4f5; padding:0 16px; border-radius:24px; }
	.respond .send { border-radius: 50%; background: #f4f4f5; font-size: 14px; }
	.respond .ready { background: var(--accent); color: white; }
	.action { width:100%;height:54px;gap:12px;padding-left:14px;background:transparent; }
	.action + .action { border-top:1px solid var(--line); }
	.action.red { color:#ef444e; }
</style>
