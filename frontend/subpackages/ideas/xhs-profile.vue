<template>
	<view class="profile" :class="{ full }">
		<view class="row bio">
			<image v-if="user?.avatar && !failed" class="avatar" :src="mediaUrl(user.avatar)" mode="aspectFill" @error="failed = true" />
			<view v-else class="avatar center soft">{{ initial }}</view>
			<view class="fill">
				<view class="heading">{{ displayText(user?.name || name || '博主') }}</view>
				<view v-if="full && user" class="info">{{ [user.redId && 'haok 号：' + user.redId, user.ipLocation].filter(Boolean).join(' · ') }}</view>
				<view v-if="!full && user?.stats" class="info">{{ meta({ 粉丝:user.stats.fans, 获赞:user.stats.likes, 笔记:user.stats.notes }) }}</view>
			</view>
			<hako-icon v-if="!full" name="next" color="#71717a" :size="16" />
		</view>
		<view v-if="user?.desc" class="intro" :class="{ brief: !full }">{{ displayText(user.desc) }}</view>
		<view v-if="full && user?.tags.length" class="chips">
			<text v-for="tag in user.tags" :key="tag" class="tag soft">{{ displayText(tag) }}</text>
		</view>
		<view v-if="full" class="row audience">
			<view class="row fill metrics">
				<view v-for="stat in stats" :key="stat.label" class="stat">
					<view class="number">{{ stat.value }}</view>{{ stat.label }}
				</view>
			</view>
			<slot />
		</view>
	</view>
</template>
<script setup lang="ts">
	import { computed, ref, watch, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { mediaUrl, type Profile } from '@/api/xhs'
	import { displayText, amount, meta } from '@/utils/xhs'
	const props = defineProps({ user: Object as PropType<Profile>, name: String, full: Boolean })
	const failed = ref(false)
	watch(() => props.user?.avatar, () => { failed.value = false })
	const stats = computed(() => {
		const s = props.user?.stats
		if (!s) return []
		return Object.entries({ 粉丝: s.fans, 获赞: s.likes, 笔记: s.notes })
			.flatMap(([label, value]) => value == null ? [] : [{ label, value: amount(value) }])
	})
	const initial = computed(() => Array.from(props.user?.name || props.name || '博')[0])
</script>
<style scoped>
	.profile { overflow-wrap: anywhere; }
	.bio { gap: 12px; }
	.bio .avatar { width: 52px; height: 52px; flex: none; }
	.info { color: #71717a; font-size: 13px; margin-top: 4px; }
	.intro { margin-top: 12px; line-height: 1.65; font-size: 14px; white-space: pre-wrap; }
	.full .avatar { width: 72px; height: 72px; border-width: 3px; box-shadow: 0 3px 12px #24436916; }
	.full .heading { font-size: 21px; font-weight: 700; line-height: 1.35; }
	.full .info { margin-top: 6px; }
	.full .intro { margin-top: 16px; font-size: 15px; }
	.audience { gap: 12px; margin-top: 20px; }
	.metrics { justify-content: space-around; max-width: 260px; }
	.stat { color: #71717a; text-align: center; font-size: 12px; }
	.number { font-weight: 650; font-size: 17px; line-height: 24px; color: #18181b; margin-bottom: 2px; }
	@media (max-width: 360px) {
		.number { font-size: 15px; }
		.audience { gap: 6px; }
	}
	.brief { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.chips { margin-top: 12px; }
	.tag { font-size: 13px; border-radius: 16px; padding: 4px 10px; }
</style>
