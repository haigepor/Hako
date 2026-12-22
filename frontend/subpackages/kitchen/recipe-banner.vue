<template>
	<view class="daily">
		<swiper class="slides" :circular="slides.length > 1" :current="index" :autoplay="active && slides.length > 1"
			:interval="4800" :duration="420" @change="swipe">
			<swiper-item v-for="item in slides" :key="item.id">
				<button class="pick" hover-class="none" @click="emit('open', item.id)">
					<image v-if="item.ready && item.src && !failed[item.src]" class="banner" :class="{ wide: item.wide }" mode="aspectFill" :src="item.src"
						@error="failed[item.src] = true" />
					<image v-else-if="item.ready" class="fallback" mode="aspectFit" :src="artwork + 'kitchen/dine.png'" />
					<view class="shade" />
					<view v-if="item.src && failed[item.src]" class="center retry-image" @click.stop="failed[item.src] = false">
						<hako-icon name="retry" color="#fff" :size="16" />重试图片
					</view>
					<view class="caption">
						<view class="row label"><hako-icon name="flame" :size="16" color="#e8580b" />今日推荐</view>
						<view class="name" :class="{ long: item.headline.length > 6 }">{{ item.headline }}</view>
						<view class="row meta">
							<view v-if="item.minutes" class="row duration"><hako-icon name="time" :size="15" color="#68584e" />{{ item.minutes }} 分钟</view>
							<text v-if="item.minutes && item.own">·</text>
							<text v-if="item.own">2 人份</text>
							<text v-else-if="!item.minutes" class="ellipsis">{{ item.byline }}</text>
						</view>
					</view>
					<view class="doodle"><hako-icon name="heart" color="#fff" :size="23" /></view>
					<view v-if="item.added" class="row saved"><hako-icon name="check" :size="14" :color="theme.accent" />已加入</view>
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
	import { useTheme } from '@/composables/useTheme'
	import { houseCover, type RecipeSummary } from './recipes-api'

	const { theme } = useTheme()
	const props = defineProps<{ items: RecipeSummary[]; index: number; active: boolean; added: string[] }>()
	const emit = defineEmits<{ select: [index: number]; open: [id: string] }>()
	const failed = ref<Record<string, boolean>>({})
	const slides = computed(() => props.items.map((item, i) => {
		const banner = houseCover(item.id) ? kitchenArt + 'daily-' + item.id.slice(5) + '.jpg' : ''
		// 首屏仅取当前和左右相邻图，滑动时保持可见项有图。
		const distance = Math.abs(i - props.index)
		const ready = distance <= 1 || distance === props.items.length - 1
		const wide = !!banner && !failed.value[banner]
		return { ...item, ready, wide, added: props.added.includes(item.id), src: wide ? banner : item.cover }
	}))
	function swipe(event: { detail: { current: number; source: string } }) {
		if (event.detail.current !== props.index) emit('select', event.detail.current)
	}
</script>

<style scoped>
	.daily { position: relative; margin-top: 14px; border-radius: 18px; overflow: hidden; background: #ffeed9; }
	.slides { height: clamp(124px,32vw,150px); }
	.daily .pick { display: block; position: relative; width: 100%; height: 100%; color: #231c18; text-align: left; }
	.banner { position: absolute; right: 0; top: 0; height: 100%; width: 63%; }
	.banner.wide { width: 86%; }
	.shade { position: absolute; inset: 0; background: linear-gradient(95deg,#fff1de 0%,#ffead1 34%,rgba(255,234,209,.92) 39%,transparent 57%); }
	.fallback { position: absolute; right: 0; top: 6%; height: 88%; width: 54%; }
	.retry-image { position: absolute; right: 10px; bottom: 10px; height: 44px; padding: 0 12px; gap: 4px; background: #fff9f1ec; border-radius: 22px; font-size: 13px; }
	.caption { position: absolute; left: 15px; width: 42%; top: 0; bottom: 18px; display: flex; flex-direction: column; justify-content: center; gap: 4px; }
	.label { color: #d84f07; gap: 4px; line-height: 18px; font-size: 13px; font-weight: 600; }
	.name { display: -webkit-box; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; font-size: clamp(20px,5.6vw,24px); line-height: 1.25; font-weight: 700; overflow-wrap: anywhere; }
	.name.long { font-size: 17px; }
	.meta { font-size: 13px; gap: 5px; line-height: 18px; color: #68584e; }
	.duration { gap: 4px; }
	.doodle { position: absolute; left: 46%; top: 10%; transform: rotate(-18deg); }
	.saved { position: absolute; top: 8px; right: 8px; padding: 3px 8px; gap: 2px; background: #fffffff5; border-radius: 20px; color: var(--accent); font-size: 12px; font-weight: 600; }
	.daily .dots { position: absolute; left: 0; bottom: -5px; height: 44px; gap: 5px; padding: 0 16px; }
	.dot { width: 6px; height: 6px; border-radius: 4px; background: #dfc7af; transition: width .25s ease; }
	.dot.selected { background: #ef731c; width: 16px; }
	@media (max-width: 360px) {
		.caption { left: 12px; gap: 3px; }
		.meta { font-size: 12px; gap: 3px; }
	}
</style>
