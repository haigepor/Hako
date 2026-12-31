<template>
	<view class="veil" :class="{ leaving, dragging, breeze: travel }" role="dialog" :aria-label="title">
		<view class="mask" @click="dismiss" @touchmove.stop.prevent />
		<view class="sheet" :style="{ maxHeight, transform: offset ? 'translateY(' + offset + 'px)' : '' }">
			<view class="sheet-head">
				<view class="handle" @touchstart="begin" @touchmove.stop.prevent="pull" @touchend="end" @touchcancel="reset">
					<view class="grip" />
				</view>
				<view class="caption">
					<image v-if="titleImage && !failed" class="title-art" :src="titleImage" :aria-label="title" mode="aspectFit" @error="failed = true" />
					<text v-else class="sheet-title">{{ title }}</text>
					<button v-if="confirmText" class="sheet-btn sheet-action" hover-class="none" @click="emit('confirm')">{{ confirmText }}</button>
					<button v-else class="sheet-btn" aria-label="关闭" hover-class="none" @click="dismiss">
						<view class="close-icon"><hako-icon name="x" :size="17" color="#52525b" /></view>
					</button>
				</view>
			</view>
			<slot />
		</view>
	</view>
</template>

<script setup lang="ts">
	import { ref, onUnmounted } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	defineProps<{ title: string; confirmText?: string; travel?: boolean; titleImage?: string }>()
	const failed = ref(false)
	const emit = defineEmits<{ close: []; confirm: [] }>()
	const offset = ref(0)
	const dragging = ref(false)
	const leaving = ref(false)
	let maxHeight = 'min(91vh, calc(100vh - env(safe-area-inset-top) - 12px))'
	// #ifdef MP-WEIXIN
	maxHeight = 'calc(100vh - ' + (uni.getMenuButtonBoundingClientRect().bottom + 10) + 'px)'
	// #endif
	let start = 0
	let timer: ReturnType<typeof setTimeout>
	function begin(e: { touches: ArrayLike<{clientY: number}> }) {
		dragging.value = true
		start = e.touches[0].clientY
	}
	function pull(e: { touches: ArrayLike<{clientY: number}> }) { offset.value = Math.max(0,e.touches[0].clientY - start) }
	function reset() {
		dragging.value = false
		offset.value = 0
	}
	function end() {
		dragging.value = false
		if (offset.value >= 50) dismiss()
		else reset()
	}
	function dismiss() {
		if (leaving.value) return
		leaving.value = true
		timer = setTimeout(() => {
			leaving.value = false
			offset.value = 0
			emit('close')
		}, 150)
	}
	onUnmounted(() => clearTimeout(timer))
</script>

<style scoped>
	.veil { position: fixed; inset: 0; z-index: 20; display: flex; align-items: flex-end; overscroll-behavior: contain; }
	.veil:not(.leaving) .mask { animation: veil-in 150ms ease-out; }
	.mask { position: absolute; inset: 0; background: rgba(0,0,0,.43); }
	.veil:not(.leaving) .sheet { animation: sheet-in 220ms cubic-bezier(.215,.61,.355,1); }
	.dragging .sheet { transition: none; }
	.leaving .sheet { pointer-events: none; }
	.sheet {
		--gutter: clamp(16px, 5vw, 20px);
		position: relative; width: 100%; max-width: 480px; overflow-y: auto;
		box-sizing: border-box; margin: 0 auto;
		padding: 0 var(--gutter) max(20px, calc(env(safe-area-inset-bottom) + 10px));
		background: #fff; color: #18181b; border-radius: 20px 20px 0 0;
		box-shadow: 0 -8px 28px rgba(15, 23, 42, 0.14);
		overscroll-behavior: contain; transition: transform 150ms ease-out;
	}
	.sheet-head {
		position: sticky; top: 0; z-index: 2; background: white;
		margin: 0 calc(0px - var(--gutter)); padding: 0 var(--gutter) 10px;
	}
	.handle { padding: 10px 0 6px; touch-action: none; }
	.leaving .mask { opacity: 0; transition: opacity 150ms ease-in; }
	.leaving .sheet { transform: translateY(100%) !important; }
	@keyframes sheet-in { from { transform: translateY(100%); } to { transform: translateY(0); } }
	@keyframes veil-in { from { opacity: 0; } to { opacity: 1; } }
	.grip { width: 36px; margin: auto; height: 4px; border-radius: 3px; background: #dedcd6; }
	.caption { display: flex; gap: 12px; justify-content: space-between; align-items: center; min-height: 44px; font-size: 18px; font-weight: 700; letter-spacing: -.01em; }
	.caption .sheet-title { min-width: 0; overflow-wrap: anywhere; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.caption .sheet-btn { flex: none; background: none; padding: 0; margin: 0 -7px 0 0; min-width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; }
	.close-icon { display: flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 8px; background: #f4f3ef; }
	.caption .sheet-btn::after { border: 0; }
	.caption .sheet-action { margin-right: -5px; font-size: 16px; font-weight: 600; color: var(--accent); }
	@media (prefers-reduced-motion: reduce) {
		.veil .mask, .veil .sheet { transition: none !important; animation: none !important; }
	}
	.breeze .sheet { border-radius: 28px 28px 0 0; color: #18181b; box-shadow: 0 -4px 20px rgba(24,24,27,.06); }
	.breeze .mask { background: rgba(24,24,27,.32); }
	.breeze .grip { width: 38px; height: 5px; background: #d4d4d8; }
	.breeze .caption { font-size: 19px; letter-spacing: -.02em; }
	.breeze .close-icon { width: 36px; height: 36px; border-radius: 50%; background: #f5f5f5; }
	.title-art { width: min(65vw, 276px); height: min(20.25vw, 86px); margin: -12px 0 -8px -12px; }
	.breeze .handle { padding: 12px 0 7px; }
	.breeze .sheet-head { z-index: 5; padding-bottom: 12px; }
	.breeze .sheet-btn { min-width: 44px; height: 44px; }
	.breeze .sheet-title { font-size: 18px; line-height: 1.4; overflow-wrap: anywhere; }
	.breeze .sheet { scroll-padding: 90px 0; }
</style>
