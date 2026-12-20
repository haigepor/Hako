<template>
	<view>
		<hako-skeleton v-if="busy && !users.length" layout="profile" label="正在查找博主" />
		<button v-for="user in users" :key="user.id" class="row person" hover-class="none" @click="openXhs('author', user.id)">
			<image lazy-load v-if="user.avatar" class="avatar" :src="mediaUrl(user.avatar)" mode="aspectFill" />
			<view v-else class="avatar soft center">{{ user.name.slice(0,1) }}</view>
			<view class="fill">
				<view class="row">
					<text class="ellipsis name">{{ displayText(user.name) }}</text>
					<text v-if="user.verified" class="verified accent">已认证</text>
				</view>
				<view v-if="user.redId" class="line">haok 号：{{ user.redId }}</view>
				<view class="line">{{ meta({ 粉丝:user.fans, 笔记:user.noteCount }) }}</view>
				<view v-if="user.subtitle && !displayText(user.subtitle).startsWith('haok号')" class="line">{{ displayText(user.subtitle) }}</view>
			</view>
			<hako-icon name="next" :size="15" color="#71717a" />
		</button>
		<button hover-class="none" v-if="more || failed || busy" class="center touch accent" :disabled="busy" @click="load">
			{{ busy ? '正在找博主…' : failed ? '暂时找不到博主，点此重试' : '加载更多博主' }}
		</button>
		<view v-else-if="!users.length" class="center touch muted">没有找到相关博主</view>
	</view>
</template>
<script setup lang="ts">
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { ref, watch } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { mediaUrl, usersSearch, type UserCard } from '@/api/xhs'
	import { unique } from '@/composables/useXhsDiscovery'
	import { displayText, meta, openXhs } from '@/utils/xhs'

	const props = defineProps<{ query: string; exclude?: string }>()
	const users = ref<UserCard[]>([])
	const more = ref(false)
	const busy = ref(false)
	const failed = ref(false)
	let page = 1
	let revision = 0
	watch(() => props.query, () => {
		users.value = []
		page = 1
		busy.value = false
		void load()
	}, { immediate: true })

	async function load() {
		if (busy.value) return
		const current = ++revision
		busy.value = true
		failed.value = false
		try {
			const result = await usersSearch(props.query, page)
			if (current !== revision) return
			if (result.source === 'archive') {
				failed.value = true
				return
			}
			users.value = unique([...users.value, ...result.items]).filter(item => item.id !== props.exclude)
			more.value = result.hasMore && page < 20
			page++
		} catch {
			if (current === revision) failed.value = true
		} finally {
			if (current === revision) busy.value = false
		}
	}
</script>
<style scoped>
	.person.row { width: 100%; gap: 12px; padding: 16px 0; text-align: left; border-bottom: 1px solid var(--line); }
	.person .avatar { width: 52px; height: 52px; }
	.person .name { font-weight: 600; }
	.verified { margin-left: 6px; flex: none; font-size: 12px; }
	.line { color: #71717a; font-size: 13px; margin-top: 3px; overflow-wrap: anywhere; }
	button.touch { width: 100%; }
</style>
