<template>
	<view class="life author" :style="{ '--accent': theme.accent }">
		<view class="masthead">
			<image class="sky" src="/static/life/home-sky.jpg" mode="aspectFill" aria-hidden="true" />
			<hako-header title="博主主页" />
			<view v-if="user" class="bio">
				<xhs-profile :user="user" full>
					<button v-if="user.name" class="row touch similar" hover-class="none" @click="similar = true">
						<hako-icon name="users" :size="17" :color="theme.accent" />找相似博主
					</button>
				</xhs-profile>
			</view>
		</view>
		<template v-if="user">
			<view class="collection"><author-notes :key="notesVersion" :author-id="user.id" /></view>
			<hako-sheet v-if="similar" title="相似博主" @close="similar = false">
				<scroll-view scroll-y class="matches">
					<hako-xhs-users :query="user.name.slice(0,80)" :exclude="user.id" />
				</scroll-view>
			</hako-sheet>
		</template>
		<hako-empty v-else-if="error" failed :title="error" action="重新加载" @action="load" />
		<hako-skeleton v-else layout="profile" label="正在加载博主资料" />
	</view>
</template>
<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoXhsUsers from '@/components/hako-xhs-users/hako-xhs-users.vue'
	import { useTheme } from '@/composables/useTheme'
	import { userInfo, type Profile } from '@/api/xhs'
	import { profileError } from './use-xhs-page'
	import XhsProfile from './xhs-profile.vue'
	import AuthorNotes from './author-notes.vue'

	const { theme } = useTheme()
	const user = ref<Profile>()
	const error = ref('')
	const similar = ref(false)
	let id = ''
	onLoad(query => {
		id = query?.id || ''
		void load()
	})
	async function load() {
		error.value = ''
		try {
			user.value = (await userInfo(id)).user
		} catch (err) {
			error.value = profileError(err)
		}
	}

	const notesVersion = ref(0)
	usePullRefresh(async () => {
		await load()
		if (!error.value) notesVersion.value++
	})
</script>
<style scoped>
	.author { padding-bottom: var(--safe); --ink: #18181b; }
	.masthead { position: relative; background: white; overflow: hidden; }
	.sky, .masthead::after { position: absolute; top: 0; left: 0; width: 100%; height: 184px; pointer-events: none; }
	.masthead::after { content: ''; height: 186px; background: linear-gradient(#ffffff66, #fff 96%); }
	.bio { position: relative; z-index: 1; padding: 16px 20px 20px; }
	.bio .similar {
		gap: 5px; padding: 0 12px; border-radius: 24px; background: var(--tint);
		color: var(--accent); font-size: 13px; font-weight: 600; white-space: nowrap;
	}
	.collection { padding: 20px 12px; }
	.matches { height: 58vh; }
</style>
