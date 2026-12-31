<template>
	<view class="picker" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view class="row search-bar">
			<hako-icon name="search" :size="17" color="#71717a" />
			<input
				v-model="keyword"
				class="grow search-input"
				maxlength="40"
				confirm-type="search"
				:placeholder="placeholder"
				@confirm="runSearch(true)"
			/>
			<button v-if="keyword" hover-class="none" class="center clear-btn" aria-label="清空搜索" @click="clear">
				<hako-icon name="x" :size="15" color="#71717a" />
			</button>
		</view>

		<scroll-view v-if="categories.length" scroll-x :show-scrollbar="false" class="category-rail">
			<view class="row category-row">
				<button
					v-for="cat in categories"
					:key="cat.keyword"
					hover-class="none"
					class="center cat-chip"
					:class="{ active: activeCategory === cat.keyword }"
					@click="pickCategory(cat.keyword)"
				>
					{{ cat.label }}
				</button>
				<!-- #ifndef H5 -->
				<button hover-class="none" class="center cat-chip wx-chip" @click="openWxChooser">
					<hako-icon name="pin" :size="13" :color="theme.accent" />微信选点
				</button>
				<!-- #endif -->
			</view>
		</scroll-view>

		<view v-if="!isQQMapSupported" class="hint fallback-tip">
			{{ mapUnavailableReason }}
		</view>

		<view v-else-if="loading" class="center status-box">
			<text class="hint">正在查找地点…</text>
		</view>

		<view v-else-if="errorMsg" class="center status-box error-box">
			<text class="hint">{{ errorMsg }}</text>
			<button hover-class="none" class="accent small retry-btn" @click="runSearch(true)">重试</button>
		</view>

		<scroll-view v-else-if="results.length" scroll-y class="result-list" :style="{ maxHeight: listHeight }">
			<button
				v-for="item in results"
				:key="item.id"
				hover-class="none"
				class="between result-row"
				@click="selectPoi(item)"
			>
				<view class="center poi-badge">
					<hako-icon name="pin" :size="16" :color="theme.accent" />
				</view>
				<view class="grow poi-copy">
					<view class="row poi-head">
						<text class="strong ellipsis">{{ item.name }}</text>
						<text v-if="item.category" class="poi-tag">{{ shortCategory(item.category) }}</text>
					</view>
					<view class="hint ellipsis">
						{{ item.address || [item.city, item.district].filter(Boolean).join(' ') || '查看位置详情' }}
					</view>
				</view>
				<view class="poi-right">
					<text v-if="distanceLabel(item)" class="dist">{{ distanceLabel(item) }}</text>
					<text class="action-pill">{{ actionText }}</text>
				</view>
			</button>
		</scroll-view>

		<view v-else-if="searched" class="center status-box">
			<text class="hint">没找到这个地点，试试附近的地标或街道名。</text>
			<!-- #ifndef H5 -->
			<button hover-class="none" class="pill soft retry-btn" @click="openWxChooser">在微信地图上选点</button>
			<!-- #endif -->
		</view>
	</view>
</template>

