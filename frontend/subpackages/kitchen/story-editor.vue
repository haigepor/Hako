<template>
	<view class="life compose" :class="{ 'themed-top': themeId !== 'lake' }"
		:style="{ '--accent': theme.accent, '--tint': theme.tint, '--sky': theme.sky }">
		<image class="journal-sky" :src="artwork + 'life/story-sky.webp'" mode="scaleToFill" aria-hidden="true" />
		<hako-header :title="heading" intercept @back="back" />
		<view class="content">
			<view class="panel page">
				<view class="row byline">
					<image class="avatar" :src="dinner.avatar" mode="aspectFill" />
					<text class="heading fill ellipsis">{{ dinner.me }}</text>
					<view v-if="base?.draft" class="row subdued">
						<hako-icon :name="dirty ? 'edit' : 'check'" color="#71717a" :size="16" />{{ dirty ? '修改未保存' : '已存草稿' }}
					</view>
				</view>
				<textarea class="body" auto-height :maxlength="2000" v-model="body" :disabled="busy" :cursor-spacing="28"
					:cursor="cursor" @blur="rememberCursor" @input="cursor = -1"
					placeholder-style="color: #71717a" :placeholder="perspective ? '写下你看到的这一刻…' : orderId ? '这顿饭，最想记住什么？' : '今天有什么想记住的事？'" />
				<view v-if="body.length > 1600" class="limit subdued">{{ body.length }}/2000</view>
				<view class="media-grid" :class="{ sorting, vacant: !files.length }">
					<view v-for="(file,i) in files" :key="file.key" class="tile" :class="{ source: moving === i, target: destination === i }">
						<button hover-class="none" class="center frame" :aria-label="'预览' + ordinal(i)" :disabled="busy" @longpress="startMove(i)" @click="openMedia(i)"
							@touchmove.stop.prevent="drag" @touchend="drop" @touchcancel="endMove">
							<view v-if="file.item.thumb" class="picture"><hako-photo :src="file.item.thumb" /></view>
							<view v-else class="video-poster center"><hako-icon name="video" :size="28" color="#fff" /></view>
							<view v-if="sorting" class="center number">{{ i + 1 }}</view>
							<view v-else-if="file.item.kind === 'video'" class="row duration">
								<hako-icon name="play" :size="13" color="#fff" />{{ duration(file.item.durationMs) }}
							</view>
							<view v-if="file.uploading" class="shade center">
								<view class="progress center" :style="{ background: 'conic-gradient(' + theme.accent + ' ' + file.progress + '%, #ffffff42 0)' }">
									<text class="center">{{ file.progress >= 95 ? '处理中' : file.progress + '%' }}</text>
								</view>
							</view>
							<view v-else-if="file.error || tooLong(file.item)" class="shade center"><text class="alert center">!</text></view>
						</button>
						<template v-if="!busy && !sorting">
							<button hover-class="none" class="touch center remove" :aria-label="'移除' + ordinal(i)" @click="remove(i)">
								<view class="center"><hako-icon name="x" color="#fff" :size="15" /></view>
							</button>
							<!-- #ifdef MP-WEIXIN -->
							<button hover-class="none" v-if="file.item.kind === 'video'" class="touch center cut" :aria-label="'剪辑' + ordinal(i)" @click="clip(i)">
								<view class="center">剪辑</view>
							</button>
							<!-- #endif -->
						</template>
					</view>
					<button v-if="!busy && files.length < 9 && !sorting" class="tile add" hover-class="source-pressed" aria-label="添加照片或视频" @click="sheet = 'pick'">
						<view class="center frame">
							<hako-icon :name="files.length ? 'add' : 'photo'" :color="theme.accent" :size="26" />
							<view v-if="!files.length" class="add-copy">
								<view>添加照片或视频</view>
								<!-- #ifdef MP-WEIXIN -->
								<view class="subdued">支持从微信聊天选择</view>
								<!-- #endif -->
							</view>
						</view>
					</button>
					<view v-if="choosing && files.length < 9" class="tile add media-tool" aria-label="正在读取">
						<view class="center frame"><view class="saving-ring" />读取中…</view>
					</view>
				</view>
				<view v-if="files.length" class="between media-info subdued">
					<template v-if="sorting">
						<text>{{ moving < 0 ? '先点选要移动的照片或视频' : '把第 ' + (moving + 1) + ' 项移到哪个位置？' }}</text>
						<button hover-class="none" class="link" @click="endMove">取消排序</button>
					</template>
					<template v-else>
						<button hover-class="none" v-if="files.length > 1 && !busy" class="row sort" aria-label="调整照片和视频顺序" @click="sorting = true">
							<hako-icon name="bars" color="#71717a" :size="16" />点此或长按排序
						</button>
						<text v-else></text>
						<text>{{ files.length }} / 9</text>
					</template>
				</view>
				<view v-if="undo && !busy && !sorting" class="between undo">
					<text>{{ undo.clip ? '视频已剪辑' : '已移除' + (undo.file.item.kind === 'video' ? '视频' : '照片') }}</text>
					<button hover-class="none" class="link" @click="restore">撤销</button>
				</view>
				<view v-if="!saving && overLimit >= 0" class="problem">{{ ordinal(overLimit) }}超过 60 秒，请剪短或移除。</view>
				<view v-if="!saving && failedAt >= 0" class="problem">
					<view>{{ failedCount > 1 ? failedCount + ' 项上传失败' : ordinal(failedAt) + '上传失败' }}{{ base ? '，原内容未变' : '' }}</view>
					<view class="subdued">{{ files[failedAt].error }}</view>
				</view>
				<view v-if="error" class="problem">{{ error }}</view>
			</view>
			<story-fields v-if="!perspective" :space="space" :occurred-at="occurredAt" :fixed-day="fixedDay"
				:disabled="busy || sorting" :place="place" :tags="tags" :order-id="orderId" :initial-order="base?.order"
				:selected-order="selectedOrder" :order-issue="orderIssue"
				@time="setTime" @place="place = $event" @tags="tags = $event" @order="selectOrder" />
			<view v-else class="perspective subdued">只编辑自己的视角，不会改动对方的内容。</view>
			<view v-if="recentDraft && !dirty && !busy && !base" class="panel row resume">
				<button class="row fill" hover-class="none" @click="resumeDraft">
					<view class="cover center"><hako-icon name="edit" :color="theme.accent" /></view>
					<view class="fill">
						<view class="subdued">上次的草稿 · {{ beijingDate(recentDraft.updatedAt).slice(5) }}</view>
						<view class="ellipsis">{{ recentDraft.title }}</view>
					</view>
					<text class="accent">继续写</text>
				</button>
				<button hover-class="none" class="center touch" aria-label="暂时收起草稿" @click="recentDraft = undefined"><hako-icon name="x" color="#71717a" :size="16" /></button>
			</view>
		</view>
		<view class="footer">
			<view class="center subdued privacy">
				<hako-icon name="lock" :size="15" color="#71717a" />{{ canDraft ? '草稿仅自己可见，发布后仅两人可见' : '仅两人可见' }}
			</view>
			<view class="row submit">
				<button v-if="canDraft" class="pill soft draft" hover-class="none" :disabled="busy || sorting || !dirty || overLimit >= 0" @click="submit(true)">
					{{ savingDraft && saving ? progressLabel || '保存中…' : failedCount && savingDraft ? '重试存草稿' : '存草稿' }}
				</button>
				<button class="pill fill" hover-class="none" :disabled="busy || sorting || !publishable || overLimit >= 0" @click="submit(false)">{{ action }}</button>
			</view>
		</view>
		<hako-sheet v-if="sheet === 'pick'" title="添加照片或视频" @close="sheet = ''">
			<view class="subdued source-limit">还可添加 {{ 9 - files.length }} 项 · 每段视频最长 60 秒</view>
			<view class="row local-sources">
				<button class="center local-source fill" hover-class="source-pressed" @click="pick('album')">
					<hako-icon name="photo" :size="23" :color="theme.accent" />手机相册
				</button>
				<button class="center local-source fill" hover-class="source-pressed" @click="pick('camera')">
					<hako-icon name="camera" :size="23" :color="theme.accent" />拍照或录像
				</button>
			</view>
			<!-- #ifdef MP-WEIXIN -->
			<button class="row source-row" hover-class="source-pressed" @click="pick('chat')">
				<view class="center source-icon wechat"><image class="wx-mark" src="/static/wechat.png" mode="aspectFit" aria-hidden="true" /></view>
				<view class="fill source-copy">从微信聊天选择<view class="subdued">仅添加你选中的照片和视频</view></view>
				<hako-icon name="next" :size="16" color="#8993a4" />
			</button>
			<!-- #endif -->
			<button class="row source-row" hover-class="source-pressed" @click="sheet = 'library'">
				<view class="center source-icon"><hako-icon name="book" :color="theme.accent" :size="21" /></view>
				<view class="fill source-copy">从共同相册选择<view class="subdued">使用两人已发布的照片和视频</view></view>
				<hako-icon name="next" :size="16" color="#8993a4" />
			</button>
		</hako-sheet>
		<story-library v-if="sheet === 'library'" :space="space" :revision="revision" :limit="9 - files.length" :used="used" @close="sheet = ''" @add="add" />
		<story-media-viewer v-if="preview >= 0" :items="media" :start="preview" @close="preview = -1" />
		<hako-sheet v-if="sheet === 'leave'" :title="canDraft ? '保存为草稿？' : '放弃这次修改？'" @close="sheet = ''">
			<view class="message">{{ canDraft ? '草稿只有你能看到，之后可以继续写。' : '退出后，本次未保存的内容会丢失。' }}</view>
			<view class="decisions">
				<button hover-class="none" class="pill cancel" @click="sheet = ''">继续写</button>
				<button hover-class="none" v-if="canDraft" class="pill" @click="submit(true)">保存草稿</button>
				<button hover-class="none" v-else class="pill destructive" @click="leave()">放弃修改</button>
			</view>
			<button hover-class="none" v-if="canDraft" class="link center discard" @click="leave()">放弃本次修改</button>
		</hako-sheet>
		<hako-sheet v-if="sheet === 'conflict' && latest" title="这条记录有了新版本" @close="sheet = ''">
			<view class="message">未保存的内容仍在。可载入最新版本，或保留你改过的部分，核对后再保存。</view>
			<scroll-view scroll-y class="review">
				<view v-for="view in latest.views" :key="view.author.id" class="review-row">
					<view class="subdued">{{ view.mine ? '我的视角' : view.author.name }} · 最新内容</view>
					<view class="words">{{ view.body }}</view>
					<view class="row review-pictures">
						<view v-for="item in view.photos" :key="item.id"><hako-photo :src="item.thumb" /></view>
					</view>
				</view>
				<view class="subdued">{{ beijingDate(latest.occurredAt) }} {{ latest.location }} {{ latest.tags.join(' · ') }}</view>
				<view v-if="latest.order" class="subdued">{{ latest.order.mealDate }} · {{ latestMenu }}</view>
			</scroll-view>
			<view class="decisions">
				<button hover-class="none" class="pill cancel" @click="resolve(false)">采用新版</button>
				<button hover-class="none" class="pill" @click="resolve(true)">保留修改并核对</button>
			</view>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { computed, getCurrentInstance, onUnmounted, ref, watch, type PropType } from 'vue'
	import { ApiError, isRecord } from '@/api/request'
	import { beijingDate, detail, menuForRecord, submissionId, type Story, type StoryOrder } from '@/api/records'
	import { editVideo, pickMedia, uploadMedia, withdrawnMedia, type MediaSource, type StoryMedia } from '@/api/record-media'
	import { saveStory, type StoryInput } from '@/api/story-editor'
	import { archiveRecords } from '@/api/record-archive'
	import { message, showError } from '@/api/validation'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner } from '@/stores/dinner'
	import { useAuthStore } from '@/stores/auth'
	import { useSpace } from '@/stores/space'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import StoryFields from './story-fields.vue'
	import StoryLibrary from './story-library.vue'
	import StoryMediaViewer from '@/components/hako-story-media/hako-story-media.vue'

	const props = defineProps({
		space: { type: String, required: true },
		revision: { type: Number, required: true },
		story: Object as PropType<Story>,
		day: String,
		anniversary: Boolean,
		orderId: String,
		dateId: String
	})
	const emit = defineEmits<{ saved: [story: Story]; cancel: [] }>()
	const { theme, themeId } = useTheme()
	const dinner = useDinner()
	const auth = useAuthStore()
	const pair = useSpace()
	const owner = getCurrentInstance()?.proxy
	const space = props.space
	const clientId = submissionId()
	const base = ref<Story | undefined>(props.story)
	const latest = ref<Story>()
	const latestMenu = computed(() => latest.value?.order?.dishes.map(d => d.name + ' × ' + d.portions).join('、'))
	const own = (story?: Story) => story?.views.find(view => view.mine)
	const perspective = computed(() => base.value && !base.value.mine)
	const fixedDay = computed(() => base.value?.anniversaryDate || (props.dateId || props.anniversary ? props.day : undefined))
	const canDraft = computed(() => !fixedDay.value && (!base.value || base.value.draft))
	const heading = computed(() => perspective.value ? (own(base.value) ? '编辑我的视角' : '补上我的视角')
		: base.value ? (base.value.draft ? '继续写日常' : '编辑记录') : props.anniversary ? '记录我们的周年' : props.dateId ? '记录这一天' : '新增记录')
	const body = ref(own(base.value)?.body ?? '')
	const cursor = ref(-1)
	let lastCursor = -1
	function rememberCursor(event: unknown) {
		const detail = isRecord(event) ? event.detail : undefined
		lastCursor = isRecord(detail) && typeof detail.cursor === 'number' ? detail.cursor : -1
	}
	const place = ref(base.value?.location ?? '')
	const tags = ref([...(base.value?.tags ?? [])])
	const orderId = ref(base.value ? base.value.order?.id ?? '' : props.orderId ?? '')
	const selectedOrder = ref(base.value?.order ?? undefined)
	const orderIssue = ref('')
	function dayTime(day?: string) {
		const now = beijingDate(Date.now())
		return day && /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day))
			? day + 'T' + now.slice(11) + ':00+08:00' : ''
	}
	let startTime = dayTime(props.day)
	const occurredAt = ref(base.value?.occurredAt ?? startTime)
	let followMenuDay = !base.value && !fixedDay.value && (!props.day || !!props.orderId)
	function setTime(iso: string) {
		followMenuDay = false
		occurredAt.value = iso
	}
	function selectOrder(menu: StoryOrder | null) {
		orderId.value = menu?.id ?? ''
		selectedOrder.value = menu ?? undefined
		orderIssue.value = ''
		if (followMenuDay && !base.value) {
			occurredAt.value = menu && menu.mealDate < beijingDate(Date.now()).slice(0,10) ? dayTime(menu.mealDate) : ''
		}
	}
	const sheet = ref<'' | 'pick' | 'library' | 'leave' | 'conflict'>('')
	const preview = ref(-1)
	const saving = ref(false)
	const savingDraft = ref(false)
	const choosing = ref(false)
	const leaving = ref(false)
	const busy = computed(() => saving.value || choosing.value || leaving.value)
	const error = ref('')
	let disposed = false
	onUnmounted(() => { disposed = true })
	const active = () => !disposed && dinner.scope === space
	const recentDraft = ref<Story>()
	if (!props.story && !props.day && !props.orderId && !fixedDay.value) void loadDraft()
	async function loadDraft() {
		try {
			const { items } = await archiveRecords(space, 'drafts', { limit: 1 })
			if (active() && !dirty.value) recentDraft.value = items[0]
		} catch (e) {
			if (active() && e instanceof ApiError && e.code === 'couple_not_found') pair.update(null)
			// 推荐草稿不可用时仍允许新建，草稿箱可独立重试。
		}
	}
	function resumeDraft() {
		if (!recentDraft.value || dirty.value || busy.value) return
		leaving.value = true
		uni.redirectTo({
			url: '/subpackages/kitchen/record?record=' + recentDraft.value.id,
			fail: () => {
				leaving.value = false
				uni.showToast({ title: '无法打开草稿，请重试', icon: 'none' })
			}
		})
	}
	async function prefill(id: string) {
		try {
			const menu = await menuForRecord(space, id)
			if (!active() || orderId.value !== id || selectedOrder.value) return
			if (!menu) {
				orderIssue.value = '这份菜单不可用，请重新选择或取消关联。'
				return
			}
			selectOrder(menu)
			if (followMenuDay) startTime = occurredAt.value
		} catch {
			if (active() && orderId.value === id && !selectedOrder.value) orderIssue.value = '菜单加载失败，请点此重试或取消关联。'
		}
	}
	if (!base.value && orderId.value) void prefill(orderId.value)
	let sequence = 0
	function wrap(item: StoryMedia) {
		return { key: ++sequence, item: { ...item }, original: item, uploading: false, progress: 0, error: '' }
	}
	type Attachment = ReturnType<typeof wrap>
	const undo = ref<{ file: Attachment; index: number; clip?: number }>()
	const files = ref((own(base.value)?.photos ?? []).map(wrap))
	const media = computed(() => files.value.map(file => file.item))
	const used = computed(() => [
		...media.value.map(item => item.id),
		...(base.value?.views.filter(v => !v.mine).flatMap(v => v.photos.map(item => item.id)) ?? [])
	])
	const failedAt = computed(() => files.value.findIndex(file => file.error))
	const failedCount = computed(() => files.value.filter(file => file.error).length)
	const tooLong = (item: StoryMedia) => !item.id && item.kind === 'video' && item.durationMs > 60000
	const overLimit = computed(() => files.value.findIndex(file => tooLong(file.item)))
	const progressLabel = computed(() => {
		if (!files.value.some(file => file.uploading)) return ''
		const ready = files.value.filter(file => file.item.id).length
		return '上传 ' + ready + '/' + files.value.length
	})
	// 剪辑会生成新的本地文件。保存前仍要核实原视频的共享授权，撤销也不得恢复已撤回的附件。
	async function checkMedia(revision?: number) {
		if (!auth.user || !active()) return false
		const originals = files.value.map(file => file.original)
		if (undo.value && !undo.value.clip) originals.push(undo.value.file.original)
		const removed = await withdrawnMedia(originals, auth.user.userId)
		if (!active() || revision !== undefined && (revision !== props.revision || saving.value)) return false
		if (!removed.size) return true
		if (undo.value && removed.has(undo.value.file.original.id)) undo.value = undefined
		const keep = files.value.filter(file => !removed.has(file.original.id))
		if (keep.length === files.value.length) return true
		preview.value = -1
		endMove()
		files.value = keep
		error.value = '已移除对方撤回的照片或视频，请核对后再保存。'
		return false
	}
	watch(() => props.revision, async revision => {
		if (saving.value) return
		try { await checkMedia(revision) }
		catch (e) { if (active() && revision === props.revision) error.value = message(e) }
	})
	const publishable = computed(() => Boolean(body.value.trim() || files.value.length))
	const action = computed(() => {
		if (saving.value && !savingDraft.value) return progressLabel.value || '保存中…'
		if (failedAt.value >= 0 && !savingDraft.value) return base.value && !base.value.draft ? '重试并保存' : '重试并发布'
		if (base.value && !base.value.draft) return perspective.value && !own(base.value) ? '添加我的视角' : '保存修改'
		return '发布记录'
	})
	function changedMedia(story?: Story) {
		const original = own(story)?.photos ?? []
		return original.length !== files.value.length || media.value.some((item,i) => item.id !== original[i].id)
	}
	const dirty = computed(() => {
		const story = base.value
		if (body.value !== (own(story)?.body ?? '') || changedMedia(story)) return true
		return !perspective.value && (place.value !== (story?.location ?? '') || !sameTags(tags.value, story?.tags ?? []) ||
			orderId.value !== (story ? story.order?.id ?? '' : props.orderId ?? '') || occurredAt.value !== (story?.occurredAt ?? startTime))
	})
	function sameTags(a: string[], b: string[]) { return a.length === b.length && a.every((name,i) => name === b[i]) }
	// 系统手势不经过自定义标题栏。保存或明确放弃后先关掉原生询问，再通知父页返回。
	// #ifdef MP-WEIXIN
	declare const wx: {
		enableAlertBeforeUnload: (options: UniNamespace.EnableAlertBeforeUnloadOption) => void
		disableAlertBeforeUnload: (options: UniNamespace.DisableAlertBeforeUnloadOption) => void
	}
	const canWarn = typeof wx.enableAlertBeforeUnload === 'function' && typeof wx.disableAlertBeforeUnload === 'function'
	const pages = getCurrentPages()
	const page = pages[pages.length - 1]
	let warned = false
	watch(dirty, changed => {
		if (!canWarn) return
		warned = changed
		if (changed) wx.enableAlertBeforeUnload({ message: '本次修改尚未保存，确定要离开吗？' })
		else wx.disableAlertBeforeUnload({})
	})
	onUnmounted(() => {
		if (warned && getCurrentPages().includes(page)) wx.disableAlertBeforeUnload({})
	})
	// #endif
	function leave(saved?: Story) {
		if (leaving.value) return
		leaving.value = true
		function finish() {
			if (!active()) return
			if (saved) emit('saved', saved)
			else emit('cancel')
		}
		// #ifdef MP-WEIXIN
		if (warned) {
			warned = false
			wx.disableAlertBeforeUnload({ complete: finish })
			return
		}
		// #endif
		finish()
	}
	function back() {
		if (busy.value) return
		if (sorting.value) return endMove()
		if (dirty.value) sheet.value = 'leave'
		else leave()
	}
	function duration(ms: number) {
		const seconds = Math.ceil(ms / 1000)
		return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
	}
	function ordinal(i: number) {
		return '第 ' + (i + 1) + ' 项' + (files.value[i]?.item.kind === 'video' ? '视频' : '照片')
	}
	function add(items: StoryMedia[]) {
		sheet.value = ''
		if (!items.length) return
		undo.value = undefined
		files.value.push(...items.slice(0, 9 - files.value.length).map(wrap))
	}
	function remove(index: number) {
		const [file] = files.value.splice(index, 1)
		undo.value = { file, index }
	}
	async function restore() {
		if (!undo.value || busy.value) return
		choosing.value = true
		try {
			if (!await checkMedia() || !undo.value) return
			const { file, index, clip } = undo.value
			const at = clip ? files.value.findIndex(entry => entry.key === clip) : index
			if (at >= 0) files.value.splice(at, clip ? 1 : 0, file)
			undo.value = undefined
		} catch (e) { if (active()) showError(e) }
		finally { choosing.value = false }
	}
	async function pick(source: MediaSource) {
		if (busy.value) return
		sheet.value = ''
		choosing.value = true
		try {
			const items = await pickMedia(source, 9 - files.value.length)
			if (!items.length) cursor.value = lastCursor
			if (active()) add(items)
		} catch (e) { if (active()) showError(e) }
		finally { choosing.value = false }
	}
	async function clip(i: number) {
		if (busy.value) return
		choosing.value = true
		const file = files.value[i]
		try {
			const edited = await editVideo(file.item)
			if (edited === file.item || !await checkMedia()) return
			const index = files.value.indexOf(file)
			if (index < 0) return
			const replacement = wrap(edited)
			replacement.original = file.original
			undo.value = { file, index, clip: replacement.key }
			files.value[index] = replacement
		} catch (e) { if (active()) showError(e) }
		finally { choosing.value = false }
	}

	const sorting = ref(false)
	const moving = ref(-1)
	const destination = ref(-1)
	let left = 0, top = 0, stride = 0
	let ignoreUntil = 0
	function startMove(i: number) {
		if (busy.value || files.value.length < 2) return
		sorting.value = true
		moving.value = i
		stride = 0
		uni.createSelectorQuery().in(owner).select('.media-grid').boundingClientRect(rect => {
			if (!rect || Array.isArray(rect) || !rect.width) return
			left = rect.left ?? 0
			top = rect.top ?? 0
			stride = (rect.width + 6) / 3
		}).exec()
	}
	function drag(event: { touches: ArrayLike<{ clientX: number; clientY: number }> }) {
		if (moving.value < 0 || !stride || !event.touches.length) return
		const touch = event.touches[0]
		const col = Math.floor((touch.clientX - left) / stride)
		const row = Math.floor((touch.clientY - top) / stride)
		const i = row * 3 + col
		destination.value = col >= 0 && col < 3 && i >= 0 && i < files.value.length && i !== moving.value ? i : -1
	}
	function endMove() {
		sorting.value = false
		moving.value = destination.value = -1
	}
	function drop() {
		if (moving.value < 0) return
		if (destination.value >= 0) {
			const [file] = files.value.splice(moving.value, 1)
			files.value.splice(destination.value, 0, file)
			endMove()
			ignoreUntil = Date.now() + 300
		}
	}
	function openMedia(i: number) {
		if (busy.value || Date.now() < ignoreUntil) return
		if (!sorting.value) preview.value = i
		else if (moving.value < 0) startMove(i)
		else if (moving.value !== i) { destination.value = i; drop() }
	}

	async function upload() {
		// 最多同时传两项，结果写回对应附件，顺序和完成时间无关。
		const queue = files.value.filter(file => !file.item.id)
		async function worker() {
			while (active()) {
				const file = queue.shift()
				if (!file) return
				file.error = ''
				file.progress = 0
				file.uploading = true
				try {
					file.item.id = await uploadMedia(space, file.item, percent => { file.progress = percent })
				} catch (e) {
					if (active() && e instanceof ApiError && e.code === 'couple_not_found') pair.update(null)
					file.error = message(e)
				} finally {
					file.uploading = false
				}
			}
		}
		await Promise.all([worker(), worker()])
		return active() && files.value.every(file => !!file.item.id)
	}
	const reasons: Record<string,string> = {
		record_not_found: '原记录已移除，本次输入仍保留在这里。',
		invalid_record_time: '请将记录时间改为现在或更早。',
		invalid_anniversary_record: '纪念日期已变更，请回到日历重新选择。',
		anniversary_already_linked: '这一天已有周年记录，请回到往年今日补充你的视角。',
		invalid_date_record: '纪念日已变更或已过期，请返回纪念日查看。',
		image_not_found: '有照片或视频已失效，或已在另一人的视角中使用，请移除后再试。',
		image_not_ready: '照片或视频还在处理中，请稍后重试。',
		order_not_found: '菜单不存在，请重新选择或取消关联。',
		order_not_completed: '请选择今天或之前有菜品的菜单，或取消关联。',
		menu_selection_changed: '菜品已变化，请重新确认菜单或取消关联。'
	}
	async function submit(draft: boolean) {
		if (busy.value || (draft ? !canDraft.value : !publishable.value)) return
		sheet.value = ''
		if (overLimit.value >= 0) {
			uni.showToast({ title: '请先将视频剪至 60 秒内', icon: 'none' })
			return
		}
		if (!perspective.value && orderId.value && !selectedOrder.value) {
			uni.showToast({ title: orderIssue.value ? '请先确认关联菜单' : '正在读取菜单，请稍候', icon: 'none' })
			return
		}
		endMove()
		saving.value = true
		savingDraft.value = draft
		error.value = ''
		const revision = props.revision
		let recheck = false
		try {
			if (!await upload() || !active()) return
			if (files.value.some(file => file.original.uploaderId && file.original.src !== file.item.src) && !await checkMedia()) return
			const input: StoryInput = {
				body: body.value.trim(), imageIds: media.value.map(item => item.id), draft,
				location: place.value || null, tags: tags.value, orderId: orderId.value || null,
				...(selectedOrder.value && selectedOrder.value.id !== base.value?.order?.id ? {
					orderSelection: selectedOrder.value.dishes.map(({ dishId, name, portions, coverImageId }) =>
						({ dishId, name, portions, coverImageId }))
				} : {}),
				...(props.anniversary ? { anniversaryDate: props.day } : {}),
				...(occurredAt.value ? { occurredAt: occurredAt.value } : {})
			}
			const link = props.dateId && props.day ? { dateId: props.dateId, day: props.day } : undefined
			const result = await saveStory(space, clientId, base.value, input, link)
			if (!active()) return
			// 超时后重试新增，服务端可能返回上次已保存、与当前输入不同的内容。
			if (!base.value && !matches(result, input)) return review(result)
			leave(result)
		} catch (e) {
			if (!active()) return
			recheck = e instanceof ApiError && e.code === 'image_not_found'
			if (e instanceof ApiError && e.code === 'couple_not_found') pair.update(null)
			else if (e instanceof ApiError && ['menu_selection_changed','order_not_found','order_not_completed'].includes(e.code)) {
				selectedOrder.value = undefined
				orderIssue.value = reasons[e.code]
				uni.showToast({ title: '请重新确认关联菜单', icon: 'none' })
			} else if (e instanceof ApiError && e.code === 'record_version_conflict' && base.value) {
				try {
					const current = await detail(space, base.value.id)
					if (active()) review(current)
				} catch { error.value = '记录有变化，暂时无法读取最新内容。请联网后重试。' }
			} else error.value = (e instanceof ApiError && reasons[e.code]) || message(e)
		} finally {
			saving.value = false
			if (active() && !leaving.value && (revision !== props.revision || recheck)) {
				try { await checkMedia(props.revision) }
				catch (e) { if (active()) error.value = message(e) }
			}
		}
	}
	function matches(story: Story, input: StoryInput) {
		return story.draft === input.draft && own(story)?.body === input.body && !changedMedia(story) &&
			story.location === (input.location ?? '') && (story.order?.id ?? null) === input.orderId &&
			sameTags(story.tags, input.tags) && (!input.occurredAt || Date.parse(story.occurredAt) === Date.parse(input.occurredAt))
	}
	function review(story: Story) {
		latest.value = story
		sheet.value = 'conflict'
	}
	// 只合并本地改动过的字段；更新版本后仍需用户核对并再次点击保存。
	function resolve(keepEdits: boolean) {
		const previous = base.value
		const current = latest.value
		if (!current) return
		const take = (unchanged: boolean) => !keepEdits || (!!previous && unchanged)
		if (take(body.value === (own(previous)?.body ?? ''))) body.value = own(current)?.body ?? ''
		undo.value = undefined
		if (take(!changedMedia(previous))) files.value = (own(current)?.photos ?? []).map(wrap)
		else {
			const shared = current.views.filter(view => !view.mine).flatMap(view => view.photos.map(file => file.id))
			const kept = files.value.filter(file => !shared.includes(file.item.id))
			if (kept.length < files.value.length) {
				files.value = kept
				error.value = '对方已在这条记录中使用了相同的照片或视频，已为你去重。'
			}
		}
		if (take(place.value === previous?.location)) place.value = current.location
		if (take(orderId.value === (previous?.order?.id ?? '')) || orderId.value === current.order?.id) {
			orderId.value = current.order?.id ?? ''
			selectedOrder.value = current.order ?? undefined
			orderIssue.value = ''
		}
		if (take(sameTags(tags.value, previous?.tags ?? []))) tags.value = [...current.tags]
		if (take(occurredAt.value === previous?.occurredAt)) occurredAt.value = current.occurredAt
		base.value = current
		latest.value = undefined
		sheet.value = ''
	}
