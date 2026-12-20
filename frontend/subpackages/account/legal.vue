<template>
	<view class="life legal" :style="{ '--accent': theme.accent }">
		<hako-header :title="title" />
		<view class="copy">
			<view class="headline">{{ title }}</view>
			<view class="muted">Hako · 预览版</view>
			<view v-for="item in items" :key="item[0]" class="section">
				<view class="heading">{{ item[0] }}</view>
				<view>{{ item[1] }}</view>
			</view>
		</view>
		<view class="footer save"><button class="pill" @click="back">返回</button></view>
	</view>
	<hako-request-progress />
</template>

<script setup lang="ts">
	import { computed, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import { useTheme } from '@/composables/useTheme'
	import { back } from '@/utils/navigation'

	const { theme } = useTheme()
	const privacy = ref(false)
	onLoad(q => { privacy.value = q?.type === 'privacy' })
	const title = computed(() => privacy.value ? '隐私政策' : '用户协议')
	const items = computed(() => privacy.value ? [
		['账号资料', '邮箱用于身份验证和找回密码。'],
		['意见反馈', '提交后，Hako 会保存反馈内容、提交时间和账号标识，用于排查问题，不会分享给另一半。'],
		['双人空间', '关联后，双方可以查看共享的菜单与记录。'],
		['旅行安排', '游客的地图选站和地点备注只保存在本机，登录后不会自动上传。个人行程保存在账号下，配对后仍仅自己可见。主动分享会创建独立的双人副本。双人行程及带入的备注和预约，双方都能查看、编辑和删除。'],
		['你的选择', '你可以在空间设置里管理口味可见性。']
	] : [
		['使用账号', '请使用自己的账号并妥善保管登录信息。'],
		['邀请与关联', '确认对方身份后再接受双人空间邀请。'],
		['共同记录', '请在分享照片前征得相关人员同意。']
	])
</script>

<style scoped>
	.legal { background: var(--page-glow); }
	.copy { padding: 36px 22px 130px; }
	.headline { font-size: 28px; font-weight: bold; margin-bottom: 14px; }
	.section { margin-top: 42px; line-height: 24px; }
	.section .heading { margin-bottom: 20px; }
</style>
