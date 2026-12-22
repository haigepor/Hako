<template>
	<hako-photo v-if="photo" :src="photo" />
	<image v-else-if="linked" class="cover" :src="linked" mode="aspectFill" @error="linked = ''" />
	<hako-photo v-else-if="!category" src="" />
	<view v-else class="cover" :class="icon"><image :src="menuIllustration(icon)" mode="aspectFit" :aria-label="category" /></view>
</template>

<script setup lang="ts">
	import { computed, getCurrentInstance, onMounted, ref, watch } from 'vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { useDinner } from '@/stores/dinner'
	import { menuIllustration } from './category-art'
	import { recipe, recipeCover } from './recipes-api'

	const props = defineProps<{ photo: string; category?: string; source?: string }>()
	const store = useDinner()
	const icon = computed(() => store.categories.find(item => item.name === props.category)?.icon || 'dumpling')
	const owner = getCurrentInstance()!.proxy
	const linked = ref('')
	const mounted = ref(false)
	onMounted(() => { mounted.value = true })
	// 另一台设备只在菜品接近可视范围时读取原菜谱，不把外部图片当作用户上传的照片。
	watch(() => mounted.value && !props.photo && props.source, (id, _, cleanup) => {
		linked.value = ''
		if (!id) return
		const cached = recipeCover(id)
		if (cached !== undefined) {
			linked.value = cached
			return
		}
		let active = true
		const observer = uni.createIntersectionObserver(owner, { thresholds: [0, 0.01] })
		cleanup(() => { active = false; observer.disconnect() })
		observer.relativeToViewport({ bottom: 120 }).observe('.cover', async entry => {
			if (!active || entry.intersectionRatio <= 0) return
			observer.disconnect()
			try {
				const item = await recipe(id)
				if (active) linked.value = item.cover
			} catch { /* 原菜谱暂不可用时保留分类插画。 */ }
		})
	}, { flush: 'post' })
</script>

<style scoped>
	.cover { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; background: linear-gradient(135deg,#fff8ee,#ffe6cd); }
	.cover.vegetable { background: linear-gradient(135deg,#f2fbed,#e2f5dc); }
	.cover.rice { background: linear-gradient(135deg,#f0f6ff,#dce8f7); }
	.cover image { width: 74%; height: 74%; filter: drop-shadow(0 3px 3px #53250014); }
</style>
