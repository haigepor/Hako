<template>
	<view class="panel letter">
		<view class="picture">
			<image :src="shareCard.imageUrl" mode="aspectFit" aria-hidden="true" />
		</view>
		<view v-if="inviter" class="sender center">
			<image v-if="inviter.avatarUrl" class="avatar" mode="aspectFill" :src="inviter.avatarUrl" />
			<view v-else class="avatar center soft"><hako-icon name="user" :size="19" color="#546987" /></view>
			<text class="name">{{ inviter.nickname }}</text><text class="from">邀请你</text>
		</view>
		<view class="greeting">{{ shareCard.title }}</view>
		<view class="note">{{ inviter ? '一起选菜、写日常，计划下一趟旅行。' : '登录后查看邀请人，再决定是否加入。' }}</view>
		<slot />
	</view>
</template>

<script setup lang="ts">
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { shareCard } from './invitation'
	defineProps<{ inviter?: { nickname: string; avatarUrl: string | null } }>()
</script>

<style scoped>
	.letter {
		margin: clamp(8px,2vh,24px) 16px 0; padding: 8px 8px 20px; text-align: center;
		box-shadow: 0 2px 4px #57340e05, 0 12px 32px #674f3110;
	}
	.picture { position: relative; padding-top: 80%; border-radius: 17px; overflow: hidden; background: #fff3de; }
	.picture image { position: absolute; inset: 0; width: 100%; height: 100%; }
	.sender { margin: 20px 12px -6px; gap: 6px; }
	.sender .avatar { width: 34px; height: 34px; flex: none; margin-right: 2px; }
	.name { font-size: 16px; font-weight: 600; word-break: break-all; }
	.from { flex: none; color: var(--quiet); font-size: 14px; }
	.greeting { margin: 20px 0 8px; font-weight: 700; color: #292421; font-size: clamp(18px,5.8vw,25px); line-height: 1.45; }
	.note { color: #686260; font-size: 14px; line-height: 22px; padding: 0 6px; text-wrap: balance; }
	@media (max-height: 730px) {
		.letter { margin-top: 4px; padding-bottom: 12px; }
		.sender { margin-top: 10px; margin-bottom: 0; }
		.greeting { margin: 8px 0 4px; }
	}
</style>
