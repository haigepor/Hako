<template>
	<view class="matches" :class="{ embedded:compact }">
		<view class="between heading" v-if="!compact">
			<text class="strong">全城地点</text>
			<button hover-class="none" v-if="hits.length && offset !== null && !busy && !error" class="row touch small accent" @click="scan(true)">搜更多地点<hako-icon name="search" :size="14" :color="theme.accent" /></button>
		</view>
		<view class="places" :class="{ compact }">
			<view v-if="compact && total" class="hint">已查 {{ scanned }} / {{ total }} 张地图</view>
			<button v-for="(hit,i) in visible" :key="hit.key" class="row place" :class="{ main: !compact && !i }" hover-class="none" @click="openAtlas(hit.map,hit.id)">
				<image v-if="hit.cover && !broken[hit.key]" class="icon" mode="aspectFill" :src="hit.cover" lazy-load @error="broken[hit.key] = true" />
				<view v-else class="center icon" :style="{ backgroundColor: hit.color + '18' }">
					<hako-icon :name="hit.icon" :color="hit.color" :size="21" />
				</view>
				<view class="grow">
					<view class="strong single">{{ hit.place.name }}</view>
					<view class="hint single">{{ hit.description }}</view>
				</view>
				<view v-if="!compact && !i" class="center locate" :style="{ backgroundColor:theme.accent+'12' }">
					<hako-icon name="pin" :color="theme.accent" :size="16" />定位
				</view>
				<hako-icon v-else name="next" color="#8491a1" :size="15" />
			</button>
			<view v-if="busy || waiting" class="center touch hint">
				{{ total ? '已查 ' + scanned + ' / ' + total + ' 张地图' : '正在查找全城地点…' }}
				<button hover-class="none" v-if="total" class="touch accent" @click="stop">暂停</button>
			</view>
			<button hover-class="none" v-else-if="error" class="center touch more accent" @click="resume">地点加载失败，点击重试</button>
			<button hover-class="none" v-else-if="limit < hits.length" class="center touch more accent" @click="limit += 8">查看更多地点（{{ hits.length - limit }}）</button>
			<button hover-class="none" v-else-if="offset !== null && (compact || !hits.length)" class="center touch more accent" @click="scan(true)">{{ hits.length ? '搜索更多地点' : '继续搜索其余地图' }}<text v-if="!compact && total" class="hint">已查 {{ scanned }}/{{ total }}</text></button>
			<view v-else-if="!hits.length && !missed" class="center touch hint">没有找到匹配的地点</view>
			<button hover-class="none" v-if="missed && !busy && !error" class="center touch more hint" @click="retry">{{ missed }} 张地图暂时不可用，点此重试</button>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
	import { onHide } from '@dcloudio/uni-app'
	import { useTheme } from '@/composables/useTheme'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { searchPlaces, type PlaceMatch } from './atlas'
	import { openAtlas } from './map-directory'
	import { placeArt, rememberCover } from './breeze'
	import { placeKey } from './guide'
	import { symbol } from './atlas-geometry'

	const props = defineProps({
		cityId: { type:String, required:true }, query: { type:String, required:true },
		compact: Boolean, preview: String
	})
	const { theme } = useTheme()
	const hits = shallowRef<PlaceMatch[]>([])
	const limit = ref(3)
	const visible = computed(() => {
		const seen = new Set<string>()
		const occurrences = new Map<string,number>()
		const unique: PlaceMatch[] = []
		const others: PlaceMatch[] = []
		for (const hit of hits.value) {
			const name = hit.place.name
			if (seen.has(name)) others.push(hit)
			else unique.push(hit)
			seen.add(name)
			const key = hit.map.id + ':' + name
			occurrences.set(key,(occurrences.get(key) ?? 0)+1)
		}
		return [...unique,...others].slice(0, limit.value).map((hit,i) => {
			const { name, address, latitude, longitude } = hit.place
			const same = (occurrences.get(hit.map.id + ':' + name) ?? 0) > 1
			const description = same ? address || hit.map.title + ' · ' + latitude.toFixed(4) + ', ' + longitude.toFixed(4)
				: hit.rank === 1 ? address : hit.map.title
			const cover = hit.photo || placeArt(name) || (i === 0 && hit.rank === 4 ? props.preview : '')
			return { ...hit, key: placeKey(hit.place), ...symbol(hit), description, cover }
		})
	})
	const broken = ref<Record<string,boolean>>({})
	const scanned = ref(0)
	const total = ref(0)
	const offset = ref<number | null>(0)
	const busy = ref(false)
	const waiting = ref(true)
	const error = ref(false)
	const missing = ref<Record<number,number>>({})
	const missed = computed(() => Object.values(missing.value).reduce((a,b) => a+b,0))
	let generation = 0
	let timer: ReturnType<typeof setTimeout>
	let retryOffset: number | undefined

	function stop() {
		clearTimeout(timer)
		generation++
		waiting.value = false
		busy.value = false
	}
	async function retry() {
		const batches = Object.keys(missing.value).map(Number)
		const version = generation
		for (const offset of batches) {
			await scan(false,offset)
			if (error.value || generation !== version) break
		}
	}
	function resume() {
		void scan(false, retryOffset)
	}
	// 保持 API 调用与异步遍历分离，避免微信二次转译时局部变量遮蔽模块引用。
	function lookup(start:number) {
		return searchPlaces(props.cityId, props.query, start)
	}
	function merge(matches:Map<string,PlaceMatch>, items:PlaceMatch[]) {
		const previous = matches.size
		for (const hit of items) {
			if (hit.photo) rememberCover(hit.place,hit.photo)
			const key = placeKey(hit.place)
			if (!matches.has(key)) matches.set(key,hit)
		}
		if (matches.size === previous) return false
		hits.value = [...matches.values()].sort((a,b) => b.rank-a.rank || b.heat-a.heat || a.place.name.length-b.place.name.length)
		return true
	}
	// 输入只查首批；用户点继续后，找到新地点即暂停，不在后台拉完整个城市。
	async function scan(continued: boolean, retryAt?: number) {
		if (busy.value) return
		const version = generation
		busy.value = true
		error.value = false
		retryOffset = retryAt
		const matches = new Map(hits.value.map(hit => [placeKey(hit.place), hit]))
		try {
			while (retryAt !== undefined || offset.value !== null) {
				const start = retryAt ?? offset.value!
				const result = await lookup(start)
				if (version !== generation) return
				if (result.failed.length) missing.value[start] = result.failed.length
				else delete missing.value[start]
				if (retryAt === undefined) {
					offset.value = result.next
					scanned.value = result.scanned
					total.value = result.total
				}
				if (merge(matches, result.items)) {
					if (continued) limit.value += 4
					break
				}
				if (!continued || result.failed.length === result.scanned-start) break
			}
		} catch {
			if (version === generation) error.value = true
		} finally {
			if (version === generation) busy.value = false
		}
	}
	watch([() => props.cityId, () => props.query], () => {
		stop()
		hits.value = []
		broken.value = {}
		missing.value = {}
		limit.value = 3
		scanned.value = total.value = offset.value = 0
		error.value = false
		waiting.value = true
		timer = setTimeout(() => {
			waiting.value = false
			void scan(false)
		}, props.compact ? 0 : 350)
	}, { immediate: true })
	onHide(stop)
	onUnmounted(stop)
