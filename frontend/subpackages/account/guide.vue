<template>
	<view class="life guide" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<hako-header title="Hako" />
		<view class="body">
			<view class="title">两个人的日常</view>
			<button hover-class="none" class="banner" @click="jump('choose')">
				<image :src="artwork + 'account/guide.jpg'" mode="aspectFill" />
				<view class="overlay">双人厨房<view class="start center">开始选菜　›</view></view>
			</button>
			<view v-for="(group,i) in groups" :key="i" class="panel">
				<button v-for="item in group" :key="item.label" class="entry row" hover-class="none" @click="jump(item.route)">
					<hako-icon :name="item.icon" :color="item.color" /><text class="fill">{{ item.label }}</text><hako-icon name="next" :size="16" />
				</button>
			</view>
			<view class="notice">交互预览 · 使用示例账号，不发送邮件或邀请</view>
			<view class="center examples">
				<button hover-class="none" class="link" @click="example('manage')">管理场景</button>
				<button hover-class="none" class="link" @click="example('menu')">网络重试</button>
				<button hover-class="none" class="link" @click="exit">退出交互预览</button>
			</view>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { computed } from 'vue'
	import { artwork } from '@/utils/artwork'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useSpace } from '@/stores/space'
	import { useAuthStore } from '@/stores/auth'
	import { useTheme } from '@/composables/useTheme'
	import { home, account, kitchen } from '@/utils/navigation'
	const { theme } = useTheme()
	const auth = useAuthStore()
	const space = useSpace()
	const groups = computed(() => [
		[
			{ label: '首页', route: 'home', icon: 'heart', color: '#e84c69' }, { label: '我的', route: 'mine', icon: 'user', color: theme.value.accent },
			{ label: '登录与注册', route: 'login', icon: 'lock', color: '#8752d9' }, { label: '邀请另一半', route: 'space', icon: 'chat', color: '#19835e' }
		],
		[
			{ label: '今晚菜单', route: 'menu', icon: 'pot', color: '#bf6327' }, { label: '买菜清单', route: 'shopping', icon: 'cart', color: '#19835e' },
			{ label: '记录这顿饭', route: 'record', icon: 'camera', color: theme.value.accent }, { label: '账号与安全', route: 'security', icon: 'shield', color: '#8752d9' }
		]
	] as const)

	function jump(route: (typeof groups.value)[number][number]['route'] | 'choose') {
		if (auth.hasSession || auth.busy) { uni.showToast({ title: '请先退出真实账号再预览', icon: 'none' }); return }
		space.preview(route === 'login' ? 'guest' : route === 'space' ? 'single' : 'paired')
		if (route === 'home' || route === 'mine') home(route === 'home' ? 0 : 3)
		else if (route === 'login' || route === 'space' || route === 'security') account(route)
		else kitchen(route)
	}
	function example(target: 'manage' | 'menu') {
		if (auth.hasSession || auth.busy) { uni.showToast({ title: '请先退出真实账号再预览', icon: 'none' }); return }
		space.preview('paired')
		kitchen(target, target === 'manage' ? 'view=scenes' : 'view=retry')
	}
	function exit() {
		space.preview('off')
		home()
	}
</script>

<style scoped>
	.body .examples { justify-content: space-evenly; }
	.guide { background: var(--page-glow); }
	.body { padding: 12px 16px max(18px,env(safe-area-inset-bottom)); }
	.body .notice { margin: 14px 0 3px; }
	.body .entry { height: clamp(45px,5.75vh,51px); box-sizing: border-box; }
	.title { font-size: 26px; font-weight: 700; margin-bottom: 17px; }
	.body .banner { height: 137px; position: relative; border-radius: 22px; overflow: hidden; margin-bottom: 17px; }
	.banner image { width: 100%; height: 100%; }
	.overlay { position: absolute; inset: 0; padding: 23px 20px; font-size: 23px; font-weight: 700; background: linear-gradient(90deg,#ffebd9 51%,transparent 60%); }
	.start { height: 39px; margin-top: 18px; width: 118px; color: white; font-size: 15px; background: #ff7918; border-radius: 21px; }
	.panel + .panel { margin-top: 14px; }
	@media (max-height: 760px) {
		.body { padding-top: 4px; }
		.body .banner { height: 104px; margin-bottom: 12px; }
		.overlay { padding-top: 11px; }
		.start { margin-top: 8px; }
		.title { font-size: 22px; margin-bottom: 10px; }
	}
</style>
