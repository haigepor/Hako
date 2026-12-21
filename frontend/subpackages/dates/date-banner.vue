<template>
	<view class="banner row" :class="[item.days === 0 ? 'today' : item.cover, compact ? 'compact' : '']">
		<view class="copy fill">
			<view class="title" :class="{ clamp: !full }">{{ item.title }}</view>
			<view v-if="item.days === 0" class="zero">就是今天</view>
			<view v-else class="count" :class="{ long: Math.abs(item.days) >= 1000 }">{{ item.days > 0 ? '还有' : '已过' }}<text>{{ Math.abs(item.days) }}</text>天</view>
			<view v-if="!compact" class="day">{{ format(item.eventDate) }} {{ weekday(item.eventDate) }}</view>
			<slot />
		</view>
		<view class="art" :class="{ portrait: !!photo }"><date-art :name="item.days === 0 && item.cover === 'calendar' ? 'today' : item.cover" :photo="photo" /></view>
	</view>
</template>

<script setup lang="ts">
	import type { PropType } from 'vue'
	import type { Day } from './api'
	import DateArt from './date-art.vue'
	import { format, weekday } from './format'
	defineProps({
		item: { type: Object as PropType<Pick<Day, 'title' | 'days' | 'cover' | 'eventDate'>>, required: true },
		photo: String,
		full: Boolean,
		compact: Boolean
	})
</script>

<style scoped>
	.banner {
		display: flex; align-items: center; gap: 4px;
		min-height: 176px; padding: 20px 8px 18px 20px;
		background: linear-gradient(118deg,#fff5f4,#ffe8ed 62%,#ffdee8);
		border-radius: 24px; border: 1px solid #ffffffea;
		box-sizing: border-box; box-shadow: 0 8px 24px #9f51640c;
	}
	.today, .house, .gift { background: linear-gradient(118deg,#fff9e9,#ffe7cc 64%,#ffd4c8); }
	.case, .map { background: linear-gradient(118deg,#f2fff8,#d0f4ec); }
	.hearts { background: linear-gradient(118deg,#fbf6ff,#f0e2ff); }
	.copy { min-width: 0; flex: 1; }
	.title { font-weight: 700; font-size: 21px; color: #181827; line-height: 1.35; overflow-wrap: anywhere; word-break: break-all; }
	.clamp { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
	.count { display: flex; align-items: baseline; font-weight: 600; font-size: 17px; margin: 5px 0; white-space: nowrap; }
	.count text, .zero { color: #f33e65; font-weight: 750; text-shadow: 0 2px white; }
	.count text { font-size: 46px; font-variant-numeric: tabular-nums; line-height: 1.15; padding: 0 8px; }
	.count.long text { font-size: 33px; padding: 0 5px; }
	.zero { font-size: 30px; margin: 8px 0; }
	.day { font-size: 13px; color: #695661; line-height: 20px; }
	.art { width: min(34vw,140px); height: min(34vw,140px); flex: none; }
	.portrait { width: min(29vw,125px); height: min(29vw,125px); margin: 0 10px 0 4px; border: 3px solid #fff; border-radius: 23%; box-shadow: 0 6px 12px #77324418; overflow: hidden; transform: rotate(4deg); }
	.compact { min-height: 100px; padding: 6px 10px 6px 20px; }
	.compact .title { font-size: 18px; }
	.compact .art { width: 86px; height: 86px; }
	.compact .portrait { width: 70px; height: 70px; }
	.compact .count, .compact .count text, .compact .zero { font-size: 14px; color: #655660; font-weight: 400; text-shadow: none; }
	.compact .count text { padding: 0 4px; }
	@media (max-width: 360px) {
		.banner { padding-left: 16px; }
		.title { font-size: 19px; }
		.count { font-size: 15px; }
		.count text { font-size: 38px; padding: 0 5px; }
		.count.long text { font-size: 29px; }
		.art { width: 30vw; height: 30vw; }
		.portrait { width: 25vw; height: 25vw; }
	}
</style>
