<template>
	<view class="between tools">
		<view class="row switch">
			<text class="current">时光轴</text>
			<button hover-class="none" aria-label="共同相册" @click="archive('album')">相册</button>
		</view>
		<view class="row">
			<button hover-class="none" class="touch center" aria-label="搜索日常" @click="archive('search')"><hako-icon name="search" /></button>
			<button hover-class="none" class="touch center" aria-label="日历" @click="archive('calendar')"><hako-icon name="calendar" /></button>
			<button class="center create" hover-class="none" @click="emit('create')"><hako-icon name="add" :size="16" color="#fff" />记录</button>
		</view>
	</view>
	<view v-if="store.scope" class="row shortcuts">
		<button hover-class="none" v-if="history" class="row" @click="archive('memories')"><hako-icon name="history" :size="16" :color="theme.accent" />往年今日</button>
		<button hover-class="none" class="row" @click="archive('drafts')"><hako-icon name="edit" :size="16" :color="theme.accent" />草稿箱<text v-if="draftCount" class="draft-count">{{ draftCount }}</text></button>
	</view>
	<button hover-class="none" v-if="items.length && store.recordsFailed && !store.moreRecords" class="row retry center" @click="store.loadRecords(true)">
		<hako-icon name="retry" :size="16" :color="theme.accent" />记录同步失败，点此重试
	</button>
	<view v-for="(entry,i) in feed" :key="entry.story.id">
		<view v-if="!i || feed[i-1].date !== entry.date" class="date row">{{ entry.label }}<text>{{ entry.caption }}</text></view>
		<view class="panel story" hover-class="none" @click="open(entry.story)">
			<view class="row by">
				<image lazy-load class="face" :src="entry.first.author.avatar || (entry.first.mine ? store.avatar : space.partnerAvatar)" mode="aspectFill" />
				<text class="author ellipsis">{{ entry.first.author.name }}</text><text class="muted">{{ entry.time }}</text>
				<hako-icon v-if="entry.story.favorite" class="saved" name="bookmarkOn" :size="16" :color="theme.accent" />
				<button hover-class="none" class="center more" aria-label="管理记录" @click.stop="open(entry.story,'&manage=1')"><hako-icon name="more" /></button>
			</view>
			<view v-if="entry.story.anniversaryDate" class="row occasion"><hako-icon name="calendar" :size="16" color="#c94876"/>在一起的纪念日</view>
			<view v-if="entry.first.body" class="body">{{ entry.folded ? entry.excerpt : entry.first.body }}</view>
			<button hover-class="none" v-if="entry.excerpt" class="touch accent expand" @click.stop="expanded[entry.story.id] = entry.folded">{{ entry.folded ? '展开全文' : '收起' }}</button>
			<view v-if="entry.first.photos.length" class="mosaic" :class="{ pair:entry.first.photos.length===2, many:entry.first.photos.length>2 }">
				<button hover-class="none" v-for="(photo,n) in entry.first.photos.slice(0,3)" :key="photo.id" class="tile"
					:aria-label="(photo.kind === 'video' ? '视频' : '照片') + '，第 ' + (n+1) + ' 项'" @click.stop="open(entry.story,'&preview='+photo.id)">
					<hako-photo :src="photo.thumb" />
					<view v-if="n===2 && entry.first.photos.length>3" class="count center">+{{ entry.first.photos.length-3 }}</view>
					<view v-if="photo.kind==='video'" class="play center"><hako-icon name="play" :size="14" color="#fff" />{{ duration(photo.durationMs) }}</view>
				</button>
			</view>
			<button hover-class="none" v-if="entry.story.order" class="row order" @click.stop="kitchen('menu','mealId='+entry.story.order.id)">
				<hako-icon name="pot" color="#be6515" :size="17" />双人厨房
				<text class="fill ellipsis">{{ entry.dishes }}</text>
				<hako-icon name="next" color="#a65b19" :size="15" />
			</button>
			<view class="row meta">
				<hako-icon v-if="entry.story.location" name="pin" color="#627393" :size="15" />
				<text class="fill ellipsis">{{ entry.context }}</text>
				<button hover-class="none" class="row" :aria-label="entry.story.liked?'取消喜欢':'喜欢'" @click.stop="like(entry.story)">
					<hako-icon :name="entry.story.liked ? 'heartOn' : 'heart'" :color="entry.story.liked?'#ee5062':'#526486'" />
					{{ entry.story.likeCount || '' }}
				</button>
				<button hover-class="none" class="row" aria-label="回应" @click.stop="open(entry.story,'&reply=1')"><hako-icon name="chat" color="#526486" />{{ entry.story.replyCount || '' }}</button>
			</view>
			<button hover-class="none" v-if="entry.other" class="row second" @click.stop="open(entry.story,'&second=1')">
				<image lazy-load class="face" :src="entry.other.author.avatar || (entry.other.mine?store.avatar:space.partnerAvatar)" mode="aspectFill" />
				<text class="author ellipsis">{{ entry.other.author.name }}</text><text class="fill ellipsis">{{ entry.other.body || '补充了一个视角' }}</text>
				<view v-if="entry.other.photos.length" class="small"><hako-photo :src="entry.other.photos[0].thumb" /></view>
				<hako-icon name="next" :size="14" color="#647593" />
			</button>
		</view>
	</view>
