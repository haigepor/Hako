<template>
	<view class="travel overview-cards" :class="{ choosing }">
		<button v-for="(item, d) in items" :key="d" class="row overview-day" hover-class="none" :disabled="choosing && item.count >= 20" @click="emit('select', d)">
			<view class="center date-block" :style="{ color: item.color, backgroundColor: item.color + '12' }">
				<text class="day-code">D{{ d + 1 }}</text>
				<text class="day-date">{{ item.date }}</text>
			</view>
			<view class="grow">
				<view class="day-route">{{ item.route || '自由安排' }}</view>
				<view class="row day-progress">
					<text v-if="activeDay === d" class="today">今天</text>
					<text>{{ choosing && item.count >= 20 ? '已满 20 站' : item.detail }}</text>
					<view v-if="!choosing && item.done" class="row stamp">
						<hako-icon name="check" :size="13" color="#137450" />
						{{ item.done === item.count ? '全部打卡' : item.done + '/' + item.count + ' 已打卡' }}
					</view>
				</view>
			</view>
			<hako-icon name="next" :size="16" color="#90909a" />
		</button>
	</view>
</template>

<script setup lang="ts">
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'

	defineProps<{
		items: Array<{ color: string; date: string; route: string; detail: string; count: number; done: number }>
		activeDay: number | null
		choosing?: boolean
	}>()
	const emit = defineEmits<{ select: [day: number] }>()
</script>

<style scoped>
	@import './travel.css';
	.overview-cards { border-radius: 22px; background: #fff; padding: 0 14px; overflow: hidden; }
	.overview-cards.choosing { padding: 0; }
	.overview-day { padding: 14px 0; width: 100%; text-align: left; gap: 12px; }
	.overview-day + .overview-day { border-top: 1px solid #eeeef0; }
	.date-block { flex: none; flex-direction: column; width: 52px; height: 56px; gap: 1px; border-radius: 15px; font-variant-numeric: tabular-nums; }
	.day-code { font-weight: 750; font-size: 18px; }
	.day-date { font-size: 12px; font-weight: 550; }
	.day-route { font-size: 15px; font-weight: 650; line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.day-progress { font-size: 12px; color: #656570; flex-wrap: wrap; gap: 3px 8px; margin-top: 5px; }
	.today { color: var(--accent); font-weight: 600; }
	.stamp { gap: 2px; color: #137450; font-weight: 600; }
</style>
