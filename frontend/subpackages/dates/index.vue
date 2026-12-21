<template>
	<view class="life dates" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<date-editor v-if="editing && data" :space="spaceId" :today="data.today" :row="editing.row" :kind="editing.kind"
			@close="editing = undefined" @saved="saved" @archive="sheet = 'archive'" @remove="sheet = 'remove'" />
		<template v-else>
			<view class="header">
				<hako-header :title="heading" intercept @back="goBack" />
			</view>
			<view v-if="!data" class="inset">
				<view v-if="!spaceId && !auth.busy && (!space.signedIn || space.pair === null || space.demo)" class="welcome guest">
					<view class="illustration"><date-art name="calendar" /></view>
					<view class="heading">两个人的重要日子</view>
					<view class="muted">{{ space.signedIn ? '邀请另一半，一起记下生日、周年和约会。' : '登录后，和另一半一起倒数下一个纪念日。' }}</view>
					<button class="pill" hover-class="none" @click="!space.signedIn && incoming ? account('login','resume=1') : personal('space')">
						<hako-icon :name="space.signedIn ? 'add' : 'user'" color="#fff" :size="18" />{{ space.signedIn ? '邀请另一半' : '登录' }}
					</button>
				</view>
				<view v-else-if="error || space.failed" class="welcome">
					<view class="illustration"><date-art name="calendar" /></view>
					<view class="heading">暂时无法加载纪念日</view>
					<view class="muted">{{ error || '双人空间连接失败' }}</view>
					<button class="pill soft" hover-class="none" @click="retry"><hako-icon name="retry" :color="theme.accent" :size="17" />重新加载</button>
				</view>
				<hako-skeleton v-else layout="dates" label="正在加载纪念日" />
			</view>
			<view v-else class="inset" :class="{ compact: !current && !(home && !firstDay) }">
				<button hover-class="none" v-if="error" class="error touch" @click="retry">{{ error }} · 重试</button>
				<template v-if="current">
					<date-banner :item="current" :photo="photoPath(current.coverImageId)" full />
					<view v-if="current.tripId" class="between section">
						<text class="heading">已关联的安排</text><button hover-class="none" class="row muted touch" @click="link">更换<hako-icon name="next" color="#68768b" :size="15" /></button>
					</view>
					<button hover-class="none" v-if="current.tripId" class="panel row trip" @click="visitTrip">
						<view class="thumb"><date-art name="case" /></view>
						<view class="fill">
							<view class="ellipsis strong">{{ current.tripTitle }}</view>
							<text v-if="current.tripStart" class="muted">{{ format(current.tripStart) }}出发</text>
						</view>
						<hako-icon name="next" :size="16" />
					</button>
					<view v-if="current.days === 0 || records.length || recordError" class="journal">
						<view class="heading section">我们的日常</view>
						<view class="panel">
							<button hover-class="none" v-if="recordError" class="link touch" @click="readRecords">{{ recordError }} · 重试</button>
							<button hover-class="none" v-else-if="!records.length && current.days === 0" class="line row" @click="journal()">
								<view class="tool center"><hako-icon name="edit" :color="theme.accent" :size="17" /></view>
								<view class="fill">记录这一天<view class="muted">写下你们想留住的瞬间</view></view>
								<hako-icon name="next" :size="15" />
							</button>
							<button hover-class="none" v-for="story in records" :key="story.id" class="line row" @click="journal(story.id,story.day)">
								<view class="tool center"><hako-icon name="book" :color="theme.accent" :size="17" /></view>
								<view class="fill"><view class="ellipsis">{{ story.title || '照片记录' }}</view><text class="muted">{{ format(story.day) }}</text></view>
								<hako-icon name="next" :size="15" />
							</button>
						</view>
					</view>
					<view class="panel details">
						<button hover-class="none" v-if="current.id === 'love'" class="between line" @click="love">
							在一起的日子<text class="fill quiet">{{ format(current.startDate) }}</text><hako-icon name="next" :size="15" color="#8591a7" />
						</button>
						<view v-else class="between line">{{ current.kind === 'countdown' ? '目标日期' : '起始日期' }}<text class="quiet">{{ format(current.startDate) }}</text></view>
						<view class="between line">重复<text class="quiet">{{ repeats[current.cadence] }}</text></view>
						<button hover-class="none" v-if="current.location" class="between line" @click="openMap">
							<hako-icon name="pin" :size="17" />地点<text class="fill quiet place">{{ current.location.name }}</text><hako-icon name="next" :size="15" color="#8591a7" />
						</button>
						<button hover-class="none" v-if="current.days >= 0 && current.enabled" class="between line" @click="sheet = 'reminder'">
							提醒我<text class="fill quiet">{{ describe(settings(current)) }}{{ current.dueAt ? ' · ' + settings(current).time : '' }}</text><hako-icon name="next" :size="15" color="#8591a7" />
						</button>
						<view v-if="current.days >= 0 && current.enabled" class="between line">置顶<date-toggle label="置顶" :checked="current.pinned" :disabled="busy" @toggle="patch(current, { pinned: !current.pinned })" /></view>
						<button hover-class="none" v-if="current.id === 'love'" class="between line" @click="selected = ''; mode = 'miles'">
							恋爱里程碑<text class="fill quiet">{{ nextMile || '设置' }}</text><hako-icon name="next" :size="15" color="#8591a7" />
						</button>
					</view>
					<view class="hint" v-if="current.id === 'love'">日期来自情侣空间，修改后会同步更新周年。</view>
					<button hover-class="none" v-if="!current.tripId" class="panel row trip details" @click="link">
						<hako-icon name="case" :size="18" />关联旅行<text class="fill quiet">选择行程</text><hako-icon name="next" :size="15" color="#8591a7" />
					</button>
					<view class="footer save actions">
						<button hover-class="none" class="pill" :class="{ soft: current.days === 0 || current.tripId }" @click="edit(current)">
							<hako-icon name="edit" :size="17" :color="current.days === 0 || current.tripId ? theme.accent : '#fff'" />编辑{{ names[current.kind] }}
						</button>
						<button hover-class="none" v-if="current.days === 0" class="pill" @click="journal()">记录这一天</button>
						<button hover-class="none" v-else-if="current.tripId" class="pill" @click="visitTrip">查看行程</button>
					</view>
				</template>
				<template v-else-if="mode === 'miles'">
					<date-banner v-if="mile" :item="mile" :photo="photoPath(mile.coverImageId)" />
					<view v-else class="no-days">
						<view class="small-art"><date-art name="gift" /></view>
						<view class="strong">{{ hasUpcomingMile ? '还没开启里程碑' : '这些里程碑都走过了' }}</view>
						<view class="muted">{{ hasUpcomingMile ? '选一个想一起庆祝的日子吧。' : '点开下面的日期，回顾一起走过的日子。' }}</view>
					</view>
					<view class="section heading">{{ hasUpcomingMile ? '显示在首页' : '走过的里程碑' }}</view>
					<view class="panel">
						<template v-for="item in data.milestones" :key="item.id">
							<button v-if="item.days < 0" hover-class="none" class="between line milestone-item" @click="selected = item.id">
								<view class="row milestone-label">
									<text class="strong">{{ item.id.slice(5) }} 天</text>
									<text class="milestone-tag">已走过</text>
								</view>
								<view class="row milestone-date">
									<text class="quiet">{{ format(item.eventDate) }}</text>
									<hako-icon name="next" :size="15" color="#8591a7" />
								</view>
							</button>
							<view v-else class="row line">
								<button hover-class="none" class="between touch fill milestone-link" @click="selected = item.id">
									<text class="strong">{{ item.id.slice(5) }} 天</text>
									<view class="row milestone-date">
										<text class="quiet">{{ format(item.eventDate) }}</text>
										<hako-icon name="next" :size="15" color="#8591a7" />
									</view>
								</button>
								<date-toggle :label="item.title" :checked="item.enabled" :disabled="busy" @toggle="patch(item, { enabled: !item.enabled })" />
							</view>
						</template>
					</view>
					<view class="hint">{{ hasUpcomingMile ? '首页只显示最近一个已开启的里程碑。开启后，点日期可设置提醒或地点。' : '点开任意一个里程碑，可以查看详情、添加地点封面或关联当年的旅行。' }}</view>
				</template>
				<template v-else-if="firstDay">
					<view class="welcome">
						<view class="illustration"><date-art name="calendar" /></view>
						<view class="heading">第一个重要的日子</view>
						<text class="muted">先记下你们在一起的那天吧</text>
					</view>
					<view class="panel">
						<button hover-class="none" class="line row" @click="love">
							<view class="thumb"><date-art name="hearts" /></view>
							<view class="fill strong">设置恋爱日期<view class="muted">自动计算周年和恋爱里程碑</view></view>
							<hako-icon name="next" :size="16" />
						</button>
						<button hover-class="none" class="line row" @click="sheet = 'add'">
							<view class="thumb"><date-art name="cake" /></view>
							<view class="fill strong">添加生日或纪念日<view class="muted">选择日期，设置自己的提醒</view></view>
							<hako-icon name="next" :size="16" />
						</button>
					</view>
					<button hover-class="none" v-if="data.archived.length" class="link center archived" @click="mode = 'archive'">已归档<hako-icon name="next" :size="14" :color="theme.accent" /></button>
				</template>
				<template v-else>
					<view v-if="home && lead" role="button" :aria-label="'查看' + lead.title" hover-class="none" @click="selected = lead.id">
						<date-banner :item="lead" :photo="photoPath(lead.coverImageId)">
							<button hover-class="none" class="row remind" @click.stop="shortcut">
								<view class="row">
									<hako-icon :name="lead.days === 0 ? 'edit' : 'bell'" color="#cf284f" :size="15" />
									{{ lead.days === 0 ? '记录这一天' : lead.dueAt ? describe(settings(lead)) + '提醒我' : '设置提醒' }}
									<hako-icon name="next" color="#cf284f" :size="13" />
								</view>
							</button>
						</date-banner>
					</view>
					<view v-if="home" class="between section">
						<text class="heading">接下来的日子</text>
						<button hover-class="none" class="muted touch row" @click="mode = 'archive'; filter = ''">已归档<hako-icon name="next" color="#68768b" :size="15" /></button>
					</view>
					<view v-if="options.length" class="row tabs">
						<button hover-class="none" v-for="tab in filters" :key="tab.label" class="fill center" :aria-selected="filter === tab.kind" @click="filter = tab.kind">
							<text :class="{ chosen: filter === tab.kind }">{{ tab.label }}</text>
						</button>
					</view>
					<view v-if="rows.length" class="panel day-list">
						<button v-for="item in rows" :key="item.id" class="line row" hover-class="none" @click="open(item)">
							<view class="thumb"><date-art :name="item.cover" :photo="photoPath(item.coverImageId)" /></view>
							<view class="fill">
								<view class="row day-title">
									<text class="ellipsis strong">{{ item.title }}</text>
									<hako-icon v-if="item.pinned && !item.archived" name="bookmark" :size="14" :color="theme.accent" />
								</view>
								<view class="row quiet">{{ format(item.eventDate, mode !== 'home') }} {{ weekday(item.eventDate) }}
									<hako-icon v-if="item.dueAt" name="bell" color="#657189" :size="14" />
								</view>
							</view>
							<text v-if="mode === 'archive'" class="chip chosen">恢复</text>
							<template v-else>
								<view class="row distance">
									<text v-if="!item.days" class="today">今天</text>
									<view v-else><text class="num">{{ Math.abs(item.days) }}</text> {{ item.days > 0 ? '天' : '天前' }}</view>
									<hako-icon name="next" color="#8490a5" :size="15" />
								</view>
							</template>
						</button>
					</view>
					<view v-else class="no-days" :class="{ roomy: !home && !options.length }">
						<view class="small-art"><date-art :name="options.length && filter ? choices[filter].cover : 'calendar'" /></view>
						<template v-if="options.length && filter">
							<view class="strong">这里还没有{{ names[filter] }}</view>
							<button class="link" hover-class="none" @click="filter = ''">查看全部</button>
						</template>
						<template v-else-if="home">
							<view class="strong">{{ lead ? '还有什么值得期待？' : '还没有接下来的日子' }}</view>
							<view class="muted">点击下方按钮，记下生日、纪念日或新的倒数计划。</view>
						</template>
						<template v-else>
							<view class="heading">{{ mode === 'archive' ? '还没有归档的日子' : '还没有过去的日子' }}</view>
							<view class="muted">{{ mode === 'archive' ? '归档后，日子会从首页移到这里，随时可以恢复。' : '不重复的日子过后，会留在这里。' }}</view>
							<button class="pill soft" hover-class="none" @click="goBack">回到纪念日</button>
						</template>
					</view>
					<view v-if="home" class="between">
						<button hover-class="none" v-if="!hasLove" class="link" @click="love">设置恋爱日期</button>
						<button hover-class="none" v-if="data.past.length" class="link row" @click="mode = 'past'; filter = ''">已过去的日子<hako-icon name="next" :size="14" :color="theme.accent" /></button>
					</view>
				</template>
			</view>
			<view v-if="home && data && !firstDay" class="footer save">
				<button hover-class="none" class="pill" @click="sheet = 'add'">
					<hako-icon name="add" color="#fff" :size="18" />添加日子
				</button>
			</view>
		</template>
		<hako-sheet v-if="sheet === 'add'" title="添加日子" @close="sheet = ''">
			<button hover-class="none" v-for="type in kinds" :key="type" class="line row" @click="editing = { kind: type }; sheet = ''">
				<view class="thumb"><date-art :name="choices[type].cover" /></view>
				<view class="fill strong">{{ names[type] }}<view class="muted">{{ choices[type].hint }}</view></view>
				<hako-icon name="next" :size="16" />
			</button>
		</hako-sheet>
		<hako-sheet v-if="sheet === 'love' && data" title="在一起的日子" @close="sheet = ''">
			<picker mode="date" start="1900-01-01" :end="data.today" :value="start" @change="start = $event.detail.value">
				<view class="field between">{{ format(start) }}<hako-icon name="calendar" :color="theme.accent" /></view>
			</picker>
			<view class="hint">同步至两个人的空间。改期后，双方需要重新订阅周年和里程碑提醒。</view>
			<button hover-class="none" class="pill submit" :disabled="busy || (hasLove && start === space.pair?.anniversary)" @click="applyLove">{{ hasLove && start === space.pair?.anniversary ? '当前已是此日期' : '保存日期' }}</button>
		</hako-sheet>
		<hako-sheet v-if="sheet === 'link' && current" title="关联旅行" @close="sheet = ''">
			<view v-if="!trips.length" class="no-days">
				<view class="small-art"><date-art name="case" /></view>
				<view class="heading">还没有双人行程</view>
				<view class="muted">新建双人行程，或把个人行程分享给另一半，再回来关联这个日子。</view>
				<button class="pill" hover-class="none" @click="newTrip">前往我的行程</button>
			</view>
			<view v-else class="field accent">仅可关联双人行程。行程改期不影响纪念日。</view>
			<scroll-view v-if="trips.length" scroll-y class="link-list">
				<button hover-class="none" v-for="trip in trips" :key="trip.id" class="line row" @click="tripId = trip.id">
					<view class="thumb"><date-art name="case" /></view>
					<view class="fill"><view class="ellipsis strong">{{ trip.title }}</view><text class="muted">{{ format(trip.startDate) }}</text></view>
					<hako-icon :name="tripId === trip.id ? 'checkCircle' : 'next'" :color="tripId === trip.id ? theme.accent : '#8995a9'" />
				</button>
			</scroll-view>
			<view class="between">
				<button hover-class="none" v-if="trips.length" class="link" @click="newTrip">＋ 新建行程</button>
				<button hover-class="none" v-if="current.tripId" class="link" @click="patch(current, { tripId: null })">解除关联</button>
			</view>
			<button hover-class="none" v-if="trips.length" class="pill submit" :disabled="!tripId || tripId === current.tripId || busy" @click="patch(current, { tripId })">{{ tripId && tripId === current.tripId ? '已关联此行程' : '确认关联' }}</button>
		</hako-sheet>
		<reminder-sheet v-if="sheet === 'reminder' && current" subscribe :title="current.title" :initial="settings(current)" :event-date="current.eventDate"
			@close="sheet = ''" @confirm="confirmReminder($event, true)" />
		<hako-subscription v-if="prompt" :state="prompt" @close="cancel" @confirm="confirm" />
		<hako-sheet v-if="action && target" :title="action.label + '这个日子？'" @close="sheet = ''">
			<view class="bell"><date-art :name="target.cover" :photo="photoPath(target.coverImageId)" /></view>
			<view class="notice"><view class="strong">{{ target.title }}</view>{{ action.text }}</view>
			<view v-if="sheet === 'restore' && target.days >= 0" class="between line">
				重新设置我的提醒<date-toggle label="重新设置我的提醒" :checked="restoreReminder" @toggle="restoreReminder = !restoreReminder" />
			</view>
			<view class="decisions">
				<button hover-class="none" class="pill cancel" @click="sheet = ''">取消</button>
				<button hover-class="none" class="pill" :class="{ destructive: sheet === 'remove' }" :disabled="busy" @click="applyAction">确认{{ action.label }}</button>
			</view>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { computed, ref, watch } from 'vue'
	import { onLoad, onShow } from '@dcloudio/uni-app'
	import { anniversary } from '@/api/couples'
	import { dateRecords, kinds, removeDate, saveReminder, upcomingDates, updateDate, type Change, type Day, type Kind, type Reminder } from './api'
	import { prepareSubscriptions, subscriptionTemplate } from '@/api/notifications'
	import { useSubscription } from '@/composables/useSubscription'
	import HakoSubscription from '@/components/hako-subscription/hako-subscription.vue'
	import { linkableTrips } from './api'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useAuthStore } from '@/stores/auth'
	import { useSpace } from '@/stores/space'
	import { account, back, kitchen, personal } from '@/utils/navigation'
	import DateArt from './date-art.vue'
	import DateBanner from './date-banner.vue'
	import DateEditor from './date-editor.vue'
	import DateToggle from './date-toggle.vue'
	import ReminderSheet from './reminder-sheet.vue'
	import { dateError, describe, format, names, photoPath, repeats, settings, weekday } from './format'

	const { theme } = useTheme()
	const space = useSpace()
	const auth = useAuthStore()
	const spaceId = computed(() => !space.demo && space.pair?.id || '')
	const data = ref<Awaited<ReturnType<typeof upcomingDates>>>()
	const mode = ref<'home' | 'archive' | 'past' | 'miles'>('home')
	const selected = ref('')
	const incoming = ref<{ dateId:string; spaceId:string }>()
	const editing = ref<{ row?: Day; kind: Kind }>()
	const filter = ref<Kind | ''>('')
	const filters = [{ label: '全部', kind: '' as const }, ...kinds.map(kind => ({ label: names[kind], kind }))]
	const choices = {
		anniversary: { cover: 'calendar', hint: '每年一起庆祝的日子' },
		birthday: { cover: 'cake', hint: '记住彼此的生日' },
		countdown: { cover: 'gift', hint: '演唱会、考试或其他计划' }
	} as const
	const lead = computed(() => data.value?.items[0])
	const hasLove = computed(() => data.value?.items.some(item => item.id === 'love'))
	const mile = computed(() => data.value?.milestones.find(d => d.enabled && d.days >= 0))
	const hasUpcomingMile = computed(() => data.value?.milestones.some(d => d.days >= 0))
	const nextMile = computed(() => mile.value?.title.replace('在一起', ''))
	const options = computed(() => {
		if (!data.value) return []
		return mode.value === 'archive' ? data.value.archived : mode.value === 'past' ? data.value.past : data.value.items.slice(1)
	})
	const rows = computed(() => options.value.filter(d => !filter.value || d.kind === filter.value))
	const current = computed(() => {
		if (!selected.value || !data.value) return
		return [...data.value.items, ...data.value.past, ...data.value.milestones].find(d => d.id === selected.value)
	})
	const home = computed(() => mode.value === 'home' && !current.value)
	const firstDay = computed(() => home.value && !lead.value && !data.value?.past.length)
	const heading = computed(() => current.value ? names[current.value.kind] + '详情' : ({
		home: '纪念日', archive: '已归档', past: '已过去的日子', miles: '恋爱里程碑'
	})[mode.value])
	const start = ref('')
	const sheet = ref('')
	const busy = ref(false)
	const error = ref('')
	const records = ref<Awaited<ReturnType<typeof dateRecords>>>([])
	const recordError = ref('')
	const trips = ref<Awaited<ReturnType<typeof linkableTrips>>>([])
	const tripId = ref('')
	const { prompt, requestSubscription, confirm, cancel } = useSubscription()
	const restoring = ref<Day>()
	const restoreReminder = ref(false)
	const actions = {
		restore: { label: '恢复', text: '恢复后会重新显示在两人的纪念日列表中。' },
		archive: { label: '归档', text: '归档后双方不再收到提醒，可在「已归档」中恢复。' },
		remove: { label: '删除', text: '双方都将看不到这个纪念日，已关联的行程和日常记录会保留。' }
	}
	const action = computed(() => sheet.value === 'archive' || sheet.value === 'remove' || sheet.value === 'restore' ? actions[sheet.value] : null)
	const target = computed(() => sheet.value === 'restore' ? restoring.value : editing.value?.row)
	const toast = (title: string) => uni.showToast({ title, icon: 'none' })
	let revision = 0

	async function reload() {
		const id = spaceId.value
		if (!id) return
		const run = ++revision
		try {
			const result = await upcomingDates(id)
			if (run !== revision || id !== spaceId.value) return
			data.value = result
			error.value = ''
			if (incoming.value) {
				const link = incoming.value
				incoming.value = undefined
				// Unlike custom UUIDs, love and mile-* are reused in every space.
				const sharedKey = link.dateId === 'love' || link.dateId.startsWith('mile-')
				if ((sharedKey || link.spaceId) && link.spaceId !== id) toast('这条提醒不属于当前空间')
				else selected.value = link.dateId
			}
			if (selected.value && !current.value) {
				selected.value = ''
				sheet.value = ''
				toast('这个日子已归档或移除')
			}
			return true
		} catch (e) {
			if (run === revision) error.value = dateError(e)
		}
	}
	function retry() {
		if (!spaceId.value) void space.refresh()
		else void reload()
	}
	async function readRecords() {
		const id = selected.value
		recordError.value = ''
		if (!id) return
		try {
			const entries = await dateRecords(spaceId.value, id)
			if (selected.value === id) records.value = entries
		} catch (e) {
			if (selected.value === id) recordError.value = dateError(e)
		}
	}
	watch(current, (row, previous) => {
		if (row?.id !== previous?.id) records.value = []
		if (row) void readRecords()
	})
	watch([mode, selected, editing], () => uni.pageScrollTo({ scrollTop: 0, duration: 0 }))
	watch(selected, cancel, { flush: 'sync' })
	watch(spaceId, (id, before) => {
		cancel()
		revision++
		data.value = undefined
		if (before) {
			selected.value = ''
			editing.value = undefined
			sheet.value = ''
			mode.value = 'home'
		}
		if (id) {
			void prepareSubscriptions()
			void reload()
		}
	})
	onLoad(query => {
		if (query?.dateId) incoming.value = { dateId:query.dateId,spaceId:query.spaceId || '' }
	})
	onShow(() => {
		if (!spaceId.value) return
		void prepareSubscriptions()
		if (!editing.value && !busy.value && !sheet.value) void reload()
	})
	function goBack() {
		if (selected.value) selected.value = ''
		else if (mode.value === 'miles') { mode.value = 'home'; selected.value = 'love' }
		else if (!home.value) { mode.value = 'home'; filter.value = '' }
		else back()
	}
	function open(item: Day) {
		if (!item.archived) {
			selected.value = item.id
			return
		}
		restoring.value = item
		restoreReminder.value = false
		sheet.value = 'restore'
	}
	function edit(row: Day) { editing.value = { row, kind: row.kind } }
	async function saved(id: string, reminder?: Reminder) {
		const created = !editing.value?.row
		editing.value = undefined
		if (created || mode.value === 'archive') mode.value = 'home'
		if (!await reload()) return
		selected.value = id
		if (reminder && current.value?.enabled) confirmReminder(reminder)
	}
	async function mutate(work: () => Promise<void>) {
		if (busy.value) return
		busy.value = true
		try {
			await work()
			sheet.value = ''
			return await reload()
		} catch (e) {
			toast(dateError(e))
		} finally {
			busy.value = false
		}
	}
	function patch(day: Day, fields: Change) {
		return mutate(async () => { await updateDate(spaceId.value, day, fields) })
	}
	function love() {
		start.value = current.value?.startDate || data.value?.today || ''
		sheet.value = 'love'
	}
	function applyLove() {
		const id = spaceId.value
		void mutate(async () => {
			const updated = await anniversary(id, start.value)
			if (spaceId.value === id) space.update(updated)
		})
	}
	async function applyAction() {
		const day = target.value
		if (!day) return
		const restore = sheet.value === 'restore'
		const done = await mutate(async () => {
			if (sheet.value === 'remove') await removeDate(spaceId.value, day)
			else await updateDate(spaceId.value, day, { archived: !restore })
			selected.value = ''
			editing.value = undefined
			if (!restore) mode.value = 'home'
		})
		if (done && restore && restoreReminder.value) {
			mode.value = 'home'
			selected.value = day.id
			sheet.value = 'reminder'
		}
	}
	async function link() {
		const day = current.value
		if (!day) return
		try {
			trips.value = await linkableTrips(spaceId.value)
			if (selected.value !== day.id) return
			tripId.value = day.tripId || ''
			sheet.value = 'link'
		} catch (e) { toast(dateError(e)) }
	}
	function newTrip() {
		sheet.value = ''
		uni.navigateTo({ url: '/subpackages/travel/index?tab=trips' })
	}
	function visitTrip() {
		uni.navigateTo({ url: '/subpackages/travel/index?tripId=' + current.value?.tripId })
	}
	function openMap() {
		const location = current.value?.location
		if (!location) return
		// #ifdef H5
		toast('请在微信小程序中查看地图位置')
		// #endif
		// #ifndef H5
		uni.openLocation({
			latitude: location.latitude, longitude: location.longitude,
			name: location.name, address: location.address || '',
			fail: () => toast('地图暂时不可用')
		})
		// #endif
	}
	function journal(record?: string, date?: string) {
		const day = current.value || lead.value
		if (day) kitchen('record','dateId=' + day.id + '&day=' + (date || day.eventDate) + (record ? '&record=' + record : ''))
	}
	function shortcut() {
		if (!lead.value) return
		if (lead.value.days === 0) return journal()
		selected.value = lead.value.id
		sheet.value = 'reminder'
	}
	async function confirmReminder(reminder: Reminder, fromTap = false) {
		const day = current.value
		if (!day || busy.value) return
		sheet.value = ''
		if (reminder.advance === null) {
			if (day.dueAt) void mutate(async () => { await saveReminder(spaceId.value, day, reminder) })
			return
		}
		const id = spaceId.value
		busy.value = true
		try {
			const allowed = await requestSubscription({
				template: () => subscriptionTemplate(day.kind), fromTap,
				subject: day.title, timing: describe(reminder) + ' · ' + reminder.time + '（北京时间）'
			})
			if (!allowed || spaceId.value !== id || current.value?.id !== day.id) return
			await saveReminder(id, day, reminder)
			if (spaceId.value !== id) return
			await reload()
			toast('已开启本次微信提醒')
		} catch (e) {
			toast(dateError(e))
		} finally {
			busy.value = false
		}
	}

	usePullRefresh(async () => {
		if (editing.value || busy.value || sheet.value) return
		await reload()
		if (selected.value) await readRecords()
	})
