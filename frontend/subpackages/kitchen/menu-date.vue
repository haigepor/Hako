<template>
	<picker v-if="store.scope" mode="date" :start="store.today" :value="store.mealDate" :disabled="store.writing" @change="change(String($event.detail.value))">
		<view class="date row">
			<hako-icon name="calendar" :size="17" />
			{{ label }}
			<hako-icon name="down" :size="14" />
		</view>
	</picker>
</template>

<script setup lang="ts">
	import { computed } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useDinner } from '@/stores/dinner'

	const store = useDinner()
	const label = computed(() => {
		const [year, month, day] = store.mealDate.split('-')
		const prefix = store.mealDate === store.today ? '今天 ' : year !== store.today.slice(0, 4) ? year + '年' : ''
		return prefix + Number(month) + '月' + Number(day) + '日'
	})
	function change(date: string) {
		if (store.writing || date === store.mealDate) return
		store.setDate(date)
		void store.refresh()
	}
</script>

<style scoped>
	.date { display: flex; align-items: center; gap: 6px; min-height: 44px; font-size: 14px; font-weight: 500; }
</style>
