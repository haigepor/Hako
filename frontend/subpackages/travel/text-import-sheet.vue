<template>
	<hako-sheet travel :title="parsing ? '整理攻略' : matches.length ? '核对地点' : '导入攻略'" @close="emit('close')">
		<view class="travel importer">
			<view v-if="shared && !parsing" class="hint">导入双人行程后，站点和备注对另一半可见。</view>
			<view v-if="parsing" class="progress-panel">
				<view class="strong">{{ statusText }}</view>
				<view v-if="total" class="meter"><view :style="{ width: checked / total * 100 + '%' }" /></view>
				<view class="hint">确认地点前不会修改行程。</view>
			</view>
			<template v-else-if="!matches.length">
				<view class="hint tip">
					{{ auth.signedIn ? '攻略文字和城市将发送给云端模型，' : '本机按天提取地名，' }}由腾讯地图在{{ region || '全国' }}查找地点。请先移除姓名、电话等个人信息。
				</view>
				<view class="textarea-wrap">
					<textarea
						v-model="rawText"
						@input="matches = []; errorMsg = ''"
						class="raw-input"
						maxlength="2400"
						:disabled="parsing"
						placeholder="第 1 天：故宫博物院 → 景山公园&#10;第 2 天：颐和园 → 圆明园"
					/>
					<view class="between input-foot">
						<text class="hint">{{ rawText.length }}/2400</text>
						<button v-if="rawText" hover-class="none" class="hint small" :disabled="parsing" @click="resetAll">清空</button>
					</view>
				</view>

				<button hover-class="none" class="pill parse-btn" :disabled="parsing || !rawText.trim()" @click="parseText">
					<hako-icon name="glints" :size="17" color="#ffffff" />
					{{ parsing ? statusText : '识别地点' }}
				</button>

			</template>
			<view v-if="errorMsg" class="hint error-line">{{ errorMsg }}</view>

			<template v-if="matches.length && !parsing">
				<view class="between">
					<text class="engine-badge" :class="{ ai: isAi }">{{ source }}</text>
					<button class="accent touch small" hover-class="none" @click="matches = []; errorMsg = ''">查看原文</button>
				</view>
				<view v-if="multipleCities" class="city-warning">有跨城结果，请核对地址后再勾选。</view>
				<view class="between">
					<text class="hint">{{ groups.length }} 天 · 匹配 {{ matches.length }} / {{ total }} 站</text>
					<button hover-class="none" class="accent small touch" @click="toggleAll">{{ selectedIds.size === matches.length ? '取消全选' : '全选' }}</button>
				</view>
				<scroll-view scroll-y class="match-list">
					<view v-for="group in groups" :key="group.day">
						<view class="day-group">第 {{ group.day + 1 }} 天 · 已选 {{ group.count }} / {{ group.rows.length }} 站</view>
						<button
							v-for="item in group.rows"
							:key="item.key"
							hover-class="none"
							class="between match-row"
							@click="toggleSelect(item.key)"
						>
							<view class="center check-box" :class="{ on: selectedIds.has(item.key) }">
								<hako-icon v-if="selectedIds.has(item.key)" name="check" :size="13" color="#ffffff" />
							</view>
							<view class="grow match-copy">
								<view class="row match-title-row">
									<text class="strong ellipsis">{{ item.poi.name }}</text>
									<text class="stay-tag">{{ stay(item.minutes) }}</text>
								</view>
								<view v-if="item.note" class="note-line ellipsis">{{ item.note }}</view>
								<view class="hint ellipsis">{{ item.poi.address || item.poi.district || region }}</view>
							</view>
						</button>
					</view>
				</scroll-view>
				<button hover-class="none" class="pill confirm-btn sheet-submit" :disabled="!selectedIds.size" @click="confirmImport">
					{{ confirmText }} · 已选 {{ selectedIds.size }} 站
				</button>
			</template>
		</view>
	</hako-sheet>
</template>