</script>

<style scoped>
	.dates { color: #161c30; background: var(--page-glow); }
	.dates .inset { padding: 14px 16px calc(100px + env(safe-area-inset-bottom)); }
	.dates .inset.compact { padding-bottom: calc(32px + env(safe-area-inset-bottom)); }
	.header { position: relative; }
	.dates .panel { padding: 0 16px; border-radius: 24px; box-shadow: 0 2px 5px #20335503, 0 6px 18px #20335507; }
	.dates .line { min-height: 56px; gap: 10px; border-bottom: 1px solid #edf1f7; font-size: 15px; }
	.dates .line:last-child { border-bottom: 0; }
	.milestone-item { width: 100%; }
	.milestone-link { gap: 8px; padding: 6px 0; }
	.milestone-label { gap: 8px; min-width: 0; }
	.milestone-tag {
		padding: 2px 8px; border-radius: 999px; background: #f1f4f9;
		color: #6b7890; font-size: 11px; font-weight: 500; line-height: 16px;
	}
	.milestone-date { gap: 4px; flex: none; }
	.link-list { max-height: 44vh; }
	.dates .thumb { width: 44px; height: 44px; flex-shrink: 0; margin: 15px 0; }
	.strong { font-weight: 600; font-size: 16px; }
	.dates .muted { margin-top: 3px; font-size: 13px; line-height: 1.5; color: #68758c; }
	.quiet { font-size: 14px; color: #50617d; text-align: right; }
	.place { padding: 9px 0; word-break: break-all; }
	.day-title { gap: 6px; }
	.day-title text { min-width: 0; }
	.row.quiet { margin-top: 4px; font-size: 13px; gap: 6px; color: #66748d; text-align: left; flex-wrap: wrap; }
	.distance { gap: 5px; white-space: nowrap; font-size: 14px; }
	.num { font-size: 23px; font-weight: 650; font-variant-numeric: tabular-nums; }
	.today { color: #dc3356; font-size: 16px; font-weight: 600; }
	.dates .section { min-height: 46px; padding: 0 2px; margin-top: 10px; line-height: 46px; }
	.dates .heading { font-weight: 650; font-size: 18px; }
	.dates .section .muted { margin-top: 0; gap: 3px; }
	.dates .tabs { gap: 6px; margin-bottom: 8px; }
	.dates .tabs button { height: 44px; text-align: center; font-size: 14px; color: #415070; }
	.tabs text { display: block; width: 100%; line-height: 35px; border-radius: 20px; transition: background-color 180ms ease, color 180ms ease; }
	.dates .tabs .chosen { color: var(--accent); background: var(--tint); font-weight: 650; }
	.dates button.remind { min-height: 44px; margin: 7px 0 -5px; }
	.remind .row { background: #ffffffea; padding: 0 10px; min-height: 32px; border-radius: 20px; color: #cf284f; font-size: 13px; gap: 4px; }
	.no-days { text-align: center; padding: 12px 12px 16px; }
	.no-days .small-art { width: 88px; height: 88px; margin: 0 auto 10px; }
	.no-days .pill { width: 154px; gap: 5px; height: 44px; margin: 16px auto 0; font-size: 15px; }
	.no-days .link { margin: 4px auto 0; }
	.no-days.roomy { padding-top: min(12vh,100px); }
	.roomy .small-art { width: 132px; height: 132px; margin-bottom: 18px; }
	.roomy .muted { margin: 8px auto 22px; max-width: 252px; font-size: 14px; }
	.dates .details { margin-top: 14px; }
	.dates .trip { width: 100%; min-height: 60px; gap: 10px; }
	.journal .line { min-height: 72px; }
	.tool { width: 34px; height: 34px; flex: none; border-radius: 50%; background: var(--tint); }
	.dates .hint { font-size: 13px; color: #65748f; margin: 10px 4px; line-height: 1.6; }
	.welcome { text-align: center; margin: min(8vh,72px) 0 28px; }
	.welcome .heading { font-size: 21px; margin: 8px 0 5px; }
	.welcome .muted { font-size: 14px; overflow-wrap: anywhere; }
	.welcome .pill { margin: 26px auto 0; width: 200px; }
	.guest { margin-top: min(13vh,125px); }
	.illustration { height: min(18vh,135px); width: min(18vh,135px); margin: auto; }
	.dates .archived { margin: 12px auto 0; gap: 3px; }
	.dates .notice { overflow-wrap: anywhere; font-size: 14px; line-height: 1.65; }
	.notice .strong { color: #181827; margin-bottom: 4px; word-break: break-all; }
	.dates .submit { margin-top: 24px; }
	.dates .save { padding-bottom: max(18px,env(safe-area-inset-bottom)); }
	.dates .save .pill { width: 100%; }
	.dates .save.actions .pill { width: auto; flex: 1; }
	@media (max-width: 360px) {
		.dates .line { gap: 7px; }
		.dates .thumb { width: 40px; height: 40px; }
		.dates .day-list { padding: 0 12px; }
		.dates .strong { font-size: 15px; }
		.num { font-size: 20px; }
		.dates .save .pill { font-size: 15px; }
		.remind .row { gap: 2px; padding: 0 7px; }
	}
</style>