</script>

<style scoped>
	@import './travel.css';
	.matches { margin-bottom: 10px; }
	.heading { font-size: 19px; min-height: 44px; }
	.heading .touch { gap: 5px; font-weight: 550; }
	.matches:not(.embedded) { background:white; border-radius:22px; padding:6px 15px; margin:4px 0 18px; box-shadow:0 3px 14px #1b426209; }
	.places:not(.compact) { padding:0; }
	.places .place.main { padding:8px 0; gap:12px; }
	.main .icon { width:52px; height:52px; border-radius:13px; }
	.main .strong { font-size: 17px; line-height: 1.35; white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
	.main .hint { margin-top: 6px; }
	.locate { flex: none; border-radius: 18px; font-size: 13px; font-weight: 600; color: var(--accent); padding: 0 10px; height: 34px; gap: 3px; }
	@media(max-width:355px) {
		.main .icon { width: 48px; height: 54px; }
		.main .strong { font-size: 16px; }
	}
	.places { border-radius: 18px; background: white; padding: 0 14px; }
	.matches .place { width: 100%; min-height: 65px; text-align: left; gap: 11px; }
	.icon { flex: none; width: 48px; height: 48px; border-radius: 13px; }
	.single { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.place .hint { margin-top: 3px; }
	.place + .place,.place + .more { border-top: 1px solid #edf0f5; }
	.places .more { font-size: 13px; width: 100%; text-align: center; }
</style>
