<template>
	<hako-sheet travel title="选择目的地" @close="emit('close')">
		<view class="travel">
			<view class="row search">
				<view class="row grow query">
					<hako-icon name="search" color="#687381" :size="17" />
					<input v-model="query" class="grow" placeholder="城市、拼音或英文名" maxlength="50" confirm-type="search" />
					<button hover-class="none" v-if="query" aria-label="清空搜索" class="center clear" @click="query = ''"><hako-icon name="x" :size="16" /></button>
				</view>
			</view>
			<!-- #ifdef MP-WEIXIN -->
			<button v-if="!term" hover-class="none" class="row touch locate" :disabled="locating" @click="emit('locate')">
				<hako-icon name="pin" :color="theme.accent" :size="17" />
				<text class="grow ellipsis">{{ locating ? '正在定位…' : locationHint || '使用当前位置' }}</text>
				<text v-if="!locating" class="accent small">{{ denied ? '去设置' : '重新定位' }}</text>
			</button>
			<!-- #endif -->
			<view v-if="!term" class="heading">热门城市</view>
			<hako-skeleton v-if="pending" layout="profile" label="正在查找目的地" />
			<button hover-class="none" v-else-if="failed" class="accent status center" @click="load">目的地加载失败，点击重试</button>
			<view v-else-if="!items.length" class="hint center status">没找到这个目的地，换个关键词试试</view>
			<scroll-view v-else scroll-y class="results">
				<view :class="term ? 'matches' : 'popular'">
					<button hover-class="none" v-for="(item,i) in items" :key="item.id" class="row touch region" :aria-selected="item.id === current"
						:class="{ blue: item.id === current, plain: i >= 3 }" @click="emit('select',item)">
						<image v-if="!term && i < 3" :src="scenes[i]" mode="aspectFill" class="city-art" />
						<text class="ellipsis">{{ item.name }}</text>
						<text v-if="!term && item.nameEn" class="english ellipsis">{{ item.nameEn }}</text>
						<text v-if="term" class="hint grow ellipsis">{{ item.nameEn }}</text>
						<view v-if="item.id === current" class="center selected"><hako-icon name="check" :size="15" :color="term ? theme.accent : '#fff'" /></view>
					</button>
				</view>
			</scroll-view>
		</view>
	</hako-sheet>
</template>

<script setup lang="ts">
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { computed, ref, watch } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { breeze } from './breeze'
	const scenes = [breeze('coast'),breeze('lake'),breeze('sunset')]
	import { useTheme } from '@/composables/useTheme'
	import { destinations, type Destination } from './discover'

	defineProps<{ current: string; locating: boolean; denied: boolean; locationHint: string }>()
	const emit = defineEmits<{ close: []; locate: []; select: [item: Destination] }>()
	const { theme } = useTheme()
	const query = ref('')
	const term = computed(() => query.value.trim())
	const pending = ref(true)
	const failed = ref(false)
	const items = ref<Destination[]>([])
	let ticket = 0
	async function load() {
		const id = ++ticket
		pending.value = true
		failed.value = false
		try {
			const data = await destinations(term.value)
			if (id === ticket) items.value = data
		} catch {
			if (id === ticket) failed.value = true
		} finally {
			if (id === ticket) pending.value = false
		}
	}
	watch(term, (q, _, cleanup) => {
		ticket++
		pending.value = true
		const timer = setTimeout(load, q ? 280 : 0)
		cleanup(() => clearTimeout(timer))
	}, { immediate: true })
</script>

<style scoped>
	@import './travel.css';
	.travel .locate { width: 100%; gap: 6px; margin: 4px 0; text-align: left; font-size: 14px; }
	.query { background: #f3f6fa; }
	.heading { font-weight: 600; margin: 16px 0 12px; }
	.results { max-height: 48vh; }
	.popular { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 8px; }
	.popular .region { position: relative; flex-direction: column; padding: 0 0 11px; gap: 3px; min-height: 72px; font-weight: 600; border-radius: 15px; background: #f2f7fc; justify-content: center; }
	.popular .region.plain { padding-top: 11px; }
	.city-art { width: 100%; height: 68px; margin-bottom: 4px; }
	.english { font-weight: 400; font-size: 10px; letter-spacing: 1px; max-width: 94%; text-transform: uppercase; }
	.popular .region.blue { box-shadow: inset 0 0 0 1px var(--accent); }
	.popular .selected { position: absolute; top: 5px; right: 5px; width: 20px; height: 20px; border-radius: 50%; background: var(--accent); }
	.matches .region { width: 100%; border-bottom: 1px solid #eef0f4; }
	.region.blue { color: var(--accent); background: var(--tint); }
	.status { height: 110px; width: 100%; }
</style>
