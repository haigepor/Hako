<template>
	<view class="life editor" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<hako-header :title="(row ? '编辑' : '新增') + names[draft.kind]" intercept @back="leave" />
		<view class="inset">
			<date-banner :item="preview" :photo="photo" compact />
			<view class="panel">
				<template v-if="!automatic">
					<label class="between line" :class="{ invalid: titleError }">名称
						<input class="fill" v-model="draft.title" maxlength="40" :placeholder="titleError ? '请填写名称' : suggestions[draft.kind]"
							:placeholder-style="titleError ? 'color:#d03048' : 'color:#8a93a4'" @blur="touched = true" />
						<hako-icon v-if="titleError" name="edit" :size="16" color="#d03048" />
					</label>
					<view class="between line">类型
						<view class="row segmented" role="tablist">
							<button hover-class="none" v-for="type in kinds" :key="type" :aria-selected="draft.kind === type" :class="{ on: draft.kind === type }" @click="selectKind(type)">{{ names[type] }}</button>
						</view>
					</view>
					<picker mode="date" start="1900-01-01" end="2199-12-31" :value="draft.startDate" @change="draft.startDate = $event.detail.value">
						<view class="between line">{{ draft.kind === 'countdown' ? '目标日期' : draft.kind === 'birthday' ? '出生日期' : '起始日期' }}
							<view class="quiet fill">{{ format(draft.startDate) }}</view><hako-icon name="next" :size="15" color="#8591a7" />
						</view>
					</picker>
					<button hover-class="none" class="between line" @click="sheet = 'repeat'">重复<text class="quiet fill">{{ repeats[draft.cadence] }}</text><hako-icon name="next" :size="15" color="#8591a7" /></button>
				</template>
				<view v-else class="between line">日期<text class="quiet">{{ format(draft.startDate) }}</text></view>
			</view>
			<view class="panel">
				<button hover-class="none" class="between line" @click="sheet = 'cover'">封面
					<view class="row quiet"><view class="small"><date-art :name="draft.cover" :photo="photo" /></view>{{ photo ? '照片' : art[draft.cover] }}<hako-icon name="next" :size="15" color="#8591a7" /></view>
				</button>
				<view class="row line">
					<button hover-class="none" class="between touch fill place" @click="choosePlace">地点
						<text class="quiet fill">{{ draft.location?.name || '地图选点' }}</text>
						<hako-icon :name="draft.location ? 'next' : 'pin'" :size="draft.location ? 15 : 17" color="#8591a7" />
					</button>
					<button hover-class="none" v-if="draft.location" aria-label="移除地点" class="touch center clear" @click="draft.location = null"><hako-icon name="x" :size="16" color="#67768b" /></button>
				</view>
				<button hover-class="none" v-if="preview.days >= 0 && row?.enabled !== false" class="between line" @click="sheet = 'reminder'">
					提醒我<text class="quiet fill">{{ describe(reminder) }}{{ reminder.advance !== null ? ' · ' + reminder.time : '' }}</text><hako-icon name="next" :size="15" color="#8591a7" />
				</button>
				<view v-if="preview.days >= 0 && row?.enabled !== false" class="between line">置顶<date-toggle label="置顶" :checked="draft.pinned" @toggle="draft.pinned = !draft.pinned" /></view>
			</view>
			<view class="hint">{{ resets ? '类型、日期或重复规则修改后，双方需要重新订阅提醒。' : '日期与地点两人共享，提醒只发给自己。' }}</view>
			<view v-if="row && !automatic" class="panel">
				<button hover-class="none" class="row line" @click="emit('archive')"><hako-icon name="history" />归档</button>
				<button hover-class="none" class="row line red" @click="emit('remove')"><hako-icon name="trash" color="#ee414e" />删除</button>
			</view>
		</view>
		<view class="footer save">
			<button hover-class="none" class="pill" :disabled="busy || !draft.title.trim()" @click="save">{{ busy ? '保存中…' : row ? '保存修改' : '保存' + names[draft.kind] }}</button>
		</view>
		<hako-sheet v-if="sheet === 'repeat'" title="重复设置" @close="sheet = ''">
			<button hover-class="none" v-for="key in cadences" :key="key" class="between line" :aria-selected="draft.cadence === key" @click="draft.cadence = key; sheet = ''">
				{{ repeats[key] }}<hako-icon v-if="draft.cadence === key" name="checkCircle" :color="theme.accent" />
			</button>
			<view class="hint">{{ preview.days < 0 ? '这个日子已过去' : '下次：' + format(preview.eventDate) }}</view>
		</hako-sheet>
		<hako-sheet v-if="sheet === 'cover'" title="选择封面" @close="sheet = ''">
			<view class="grid-art">
				<button v-for="key in covers" :key="key" :aria-label="art[key]" :aria-selected="!photo && draft.cover === key" :class="{ picked: !photo && draft.cover === key }" hover-class="none" @click="cover(key)">
					<view class="picture"><date-art :name="key" /></view>
					<view v-if="!photo && draft.cover === key" class="mark"><hako-icon name="checkCircle" :color="theme.accent" /></view>
				</button>
				<button class="center album" :class="{ picked: !!photo }" hover-class="none" @click="upload">
					<view v-if="photo" class="small"><date-art :name="draft.cover" :photo="photo" /></view>
					<hako-icon v-else name="photo" :color="theme.accent" />
					{{ photo ? '更换照片' : '从相册上传' }}
				</button>
			</view>
		</hako-sheet>
		<reminder-sheet v-if="sheet === 'reminder'" :title="preview.title" :initial="reminder" :event-date="preview.eventDate"
			@close="sheet = ''" @confirm="chosen = $event; sheet = ''" />
		<hako-sheet v-if="sheet === 'discard'" title="放弃修改？" @close="sheet = ''">
			<view class="picture"><date-art :name="draft.cover" :photo="photo" /></view>
			<view class="notice">本次修改还未保存。</view>
			<view class="decisions">
				<button hover-class="none" class="pill cancel" @click="emit('close')">放弃修改</button>
				<button hover-class="none" class="pill" @click="sheet = ''">继续编辑</button>
			</view>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, watch, type PropType } from 'vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { choosePhoto } from '@/utils/navigation'
	import { imageBatch } from '@/api/images'
	import { cadences, covers, createDate, kinds, updateDate, type Cover, type Day, type Fields, type Kind, type Reminder } from './api'
	import DateArt from './date-art.vue'
	import DateBanner from './date-banner.vue'
	import DateToggle from './date-toggle.vue'
	import ReminderSheet from './reminder-sheet.vue'
	import { art, dateError, describe, format, names, photoPath, repeats, settings } from './format'

	const props = defineProps({
		space: { type: String, required: true },
		today: { type: String, required: true },
		row: Object as PropType<Day>,
		kind: { type: String as PropType<Kind>, required: true }
	})
	const emit = defineEmits<{ close: []; saved: [id: string, reminder?: Reminder]; archive: []; remove: [] }>()
	const { theme } = useTheme()
	const sheet = ref('')
	const busy = ref(false)
	const row = props.row
	const automatic = row?.id === 'love' || row?.id.startsWith('mile-')
	const defaults = { anniversary: 'calendar', birthday: 'cake', countdown: 'gift' } as const
	const suggestions = { anniversary: '例如：第一次见面', birthday: '例如：你的生日', countdown: '例如：海边音乐会' }
	const touched = ref(false)
	const draft = ref<Fields>({
		title: row?.title || '', startDate: row?.startDate || props.today, kind: props.kind,
		cadence: row?.cadence || (props.kind === 'countdown' ? 'once' : 'yearly'),
		cover: row?.cover || defaults[props.kind], coverImageId: row?.coverImageId || null,
		location: row?.location || null, pinned: row?.pinned || false
	})
	const photo = ref(photoPath(draft.value.coverImageId))
	const titleError = computed(() => touched.value && !draft.value.title.trim())
	const chosen = ref<Reminder>()
	const initial = JSON.stringify(draft.value)
	const resets = computed(() => row && (draft.value.kind !== row.kind ||
		draft.value.startDate !== row.startDate || draft.value.cadence !== row.cadence))
	const reminder = computed(() => chosen.value ?? (row && !resets.value ? settings(row) : { advance: null, time: '09:00' }))
	const preview = computed(() => {
		const { startDate, cadence, title, kind, cover } = draft.value
		let eventDate = startDate
		if (cadence !== 'once' && startDate < props.today) {
			const [year, current] = props.today.split('-').map(Number)
			const [, month, target] = startDate.split('-').map(Number)
			const monthly = cadence === 'monthly'
			for (let i = 0; i <= 1; i++) {
				const y = monthly ? year : year + i
				const m = monthly ? current + i : month
				const day = Math.min(target, new Date(Date.UTC(y,m,0)).getUTCDate())
				eventDate = new Date(Date.UTC(y,m - 1,day)).toISOString().slice(0,10)
				if (eventDate >= props.today) break
			}
		}
		return { title: title.trim() || names[kind], cover, eventDate, days: (Date.parse(eventDate) - Date.parse(props.today)) / 86400000 }
	})
	watch(() => preview.value.eventDate, () => {
		if (!chosen.value || chosen.value.advance === null) return
		const day = new Date(Date.parse(preview.value.eventDate) - chosen.value.advance * 86400000).toISOString().slice(0, 10)
		if (preview.value.days < 0 || Date.parse(day + 'T' + chosen.value.time + ':00+08:00') <= Date.now()) {
			chosen.value = undefined
		}
	})

	function leave() {
		if (busy.value) return
		if (chosen.value || initial !== JSON.stringify(draft.value) || photo.value !== photoPath(row?.coverImageId || null)) sheet.value = 'discard'
		else emit('close')
	}
	function selectKind(kind: Kind) {
		if (kind === draft.value.kind) return
		if (!photo.value && draft.value.cover === defaults[draft.value.kind]) draft.value.cover = defaults[kind]
		draft.value.kind = kind
		draft.value.cadence = kind === 'countdown' ? 'once' : 'yearly'
	}
	function cover(key: Cover) {
		draft.value.cover = key
		photo.value = ''
		sheet.value = ''
	}
	function upload() {
		choosePhoto(path => {
			photo.value = path
			sheet.value = ''
		})
	}
	function choosePlace() {
		// #ifdef H5
		uni.showToast({ title: '地图选点请在微信小程序中使用', icon: 'none' })
		// #endif
		// #ifndef H5
		const current = draft.value.location
		uni.chooseLocation({
			...(current ? { latitude: current.latitude, longitude: current.longitude } : {}),
			success({ name, address, latitude, longitude }) {
				if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return
				draft.value.location = { name: (name || address || '地图选点').trim(), address: (address || '').trim(), latitude, longitude }
			},
			fail(err) {
				const msg = String(err?.errMsg || '')
				if (msg.includes('cancel')) return
				if (/auth deny|authorize:fail|permission/i.test(msg)) {
					uni.showModal({
						title: '需要位置权限',
						content: '开启位置权限后，就能在微信地图中精准选点。',
						confirmText: '去设置',
						success(res) {
							if (!res.confirm) return
							uni.openSetting({
								success({ authSetting }) {
									if (authSetting['scope.userLocation']) choosePlace()
								}
							})
						}
					})
					return
				}
				uni.showToast({ title: '地图选点暂时不可用，请稍后重试', icon: 'none' })
			}
		})
		// #endif
	}
	const uploadImage = imageBatch()
	async function save() {
		if (busy.value || !draft.value.title.trim()) return
		busy.value = true
		try {
			const coverImageId = photo.value ? await uploadImage(photo.value, 'date', props.space) : null
			const fields = { ...draft.value, coverImageId }
			const { cover, location, pinned } = fields
			const result = row ? await updateDate(props.space, row, automatic ? { cover, coverImageId, location, pinned } : fields)
				: await createDate(props.space, fields)
			emit('saved', result.id, result.days < 0 ? undefined : chosen.value)
		} catch (error) {
			busy.value = false
			uni.showToast({ title: dateError(error), icon: 'none' })
		}
	}