</template>
<script setup lang="ts">
	import { type PropType, computed, ref, watch } from 'vue'
	import { archiveRecords } from '@/api/record-archive'
	import { beijingDate, markStory, type Story } from '@/api/records'
	import { showError } from '@/api/validation'
	import { kitchen, personal } from '@/utils/navigation'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	const props = defineProps({ items: { type:Array as PropType<Story[]>,required:true }, shown:Number })
	const emit = defineEmits<{ create: [] }>()
	const { theme } = useTheme()
	const store = useDinner()
	const space = useSpace()
	const busy = ref(false)
	const expanded = ref<Record<string,boolean>>({})
	const history = ref(false)
	const draftCount = ref(0)
	watch(() => store.scope,() => {
		history.value = false
		draftCount.value = 0
		expanded.value = {}
	})
	watch([() => store.scope, () => props.shown],async ([scope],_,onCleanup) => {
		if (!scope) return
		let current = true
		onCleanup(() => { current = false })
		const [past, drafts] = await Promise.allSettled([
			archiveRecords(scope,'memories',{ date:beijingDate(Date.now()).slice(0,10), limit:1 }),
			archiveRecords(scope,'drafts',{ limit:1 })
		])
		if (!current) return
		history.value = past.status === 'fulfilled' && (past.value.total > 0 || !!past.value.anniversary)
		draftCount.value = drafts.status === 'fulfilled' ? drafts.value.total : 0
	},{ immediate:true })
	function archive(tab:string) {
		if (!store.scope) return personal('space')
		kitchen('archive','tab=' + tab)
	}
	function open(s:Story, query = '') { kitchen('record','record=' + s.id + query) }
	function duration(ms:number) {
		const seconds = Math.ceil(ms / 1000)
		return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0')
	}
	const feed = computed(() => props.items.map(story => {
		const [date,time] = beijingDate(story.occurredAt).split(' ')
		const day = Number(date.slice(5,7))+'月'+Number(date.slice(8))+'日'
		const body = story.views[0].body
		const lines = body.split('\n',5)
		const excerpt = lines.length > 4 || body.length > 96 ? [...lines.slice(0,4).join('\n')].slice(0,92).join('').trimEnd()+'…' : ''
		const relative = date === beijingDate(Date.now()).slice(0,10) ? '今天'
			: date === beijingDate(Date.now()-86400000).slice(0,10) ? '昨天' : ''
		return {
			story, date, time, label:relative || day, caption:relative ? day : date.slice(0,4)+'年',
			excerpt, folded:!!excerpt && !expanded.value[story.id],
			first:story.views[0], other:story.views[1],
			dishes:story.order?.dishes.map(dish => dish.name).join('、'),
			context:[story.location, ...story.tags.map(tag => '#'+tag)].filter(Boolean).join('  ')
		}
	}))
	async function like(story:Story) {
		if (busy.value) return
		busy.value = true
		try {
			const changed = await markStory(store.scope,story.id,{ liked:!story.liked })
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
	.tools { padding: 4px 2px; }
	.switch { background:#ffffff69;border-radius:30px;padding:3px;font-size:14px; }
	.switch button,.current { padding:0 14px;line-height:44px; }
	.current { background:#fff;border-radius:24px;color:var(--accent);font-weight:600;box-shadow:0 2px 8px #274e9420; }
	.tools .create { background:var(--accent);color:white;font-size:15px;font-weight:600;border-radius:26px;height:44px;padding:0 15px;gap:4px; }
	.shortcuts { gap:20px;padding:0 6px; }
	.shortcuts button,.meta button,.more,.order { min-height:44px;gap:5px;color:#4c6281;font-size:13px; }
	.draft-count { padding:1px 6px;border-radius:11px;font-size:12px;line-height:18px;font-weight:600;color:var(--accent);background:white; }
	.retry { width:100%;min-height:44px;color:var(--accent);gap:6px;font-size:14px; }
	.by .more { margin-left:auto;margin-right:-8px;min-width:44px; }
	.saved { margin-left:6px; }
	.date { font-weight:700;font-size:18px;gap:8px;margin:12px 5px 9px; }
	.date text { color:#667896;font-size:13px;font-weight:400; }
	.story { padding:8px 16px 4px;margin-bottom:14px; }
	.face { height:32px;width:32px;flex:none;border-radius:50%; }
	.author { font-size:14px;max-width:40%;font-weight:650;margin:0 8px; }
	.by .muted { font-size:13px; }
	.body { white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6;margin:4px 2px 9px; }
	.occasion { font-size:14px;color:#c94876;gap:5px;margin:6px 2px; }
	.expand { font-size:14px;margin:-8px 2px 4px; }
	.mosaic { height:min(52vw,250px);display:grid;gap:4px;overflow:hidden;border-radius:16px; }
	.mosaic.pair,.mosaic.many { height:min(42vw,210px); }
	.pair {grid-template-columns:1fr 1fr;}
	.many {grid-template-columns:3fr 2fr;grid-template-rows:repeat(2,1fr);}
	.many .tile:first-child {grid-row:span 2;}
	.tile { position:relative;overflow:hidden;width:100%;height:100%; }
	.count { position:absolute;inset:0;color:white;background:#10162c57;font-size:20px;font-weight:600; }
	.play { position:absolute;bottom:6px;right:6px;gap:2px;color:white;background:#10162c99;padding:2px 7px 2px 4px;border-radius:16px;font-size:12px; }
	.story .order { width:100%;margin-top:10px;padding:0 10px;border-radius:14px;color:#9a4c0a;background:#fff5e8;gap:6px;font-size:13px;font-weight:600; }
	.order text { color:#826044;font-weight:400; }
	.meta { color:#607291;font-size:13px;gap:4px; }
	.meta button { min-width:44px;justify-content:center; }
	.story .second { width:100%;background:var(--tint);border-radius:14px;text-align:left;font-size:13px;padding:8px;margin-bottom:10px; }
	.second .author { max-width:26%; }
	.second .face { width:26px;height:26px; }
	.small { width:44px;height:36px;flex:none;overflow:hidden;border-radius:9px;margin:0 5px; }
	@media(max-width:355px){.switch button,.current{padding:0 8px}.tools .create{padding:0 10px}.story{padding:8px 12px 4px}}
</style>