</script>

<style scoped>
	@import '@/styles/journal.css';
	.compose.life { position: relative; color: #18181b; }
	.compose.themed-top { background: linear-gradient(var(--sky),var(--tint) 110px,var(--color-background) 260px); }
	.compose .journal-sky { height: 235px; }
	.content { position: relative; padding: 12px 16px calc(128px + env(safe-area-inset-bottom)); }
	.compose .page { padding: 16px; box-sizing: border-box; }
	.byline { gap: 10px; min-height: 40px; }
	.byline .avatar { width: 36px; height: 36px; }
	.byline .heading { font-size: 16px; }
	.compose .body { line-height: 25px; width: 100%; font-size: 16px; min-height: 56px; margin: 16px 0 12px; }
	.limit { margin-bottom: 8px; text-align: right; }
	.subdued { color: #71717a; font-size: 13px; line-height: 20px; gap: 5px; }
	.resume { margin-top: 16px; padding: 12px 4px 12px 16px; }
	.resume .row { gap: 10px; font-size: 14px; }
	.resume .cover { width: 44px; height: 44px; border-radius: 12px; overflow: hidden; background: var(--tint); }
	.resume .accent { font-weight: 600; }
	.media-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 6px; }
	.media-grid.sorting { touch-action: none; }
	.media-grid .tile { position: relative; padding-top: 100%; border-radius: 12px; }
	.media-grid .frame { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: inherit; overflow: hidden; background: #eaf0f8; }
	.picture { position: absolute; inset: 0; }
	.media-grid .add .frame { flex-direction: column; gap: 6px; background: var(--tint); color: var(--accent); font-size: 13px; font-weight: 550; }
	.media-grid.vacant { grid-template-columns: 1fr; }
	.vacant .add { padding-top: 0; min-height: 92px; border-radius: 16px; }
	.vacant .add .frame { flex-direction: row; gap: 12px; }
	.add-copy { text-align: left; font-size: 15px; font-weight: 600; }
	.add-copy .subdued { margin-top: 2px; color: #626e81; font-weight: 400; }
	.video-poster { position: absolute; inset: 0; background: linear-gradient(135deg, #607693, #27354b); }
	.media-grid .number { position: absolute; top: 6px; left: 6px; width: 24px; height: 24px; border-radius: 50%; background: #18181bbe; color: #fff; font-size: 13px; font-weight: 600; }
	.media-grid .source .number, .media-grid .target .number { background: var(--accent); }
	.media-grid .source .frame { opacity: .6; transform: scale(.94); }
	.media-grid .target .frame, .media-grid .source .frame { outline: 2px solid var(--accent); }
	.media-grid .remove, .media-grid .cut { position: absolute; color: white; }
	.media-grid .remove { top: -7px; right: -7px; }
	.media-grid .cut { top: -7px; left: 0; }
	.remove view, .cut view, .duration { background: #101828ad; color: #fff; border-radius: 30px; height: 22px; }
	.remove view { width: 22px; }
	.cut view { padding: 0 6px; font-size: 12px; }
	.duration { position: absolute; bottom: 6px; left: 5px; font-size: 11px; padding: 0 4px; }
	.shade { position: absolute; inset: 0; color: white; font-weight: 600; background: #10182877; }
	.progress { width: 58px; height: 58px; border-radius: 50%; }
	.progress text { background: #18181bc9; border-radius: 50%; height: 50px; width: 50px; font-size: 13px; }
	.alert { color: #ff8671; font-size: 22px; border: 3px solid currentColor; border-radius: 50%; width: 26px; height: 26px; }
	.media-info { min-height: 36px; margin-bottom: -8px; }
	.media-info .sort { min-height: 44px; gap: 6px; }
	.undo { margin-top: 8px; padding: 0 12px; font-size: 14px; background: #f4f4f5; border-radius: 12px; }
	.undo .link { min-width: 44px; text-align: center; }
	.problem { margin-top: 6px; padding: 10px 12px; background: #ffede8; color: #bc3126; border-radius: 12px; font-size: 14px; word-break: break-all; }
	.perspective { margin: 14px 4px; }
	.compose .footer { padding: 20px 16px var(--safe); background: linear-gradient(transparent,var(--color-background) 16%); }
	.privacy { margin-bottom: 12px; }
	.submit { gap: 12px; }
	.submit .draft { width: 35%; }
	.footer .pill { height: 48px; }
	.source-limit { line-height: 20px; }
	.local-sources { gap: 10px; margin: 18px 0 8px; }
	.compose .local-source { min-height: 62px; gap: 8px; border-radius: 16px; font-size: 15px; background: var(--tint); font-weight: 550; }
	.compose .source-row { min-height: 74px; width: 100%; gap: 12px; font-size: 16px; text-align: left; }
	.source-row + .source-row { border-top: 1px solid var(--line); }
	.source-icon { flex: none; width: 40px; height: 40px; background: var(--tint); border-radius: 13px; }
	.source-icon.wechat { background: #e6f9ee; }
	.source-icon .wx-mark { width: 24px; height: 24px; }
	.source-copy { font-weight: 550; }
	.source-copy .subdued { font-weight: 400; margin-top: 2px; }
	.local-source, .source-row, .add { transition: transform 150ms var(--out), opacity 150ms ease; }
	.compose .source-pressed { transform: scale(.98); opacity: .72; }
	.compose .discard { margin: 8px auto 0; color: #c22c34; }
	.review { max-height: 36vh; }
	.review-row { background: #f5f6fa; padding: 12px; border-radius: 14px; margin-bottom: 8px; }
	.words { white-space: pre-wrap; word-break: break-all; margin-top: 6px; }
	.review-pictures { flex-wrap: wrap; gap: 5px; }
	.review-pictures view { width: 52px; height: 52px; overflow: hidden; border-radius: 8px; margin-top: 6px; }
	@media (max-height: 745px) {
		.compose .page { padding-bottom: 12px; }
		.compose .body { min-height: 40px; margin: 10px 0; }
		.content { padding-top: 6px; }
	}
	@media (max-width: 345px) {
		.compose .page { padding-inline: 10px; }
		.duration { left: 4px; bottom: 4px; }
		.compose .local-source { gap: 5px; font-size: 14px; }
		.cut view { font-size: 11px; }
	}
</style>
