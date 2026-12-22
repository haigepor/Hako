<template>
	<view class="mast" :class="['mast-' + scene, { compact }]" :aria-label="title">
		<image v-if="compact" class="drawing" mode="aspectFill" :src="breeze('coast')" aria-hidden="true" />
		<image v-else-if="!failed" class="drawing" mode="scaleToFill" :src="breeze(scene)" @error="failed = true" />
		<text v-else class="fallback">{{ title }}</text>
		<view v-if="subtitle" class="subtitle">{{ subtitle }}</view>
	</view>
</template>

<script setup lang="ts">
	import { ref, watch } from 'vue'
	import { breeze, type Mast } from './breeze'
	const props = defineProps<{ scene: Mast; title: string; subtitle?: string; compact?: boolean }>()
	const failed = ref(false)
	watch(() => props.scene, () => { failed.value = false })
</script>

<style scoped>
	.mast { position: relative; height: 0; padding-top: 53.7%; background: linear-gradient(#c7e6ff,#eaf6ff); }
	.mast-discover { padding-top: 74.13%; }
	.mast-atlas { padding-top: 57.71%; }
	.mast.compact { padding-top:0; height:clamp(164px,45vw,194px); }
	.compact .drawing { opacity:.58; }
	.compact::after { content:''; position:absolute; inset:0; background:linear-gradient(125deg,#dcefffbb,transparent 78%); }
	.drawing { position: absolute; inset: 0; width: 100%; height: 100%; }
	.fallback,.subtitle { position: absolute; left: 6%; color: #183c61; }
	.fallback { top: 49%; font-size: 25px; font-weight: 700; }
	.subtitle { top: 76%; font-size: 13px; }
	@media (max-width: 359px) { .subtitle { font-size: 11px; } }
</style>