<script setup lang="ts">
	import { onUnmounted, ref, watch, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import type { Place, Point } from './api'
	import { choose } from './actions'
	import {
		formatDistance,
		formatQQMapError,
		isQQMapSupported,
		mapUnavailableReason,
		searchNearby,
		straightMeters,
		suggestPlaces,
		type PoiPlace
	} from './qqmap'

	const props = defineProps({
		initialKeyword: { type: String, default: '' },
		region: { type: String, default: '' },
		center: { type: Object as PropType<Point | null>, default: null },
		placeholder: { type: String, default: '搜索景点、餐厅、酒店或地址' },
		actionText: { type: String, default: '选择' },
		listHeight: { type: String, default: '36vh' },
		preset: { type: String as PropType<'default' | 'hotel'>, default: 'default' }
	})

	const emit = defineEmits<{
		select: [place: Place, poi?: PoiPlace]
		results: [items: PoiPlace[]]
	}>()

	const { theme } = useTheme()
	const keyword = ref(props.initialKeyword)
	const activeCategory = ref('')
	const results = ref<PoiPlace[]>([])
	const loading = ref(false)
	const searched = ref(false)
	const errorMsg = ref('')

	const categories = props.preset === 'hotel'
		? [
			{ label: '附近酒店', keyword: '酒店' },
			{ label: '特色民宿', keyword: '民宿' },
			{ label: '火车站', keyword: '火车站' },
			{ label: '机场', keyword: '机场' }
		]
		: [
			{ label: '附近美食', keyword: '美食' },
			{ label: '热门景点', keyword: '景点' },
			{ label: '酒店住宿', keyword: '酒店' },
			{ label: '咖啡甜品', keyword: '咖啡' },
			{ label: '地铁站', keyword: '地铁站' }
		]

	let ticket = 0
	let timer: ReturnType<typeof setTimeout> | undefined
	onUnmounted(() => {
		ticket++
		clearTimeout(timer)
	})

	function shortCategory(cat: string) {
		const parts = cat.split(/[:：,，]/).map(s => s.trim()).filter(Boolean)
		return parts[parts.length - 1] || parts[0] || ''
	}

	function distanceLabel(item: PoiPlace) {
		if (typeof item.distance === 'number') return formatDistance(item.distance)
		if (props.center) return formatDistance(straightMeters(props.center, item))
		return ''
	}

	function clear() {
		ticket++
		clearTimeout(timer)
		loading.value = false
		keyword.value = ''
		activeCategory.value = ''
		results.value = []
		searched.value = false
		errorMsg.value = ''
		emit('results', [])
	}

	function pickCategory(cat: string) {
		if (activeCategory.value === cat) {
			clear()
			return
		}
		activeCategory.value = cat
		keyword.value = cat
		void runSearch(true, true)
	}

	async function runSearch(immediate = false, nearbyOnly = false) {
		if (!isQQMapSupported) return
		const q = keyword.value.trim()
		clearTimeout(timer)
		const id = ++ticket
		loading.value = false
		if (!q) {
			results.value = []
			searched.value = false
			errorMsg.value = ''
			emit('results', [])
			return
		}
		const exec = async () => {
			loading.value = true
			errorMsg.value = ''
			try {
				let items: PoiPlace[] = []
				if (props.center && (nearbyOnly || activeCategory.value === q)) {
					items = await searchNearby(q, props.center, {
						distance: 8000,
						pageSize: 15
					})
				} else {
					items = await suggestPlaces(q, {
						region: props.region || undefined,
						location: props.center || undefined,
						pageSize: 12
					})
					if (id === ticket && !items.length && props.center) {
						items = await searchNearby(q, props.center, {
							region: props.region || undefined,
							distance: 15000,
							pageSize: 12
						})
					}
				}
				if (id !== ticket) return
				results.value = items
				searched.value = true
				emit('results', items)
			} catch (err) {
				if (id !== ticket) return
				errorMsg.value = formatQQMapError(err)
				results.value = []
				emit('results', [])
			} finally {
				if (id === ticket) loading.value = false
			}
		}
		if (immediate) void exec()
		else timer = setTimeout(() => void exec(), 280)
	}

	watch(keyword, val => {
		if (val && val === activeCategory.value) return
		if (val.trim() !== activeCategory.value) activeCategory.value = ''
		void runSearch(false)
	}, { immediate: !!props.initialKeyword })

	function selectPoi(item: PoiPlace) {
		emit('select', {
			name: item.name,
			address: item.address,
			latitude: item.latitude,
			longitude: item.longitude
		}, item)
	}

	function openWxChooser() {
		choose(place => emit('select', place), props.center || undefined)
	}
</script>

<style scoped>
	@import './travel.css';
	.picker { display: flex; flex-direction: column; gap: 10px; }
	.search-bar {
		height: 44px; padding: 0 12px; border-radius: 22px;
		background: #f4f4f5; gap: 8px;
	}
	.search-input { height: 100%; font-size: 14px; color: #18181b; }
	.clear-btn { width: 44px; height: 44px; flex: none; }
	.category-rail { white-space: nowrap; mask-image: linear-gradient(90deg, #000 94%, transparent); }
	.category-row { gap: 8px; padding: 2px 0; }
	.cat-chip {
		height: 44px; padding: 0 10px; border-radius: 999px; flex: none;
		background: #f4f4f5; border: 1px solid transparent;
		font-size: 12.5px; font-weight: 500; color: #3f3f46; gap: 4px;
	}
	.cat-chip.active { background: var(--tint); border-color: var(--accent); color: var(--accent); font-weight: 600; }
	.wx-chip { margin-right: 22px; background: #ffffff; color: var(--accent); border-color: var(--tint); }
	.fallback-tip { padding: 8px 4px; }
	.status-box { min-height: 76px; flex-direction: column; gap: 6px; text-align: center; padding: 12px; }
	.retry-btn { font-weight: 600; min-height: 44px; padding: 0 14px; }
	.result-list { border-radius: 16px; background: #ffffff;  overflow: hidden; }
	.result-row {
		width: 100%; text-align: left; padding: 12px 0; gap: 10px;
		border-bottom: 1px solid #f4f4f5; box-sizing: border-box;
	}
	.result-row:last-child { border-bottom: none; }
	.poi-badge { width: 32px; height: 32px; border-radius: 10px; background: var(--tint); flex: none; }
	.poi-copy { min-width: 0; }
	.poi-head { gap: 6px; margin-bottom: 2px; }
	.poi-head .strong { font-size: 14.5px; color: #18181b; }
	.poi-tag {
		flex: none; font-size: 11px; padding: 1px 6px; border-radius: 8px;
		background: #f4f4f5; color: #71717a;
	}
	.poi-right { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
	.dist { font-size: 12px; color: #71717a; font-variant-numeric: tabular-nums; }
	.action-pill {
		font-size: 12px; font-weight: 600; color: var(--accent);
		background: var(--tint); padding: 3px 10px; border-radius: 12px;
	}
	.ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
