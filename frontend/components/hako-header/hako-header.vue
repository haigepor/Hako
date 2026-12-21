<template>
	<view class="header" :class="{ pinned, raised, joined }" :style="{ paddingTop: top + 'px' }">
		<view class="bar" :class="{ brand }">
			<button v-if="!root" class="back" :class="{ glass }" aria-label="返回" hover-class="none" @click="back">
				<hako-icon name="back" :size="21" />
			</button>
			<text class="bar-title" :class="{ wordmark: brand && title === 'Hako' }">{{ title }}</text>
			<slot v-if="brand" />
		</view>
	</view>
</template>

<script setup lang="ts">
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'

	const props = defineProps<{ title: string; root?: boolean; brand?: boolean; glass?: boolean; intercept?: boolean; pinned?: boolean; raised?: boolean; joined?: boolean }>()
	const emit = defineEmits<{ back: [] }>()
	let top = 39
	// #ifdef MP-WEIXIN
	const capsule = uni.getMenuButtonBoundingClientRect()
	top = Math.max(8, capsule.top + capsule.height / 2 - 22)
	// #endif

	function back() {
		if (props.intercept) emit('back')
		else if (getCurrentPages().length > 1) uni.navigateBack()
		else uni.reLaunch({ url: '/pages/index/index' })
	}
</script>

<style scoped>
	.header { flex: none; position: relative; z-index: 2; padding-bottom: 1px; transition: background-color 160ms ease, box-shadow 160ms ease; }
	.header.pinned { position: fixed; z-index: 8; top: 0; left: 0; right: 0; max-width: 480px; margin: auto; }
	.header.raised { background-color: #fff; box-shadow: 0 1px 0 #1c30400c, 0 3px 12px #1c304008; }
	/* 让导航实底盖住滚动视口上沿，不让两层的裁剪边缘相接。负外边距保持吸顶位置不变。 */
	.header.joined { padding-bottom: 5px; margin-bottom: -4px; transition: none; }
	.header.joined.raised { background-color: var(--tint); box-shadow: none; }
	.bar { height: 44px; position: relative; color: #17191f; font-size: 17px; line-height: 44px; font-weight: 600; text-align: center; }
	.bar .bar-title { display: block; width: calc(100% - 184px); min-width: 116px; margin: auto; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
	.brand { text-align: left; padding-left: 16px; font-size: 26px; font-weight: 750; color: #111e3c; }
	.brand { display: flex; align-items: center; padding-right: 104px; }
	.brand .bar-title { margin: 0; width: auto; min-width: 0; }
	.wordmark { font-family: "PingFang SC", "Microsoft YaHei", sans-serif; }
	.back { position: absolute; left: 4px; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; padding: 0; background: transparent; }
	.back::after { border: none; }
	.glass { background: #fffffff0; border-radius: 50%; transform: scale(.82); left: 9px; }
</style>
