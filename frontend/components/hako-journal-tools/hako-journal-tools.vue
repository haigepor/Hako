<template>
	<view class="between journal-tools">
		<view class="row switch">
			<button v-for="(name, i) in labels" :key="name" class="tab-btn center" hover-class="none"
				:class="{ current: active === i }" :aria-selected="active === i" :aria-label="i ? '共同相册' : name"
				@click="active !== i && emit('switch', i)">
				{{ name }}
			</button>
			<view class="ink" :class="{ album: active === 1 }" aria-hidden="true">
				<hako-icon name="inkStroke" :size="34" :color="theme.accent" />
			</view>
		</view>
		<view class="row tool-actions">
			<button hover-class="none" class="touch center" aria-label="搜索日常" @click="emit('search')">
				<hako-icon name="search" :size="21" color="#101d32" />
			</button>
			<button class="touch center" hover-class="none" @click="emit('create')">
				<view class="center create">
					<hako-icon name="add" :size="18" color="#fff" />
					<text>记录</text>
				</view>
			</button>
		</view>
	</view>
</template>

<script setup lang="ts">
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'

	defineProps<{ active: number }>()
	const emit = defineEmits<{ switch: [index: number]; search: []; create: [] }>()
	const labels = ['时光轴', '相册']
	const { theme } = useTheme()
</script>

<style scoped>
	.journal-tools { padding: 0 6px 14px 8px; color: #101d32; }
	.switch { position: relative; --gap: 18px; gap: var(--gap); }
	.switch .tab-btn { width: 44px; height: 44px; color: #535f73; font-size: 17px; white-space: nowrap; transition: color 160ms ease; }
	.switch .tab-btn:first-child { width: 58px; }
	.switch .current { color: #101d32; font-size: 19px; font-weight: 700; }
	.ink { position: absolute; left: 12px; bottom: -12px; pointer-events: none; transition: transform 240ms var(--out); }
	.ink.album { transform: translateX(calc(51px + var(--gap))); }
	.tool-actions { gap: 4px; }
	.create { background: var(--accent); color: #fff; font-size: 15px; font-weight: 600; border-radius: 20px; height: 36px; padding: 0 15px; gap: 4px; }
	.create:active { opacity: .78; }
	@media (max-width: 355px) {
		.journal-tools { padding-inline: 4px; }
		.switch { --gap: 10px; }
	}
</style>