<script setup lang="ts">
	import { computed, onUnmounted, ref, type PropType } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useAuthStore } from '@/stores/auth'
	import { parseGuide, type Place, type Point, type Stop } from './api'
	import { formatQQMapError, serviceUnavailable, isQQMapSupported, mapUnavailableReason, suggestPlaces, type PoiPlace } from './qqmap'
	import { placeKey, stay } from './guide'

	export interface ImportedStop extends Stop {
		day: number
	}

	const props = defineProps({
		region: { type: String, default: '' },
		center: { type: Object as PropType<Point | null>, default: null },
		shared: Boolean,
		confirmText: { type: String, default: '加入行程' }
	})

	const emit = defineEmits<{
		close: []
		import: [places: Place[], richStops: ImportedStop[]]
	}>()

	const auth = useAuthStore()
	const rawText = ref('')
	const parsing = ref(false)
	const statusText = ref('正在解析攻略…')
	const source = ref('')
	const isAi = ref(false)
	const total = ref(0)
	const checked = ref(0)
	const errorMsg = ref('')
	const matches = ref<Array<{ key: string; query: string; day: number; minutes: number; note: string; poi: PoiPlace }>>([])
	const selectedIds = ref<Set<string>>(new Set())

	const multipleCities = computed(() => new Set([props.region, ...matches.value.map(m => m.poi.city)].filter(Boolean).map(c => c?.replace(/市$/, ''))).size > 1)
	const groups = computed(() => {
		const days = [...new Set(matches.value.map(m => m.day))].sort((a, b) => a - b)
		return days.map(day => {
			const rows = matches.value.filter(m => m.day === day)
			return { day, rows, count: rows.filter(m => selectedIds.value.has(m.key)).length }
		})
	})

	const STOP_WORDS = /^(?:day\s*\d+|d\d+|第[一二三四五六七八九十0-9]+[天日站]|上午|中午|下午|傍晚|晚上|夜间|清晨|早饭|午饭|晚饭|早餐|午餐|晚餐|宵夜|出发|返回|酒店|民宿|交通|攻略|打卡|必去|推荐|拍照|休息|自由活动|路线|行程)$/i

	function extractLocal(text: string): Array<{ name: string; day: number; minutes: number; note: string }> {
		const lines = text.replace(/\r/g, '').split('\n')
		let currentDay = 0
		const seen = new Set<string>()
		const result: Array<{ name: string; day: number; minutes: number; note: string }> = []
		for (const rawLine of lines) {
			const line = rawLine.trim()
			if (!line) continue
			const dayMatch = line.match(/^(?:day\s*|d|第\s*)([0-9一二三四五六七八九十]+)\s*(?:天|日)?/i)
			if (dayMatch) {
				const cnMap: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
				const num = cnMap[dayMatch[1]] ?? Number(dayMatch[1])
				if (Number.isInteger(num) && num >= 1 && num <= 30) currentDay = num - 1
			}
			const cleaned = line
				.replace(/https?:\/\/\S+/g, ' ')
				.replace(/[#【】\[\]()（）「」『』《》""''*•·]/g, ' ')
				.replace(/^(?:day\s*|d|第\s*)[0-9一二三四五六七八九十]+\s*(?:天|日)?\s*[:：\-—]?/i, '')
				.replace(/\b\d{1,2}[:：]\d{2}(?:\s*[-~～至到]\s*\d{1,2}[:：]\d{2})?/g, ' ')
				.replace(/^\s*\d+[.、)）]\s*/, '')
			for (const part of cleaned.split(/[→➜➔➡>—–~～、，,；;+|/]+/)) {
				const name = part
					.replace(/^(?:先去|再去|然后去|接着去|打卡|逛逛|游览|前往|到达|住|吃|去|到|看|逛)\s*/g, '')
					.replace(/(?:拍照|打卡|逛吃|吃午饭|吃晚饭|看日落|看夜景|约\d+小时|停留\d+分钟)$/g, '')
					.trim()
				if (name.length < 2 || name.length > 26 || STOP_WORDS.test(name) || /^\d+$/.test(name)) continue
				const key = currentDay + name.toLowerCase()
				if (seen.has(key)) continue
				seen.add(key)
				result.push({ name, day: currentDay, minutes: 60, note: '' })
				if (result.length >= 18) return result
			}
		}
		return result
	}

	function sleep(ms: number) {
		return new Promise<void>(resolve => setTimeout(resolve, ms))
	}

	function resetAll() {
		rawText.value = ''
		matches.value = []
		selectedIds.value = new Set()
		errorMsg.value = ''
	}

	let closed = false
	onUnmounted(() => { closed = true })

	async function parseText() {
		if (parsing.value || !rawText.value.trim()) return
		if (!isQQMapSupported) {
			errorMsg.value = mapUnavailableReason
			return
		}
		parsing.value = true
		errorMsg.value = ''
		matches.value = []
		selectedIds.value = new Set()
		source.value = '本机提取'
		isAi.value = false
		total.value = checked.value = 0
		statusText.value = '正在解析攻略…'

		let candidates: Array<{ name: string; day: number; minutes: number; note: string }> = []
		try {
			if (auth.signedIn) {
				try {
					const parsed = await parseGuide(rawText.value.trim(), props.region || undefined)
					candidates = parsed.spots
					isAi.value = parsed.byAi
					source.value = !parsed.byAi ? '服务端规则提取'
						: parsed.cloudModel === 'hy4-flash' ? '混元 · HY4 Flash'
						: parsed.cloudModel === 'hy4' ? '混元 · HY4'
						: parsed.provider === 'mimo' ? 'MiMo · 备用模型' : '云端 AI · 未注明模型'
				} catch {
					source.value = '云端不可用 · 本机提取'
					candidates = extractLocal(rawText.value)
				}
			} else {
				candidates = extractLocal(rawText.value)
			}

			total.value = candidates.length
			if (!candidates.length) {
				errorMsg.value = '没有提取到有效地点词，建议粘贴包含具体景点、餐厅或地标的路线文字'
				return
			}

			const seen = new Set<string>()
			const found: Array<{ key: string; query: string; day: number; minutes: number; note: string; poi: PoiPlace }> = []
			for (let i = 0; i < candidates.length; i++) {
				checked.value = i
				statusText.value = `核对地点 (${i + 1}/${candidates.length})…`
				if (i > 0) await sleep(190)
				if (closed) return
				const cand = candidates[i]
				try {
					const list = await suggestPlaces(cand.name, {
						region: props.region || undefined,
						location: props.center || undefined,
						pageSize: 3
					})
					const best = list[0]
					if (best) {
						const key = cand.day + ':' + placeKey(best)
						if (!seen.has(key)) {
							seen.add(key)
							found.push({
								key,
								query: cand.name,
								day: cand.day,
								minutes: cand.minutes,
								note: cand.note,
								poi: best
							})
						}
					}
				} catch (err) {
					if (serviceUnavailable(err)) {
						errorMsg.value = formatQQMapError(err)
						break
					}
					if (found.length === 0 && i === candidates.length - 1) {
						errorMsg.value = formatQQMapError(err)
					}
				}
			}
			matches.value = found
			const city = props.region.replace(/市$/, '')
			const safe = multipleCities.value ? found.filter(item => city && item.poi.city?.replace(/市$/, '') === city) : found
			selectedIds.value = new Set(safe.map(f => f.key))
			if (!found.length && !errorMsg.value) {
				errorMsg.value = '未在腾讯地图中匹配到这些地点，试试补充更准确的地名或切换城市'
			}
		} finally {
			parsing.value = false
		}
	}

	function toggleSelect(id: string) {
		const next = new Set(selectedIds.value)
		if (next.has(id)) next.delete(id)
		else next.add(id)
		selectedIds.value = next
	}

	function toggleAll() {
		if (selectedIds.value.size === matches.value.length) selectedIds.value = new Set()
		else selectedIds.value = new Set(matches.value.map(m => m.key))
	}

	function confirmImport() {
		const picked = matches.value.filter(m => selectedIds.value.has(m.key))
		if (!picked.length) return
		const places: Place[] = picked.map(({ poi }) => ({
			name: poi.name,
			address: poi.address,
			latitude: poi.latitude,
			longitude: poi.longitude
		}))
		const richStops: ImportedStop[] = picked.map((item, idx) => ({
			day: item.day,
			place: places[idx],
			minutes: item.minutes,
			at: '',
			note: item.note
		}))
		emit('import', places, richStops)
	}
</script>

<style scoped>
	@import './travel.css';
	.importer { display: flex; flex-direction: column; gap: 8px; }
	.tip { font-size: 12.5px; line-height: 1.55; }
	.textarea-wrap { background: #f4f4f5; border-radius: 18px; padding: 12px 14px; }
	.raw-input { width: 100%; height: 158px; font-size: 14px; line-height: 1.6; color: #18181b; }
	.input-foot { margin-top: 6px; font-size: 12px; }
	.parse-btn, .confirm-btn { width: 100%; }
	.error-line { color: #e11d48; font-size: 12.5px; }
	.city-warning { color: #9a3412; font-size: 13px; }
	.result-head { padding: 2px 2px 0; }
	.result-meta { gap: 6px; }
	.engine-badge {
		font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px;
		background: #f4f4f5; color: #52525b;
	}
	.engine-badge.ai { background: var(--tint); color: var(--accent); }
	.match-list { max-height: 46vh; background: #ffffff; }
	.match-row {
		width: 100%; text-align: left; padding: 12px 0; gap: 10px;
		border-bottom: 1px solid #f4f4f5; box-sizing: border-box;
	}
	.match-row:last-child { border-bottom: none; }
	.check-box {
		width: 21px; height: 21px; border-radius: 7px; flex: none;
		border: 1.5px solid #d4d4d8; background: #ffffff; box-sizing: border-box;
	}
	.check-box.on { background: var(--accent); border-color: var(--accent); }
	.match-copy { min-width: 0; }
	.match-title-row { gap: 6px; margin-bottom: 2px; }
	.day-badge {
		flex: none; font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 6px;
		background: var(--tint); color: var(--accent);
	}
	.stay-tag {
		flex: none; font-size: 11px; color: #71717a; background: #f4f4f5; padding: 1px 6px; border-radius: 8px;
	}
	.note-line { font-size: 12px; color: var(--accent); margin-bottom: 2px; }
	.ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.day-group { color: #52525b; font-size: 13px; margin: 14px 0 4px; font-weight: 600; }
	.progress-panel { padding: 20px 0 30px; }
	.progress-panel .hint { margin-top: 12px; }
	.meter { margin: 14px 0; height: 6px; border-radius: 8px; background: #f4f4f5; overflow: hidden; }
	.meter view { height: 100%; background: var(--accent); }
	.city-warning { padding: 12px; background: #fff7ed; border-radius: 14px; }
</style>
