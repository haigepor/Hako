<template>
	<view class="life appearance" :style="{ '--accent': themes[selected].accent, '--tint': themes[selected].tint }">
		<hako-header title="外观设置" />
		<view class="inset">
			<view class="heading">主题配色</view>
			<view class="panel" role="radiogroup" aria-label="主题配色">
				<button v-for="key in options" :key="key" class="entry row" role="radio" hover-class="none" :aria-checked="selected === key" @click="selected = key">
					<view class="sample" :style="{ backgroundColor: themes[key].accent }" />
					<text class="fill">{{ themes[key].name }}</text>
					<hako-icon v-if="selected === key" name="check" :color="themes[key].accent" :size="23" />
				</button>
			</view>
			<view class="panel preview">
				效果预览
				<view class="pill">今晚菜单</view>
			</view>
		</view>
		<view class="footer save"><button class="pill" hover-class="none" @click="finish">保存</button></view>
	</view>
</template>

<script setup lang="ts">
	import { ref } from 'vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useAppearanceStore } from '@/stores/appearance'
	import { themes, type ThemeId } from '@/styles/themes'

	const appearance = useAppearanceStore()
	const selected = ref(appearance.themeId)
	const options: ThemeId[] = ['lake', 'peach', 'mint']
	if (!options.includes(selected.value)) options.push(selected.value)

	function finish() {
		try {
			appearance.select(selected.value)
		} catch {
			uni.showToast({ title: '主题保存失败，请重试', icon: 'none' })
			return
		}
		if (getCurrentPages().length > 1) uni.navigateBack()
		else uni.reLaunch({ url: '/pages/index/index' })
	}
</script>

<style scoped>
	.inset .heading { margin: 13px 5px 16px; }
	.appearance .entry { height: 69px; box-sizing: border-box; gap: 18px; padding: 0 9px 0 3px; font-size: 16px; }
	.sample { width: 28px; height: 28px; border-radius: 50%; }
	.preview { padding: 15px 16px 22px; margin-top: 25px; }
	.preview .pill { height: 44px; margin-top: 19px; font-size: 15px; }
</style>