</script>

<style scoped>
	.editor { background: var(--page-glow); }
	.editor .inset { padding: 14px 16px calc(104px + env(safe-area-inset-bottom)); }
	.editor .panel { margin-top: 14px; padding: 0 16px; border-radius: 24px; }
	.line { min-height: 56px; gap: 8px; border-bottom: 1px solid var(--line); }
	.panel > .line:last-child, .panel > :last-child > .line { border-bottom: none; }
	.quiet, input { font-size: 14px; color: #485a77; text-align: right; }
	.row.quiet, .place { gap: 8px; }
	.line input { height: 44px; font-size: 15px; color: #1a253a; }
	.invalid { border-color: #f6a8b4; }
	.segmented {
		display: inline-flex; align-items: center; gap: 2px;
		padding: 3px; border-radius: 14px; background: #eef1f6;
	}
	.segmented button {
		display: inline-flex; align-items: center; justify-content: center;
		min-width: 60px; height: 36px; padding: 0 12px;
		border: 0; border-radius: 11px;
		color: #526078; font-size: 14px; font-weight: 500; line-height: 1; white-space: nowrap;
		transition: background-color 180ms ease, color 180ms ease, box-shadow 180ms ease;
	}
	.segmented button.on {
		color: var(--accent); font-weight: 650; background: #ffffff;
		box-shadow: 0 1px 4px rgba(17, 30, 60, 0.08);
	}
	.place text { word-break: break-all; padding: 10px 0; line-height: 1.5; }
	.editor .clear { margin-left: -6px; margin-right: -10px; }
	.small { width: 34px; height: 34px; }
	.hint { margin: 10px 4px; color: #61708c; font-size: 13px; line-height: 1.65; }
	.editor .save { padding: 12px 16px max(18px,env(safe-area-inset-bottom)); }
	.line.red { color: #ee414e; }
	.grid-art { display: flex; flex-wrap: wrap; gap: 8px; }
	.grid-art button { position: relative; width: calc((100% - 16px) / 3); border-radius: 16px; background: #f4f4f6; border: 2px solid transparent; transition: border-color 160ms ease, background-color 160ms ease; }
	.grid-art button.picked { border-color: var(--accent); background: var(--tint); }
	.grid-art button.album { width: calc((200% - 8px) / 3); color: var(--accent); font-size: 15px; gap: 8px; }
	.picture { width: min(22vw,86px); height: min(22vw,86px); margin: 3px auto; }
	.mark { position: absolute; right: 5px; top: 6px; }
	@media (max-width: 360px) {
		.segmented button { font-size: 13px; min-width: 52px; padding: 0 9px; }
		.editor .panel { padding: 0 14px; }
	}
</style>
