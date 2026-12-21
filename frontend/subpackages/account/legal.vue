<template>
	<view class="life legal" :style="{ '--accent': theme.accent, '--tint': theme.tint, '--sky': theme.sky, '--wash': theme.tint }">
		<hako-header :title="scrolled ? doc.title : ''" :raised="scrolled" />
		<scroll-view class="reader" scroll-y scroll-with-animation :show-scrollbar="false" :scroll-into-view="anchor"
			@scroll="scrolled = $event.detail.scrollTop > 80">
			<view id="start" class="paper">
				<view class="cover between">
					<view>
						<view class="headline">{{ doc.title }}</view>
						<view class="edition">Hako · 审阅版</view>
					</view>
					<image v-if="isPrivacy" class="illustration" :src="artwork + 'account/privacy.png'" mode="aspectFit" aria-hidden="true" />
					<image v-else class="illustration" :src="artwork + 'account/login.png'" mode="aspectFit" aria-hidden="true" />
				</view>
				<view class="panel shortcuts">
					<template v-for="(chapter, index) in doc.chapters" :key="chapter.title">
						<button v-if="chapter.shortcut" class="shortcut row" hover-class="none" @click="jump(index)">
							<view class="tile center"><hako-icon :name="chapter.shortcut.icon" :color="theme.accent" :size="19" /></view>
							<text class="fill">{{ chapter.shortcut.label }}</text>
							<hako-icon name="next" :size="16" color="#858995" />
						</button>
					</template>
				</view>
				<view class="panel article">
					<view v-for="(chapter, index) in doc.chapters" :id="'part-' + index" :key="chapter.title" class="chapter">
						<view class="section-title">{{ chapter.title }}</view>
						<text v-if="chapter.highlight" class="highlight" user-select>{{ chapter.highlight }}</text>
						<text v-for="paragraph in chapter.paragraphs" :key="paragraph" class="paragraph" user-select>{{ paragraph }}</text>
					</view>
					<button class="feedback row" hover-class="none" @click="personal('feedback')">
						<hako-icon name="chat" :color="theme.accent" />
						<text class="fill">意见反馈</text>
						<text class="muted">登录后提交</text>
						<hako-icon name="next" :size="16" color="#858995" />
					</button>
				</view>
				<button class="to-top center" hover-class="none" @click="jump()">
					<view class="up"><hako-icon name="down" :size="16" color="#52525b" /></view>回到顶部
				</button>
			</view>
		</scroll-view>
		<view class="toolbar row">
			<button class="toc-btn center" hover-class="none" @click="showContents = true">
				<hako-icon name="bars" :size="20" />目录
			</button>
			<button class="pill fill switch-doc" hover-class="none" @click="account('legal', isPrivacy ? '' : 'type=privacy', true)">
				查看{{ isPrivacy ? terms.title : privacy.title }}<hako-icon name="arrow" :size="17" color="#fff" />
			</button>
		</view>
		<hako-sheet v-if="showContents" :title="doc.title + '目录'" @close="showContents = false">
			<button v-for="(chapter, index) in doc.chapters" :key="chapter.title" class="chapter-link row"
				hover-class="none" @click="jump(index)">
				<text class="fill">{{ chapter.title }}</text><hako-icon name="next" color="#858995" :size="16" />
			</button>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { computed, nextTick, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { useTheme } from '@/composables/useTheme'
	import { account, personal } from '@/utils/navigation'
	import { privacy, terms } from './legal-copy'

	const { theme } = useTheme()
	const isPrivacy = ref(false)
	const doc = computed(() => isPrivacy.value ? privacy : terms)
	const anchor = ref('')
	const scrolled = ref(false)
	const showContents = ref(false)
	onLoad(query => { isPrivacy.value = query?.type === 'privacy' })

	async function jump(index?: number) {
		showContents.value = false
		// 先清空锚点，手动滚走后仍可再次跳到同一节。
		anchor.value = ''
		await nextTick()
		anchor.value = index === undefined ? 'start' : 'part-' + index
	}
</script>

<style scoped>
	.legal {
		display: flex; flex-direction: column; height: 100vh; overflow: hidden;
		background: linear-gradient(175deg, var(--sky), var(--color-background) 320px);
		color: var(--color-foreground);
	}
	.reader { flex: 1; min-height: 0; height: 0; }
	.paper { padding: 0 16px; }
	.cover { padding: 0 4px 12px 8px; }
	.headline { font-size: 29px; font-weight: 700; line-height: 1.3; }
	.edition { margin-top: 6px; font-size: 14px; color: #525967; }
	.illustration { width: min(34vw, 138px); height: 104px; }
	.shortcuts { padding: 3px 16px; }
	.shortcuts .shortcut { width: 100%; min-height: 58px; gap: 11px; font-size: 15px; font-weight: 500; line-height: 22px; }
	.shortcut + .shortcut, .chapter + .chapter, .chapter-link + .chapter-link { border-top: 1px solid var(--line); }
	.tile { flex: none; width: 33px; height: 33px; border-radius: 11px; background: var(--wash); }
	.article { margin-top: 14px; padding: 0 19px 14px; }
	.chapter { padding: 21px 0; }
	.section-title { font-size: 18px; line-height: 26px; font-weight: 650; }
	.paragraph, .highlight { display: block; margin-top: 12px; font-size: 15px; line-height: 1.8; color: #41414b; }
	.highlight {
		background: var(--wash); border-radius: 14px; padding: 12px 14px;
		color: var(--ink); font-weight: 550;
	}
	.article .feedback { width: 100%; gap: 9px; min-height: 52px; border-top: 1px solid var(--line); font-weight: 600; }
	.legal .to-top { margin: 4px auto; gap: 6px; min-height: 52px; color: #52525b; font-size: 14px; }
	.up { transform: rotate(180deg); }
	.toolbar {
		background: white; box-shadow: 0 -3px 18px #1d263309; gap: 12px;
		padding: 10px 16px max(12px, env(safe-area-inset-bottom));
	}
	.toolbar .toc-btn { gap: 6px; border-radius: 24px; width: 31%; height: 46px; background: #f2f3f5; font-weight: 600; }
	.toolbar .switch-doc { height: 46px; font-size: 15px; }
	.legal .chapter-link { width: 100%; min-height: 51px; font-size: 16px; }
	@media (max-width: 350px) {
		.paper { padding: 0 12px; }
		.shortcuts { padding: 2px 12px; }
		.shortcuts .shortcut { gap: 8px; }
		.article { padding: 0 15px 12px; }
	}
</style>
