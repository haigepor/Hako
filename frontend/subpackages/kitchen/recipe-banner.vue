<template>
	<view class="daily">
		<swiper class="slides" :circular="slides.length > 1" :current="index" :autoplay="active && slides.length > 1"
			:interval="4800" :duration="420" @change="swipe">
			<swiper-item v-for="item in slides" :key="item.id">
				<button class="pick" hover-class="none" @click="emit('open', item.id)">
					<image v-if="item.ready && item.src && !failed[item.src]" class="banner" mode="aspectFill" :src="item.src"
						@error="failed[item.src] = true" />
					<image v-else-if="item.ready" class="fallback" mode="aspectFit" :src="artwork + 'kitchen/dine.png'" />
					<view class="shade" />
					<view v-if="item.src && failed[item.src]" class="center retry-image" @click.stop="failed[item.src] = false">
						<hako-icon name="retry" color="#fff" :size="16" />重试图片
					</view>
					<view class="row label"><hako-icon name="flame" :size="16" color="#ffb35c" />今日推荐</view>
					<view class="caption">
						<view class="name" :class="{ long: item.headline.length > 10 }">{{ item.headline }}</view>
						<view class="row meta">
							<image v-if="item.ready && item.portrait" class="portrait" :src="item.portrait" mode="aspectFit" />
							<text class="ellipsis">{{ item.byline }}</text>
							<text v-if="item.minutes" class="duration">· {{ item.minutes }} 分钟</text>
						</view>
					</view>
				</button>
			</swiper-item>
		</swiper>
		<button hover-class="none" v-if="slides.length > 1" class="row dots" aria-label="下一道推荐菜" @click="emit('select', (index + 1) % slides.length)">
			<view v-for="(item,i) in slides" :key="item.id" class="dot" :class="{ selected: i === index }" />
		</button>
	</view>
</template>

<script setup lang="ts">
	import { artwork, kitchenArt } from '@/utils/artwork'
	import { computed, ref } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { houseCover, type RecipeSummary } from './recipes-api'

	const props = defineProps<{ items: RecipeSummary[]; index: number; active: boolean }>()
	const emit = defineEmits<{ select: [index: number]; open: [id: string] }>()
	const failed = ref<Record<string, boolean>>({})
	const slides = computed(() => props.items.map((item, i) => {
		const banner = houseCover(item.id) ? kitchenArt + 'daily-' + item.id.slice(5) + '.jpg' : ''
		// 首屏仅取当前和左右相邻图，滑动时保持可见项有图。
		const distance = Math.abs(i - props.index)
		const ready = distance <= 1 || distance === props.items.length - 1
		return { ...item, ready, src: banner && !failed.value[banner] ? banner : item.cover }
	}))
	function swipe(event: { detail: { current: number; source: string } }) {
		if (event.detail.current !== props.index) emit('select', event.detail.current)
	}
</script>

<style scoped>
	.daily { position: relative; margin-top: 14px; border-radius: 23px; overflow: hidden; background: #795338; }
	.slides { height: clamp(184px,51vw,236px); }
	.daily .pick { display: block; position: relative; width: 100%; height: 100%; color: white; text-align: left; }
	.banner, .shade { position: absolute; inset: 0; width: 100%; height: 100%; }
	.shade { background: linear-gradient(to top,rgba(25,14,4,.79),rgba(22,13,5,.31) 43%,transparent 82%); }
	.fallback { position: absolute; right: 0; top: 6%; height: 88%; width: 54%; }
	.retry-image { position: absolute; top: 6px; right: 8px; height: 44px; padding: 0 12px; gap: 4px; background: #241c18a8; border-radius: 22px; font-size: 13px; }
	.caption { position: absolute; left: 17px; right: 18px; bottom: 16px; text-shadow: 0 1px 5px #28120455; }
	.label { position: absolute; left: 14px; top: 14px; background: #241c18a8; border-radius: 18px; padding: 5px 10px 5px 8px; gap: 4px; line-height: 18px; font-size: 13px; font-weight: 600; }
	.name { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 25px; line-height: 1.28; font-weight: 700; }
	.name.long { font-size: 20px; }
	.meta { max-width: calc(100% - 82px); font-size: 14px; font-weight: 500; gap: 6px; line-height: 20px; margin-top: 7px; }
	.portrait { width: 29px; height: 29px; flex-shrink: 0; border-radius: 50%; background: #fff9ee; }
	.duration { flex-shrink: 0; }
	.daily .dots { position: absolute; right: 5px; bottom: 8px; height: 44px; gap: 5px; padding: 0 12px; }
	.dot { width: 6px; height: 6px; border-radius: 4px; background: #ffffff80; transition: width .25s; }
	.dot.selected { background: white; width: 17px; }
</style>
