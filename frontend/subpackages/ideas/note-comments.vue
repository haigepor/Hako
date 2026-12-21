<template>
	<view class="discussion">
		<view class="section-title">
			<view class="title-mark">原笔记评论</view>
			<text class="total">· {{ count }}</text>
		</view>
		<view v-if="reported !== count" class="hint">原页标注 {{ reported }} 条，当前可见 {{ count }} 条（含回复）</view>
		<view v-for="(group,i) in groups" :key="i" class="thread">
			<view class="comment-line">
				<view class="face" aria-hidden="true">
					<image class="portraits" lazy-load :src="artwork + 'ideas/portraits.png'" :style="portrait(i)" />
				</view>
				<view class="message"><hako-comment-text :text="displayText(group.text)" /></view>
			</view>
			<view v-if="group.replies.length" class="nested">
				<view v-for="(reply,j) in group.replies.slice(0,group.shown)" :key="j" class="comment-line reply">
					<view class="face" aria-hidden="true">
						<image class="portraits" lazy-load :src="artwork + 'ideas/portraits.png'" :style="portrait(i,j)" />
					</view>
					<view class="message"><hako-comment-text :text="displayText(reply)" nested /></view>
				</view>
				<view v-if="group.replies.length > preview" class="row reply-actions">
					<button v-if="group.shown < group.replies.length" class="toggle" hover-class="none"
						:aria-expanded="group.shown > preview" @click="group.shown += 8">
						{{ group.shown === preview ? '展开回复' : '更多回复' }}（{{ group.replies.length - group.shown }}）
						<hako-icon name="down" :size="14" color="#845c17" />
					</button>
					<button v-if="group.shown > preview" class="toggle" hover-class="none" @click="group.shown = preview">
						收起回复<view class="chevron up"><hako-icon name="down" :size="14" color="#845c17" /></view>
					</button>
				</view>
			</view>
		</view>
		<hako-skeleton v-if="loading && !groups.length" layout="comment" label="正在加载评论" />
		<hako-comments-loading v-else-if="loading" />
		<button v-else-if="failed || next !== null" class="toggle more" hover-class="none" @click="load">
			{{ failed ? '评论加载失败，点此重试' : '查看更多评论' }}
			<hako-icon v-if="!failed" name="down" :size="15" color="#845c17" />
		</button>
		<view v-else-if="!groups.length" class="hint status">暂无可见评论</view>
	</view>
</template>

<script setup lang="ts">
	import HakoCommentText from '@/components/hako-comment-text/hako-comment-text.vue'
	import HakoCommentsLoading from '@/components/hako-comments-loading/hako-comments-loading.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { artwork } from '@/utils/artwork'
	import { displayText } from '@/utils/xhs'
	import { ref, onMounted } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { comments } from '@/api/ideas'

	const props = defineProps<{ id:string; count:number; reported:number }>()
	type Thread = Awaited<ReturnType<typeof comments>>['items'][number] & { shown: number }
	const preview = 1
	const groups = ref<Thread[]>([])
	const next = ref<number | null>(props.count ? 0 : null)
	const loading = ref(false)
	const failed = ref(false)
	onMounted(load)

	// 头像只表示楼层位置，不关联用户身份。图集为 4 列 3 行，回复避开本楼头像。
	function portrait(floor: number, reply?: number) {
		const offset = reply === undefined ? 0 : reply % 11 + 1
		const slot = (props.id.charCodeAt(props.id.length - 1) + floor * 5 + offset) % 12
		return { left: -(slot % 4) * 100 + '%', top: -Math.floor(slot / 4) * 100 + '%' }
	}

	async function load() {
		if (loading.value || next.value === null) return
		loading.value = true
		failed.value = false
		try {
			const page = await comments(props.id,next.value)
			for (const group of page.items) {
				groups.value.push({
					text: group.text,
					replies: group.replies.map(s => s.replace(/^回复[：:]\s*/, '')),
					shown: preview
				})
			}
			next.value = page.next
		} catch {
			failed.value = true
		} finally {
			loading.value = false
		}
	}
</script>

<style scoped>
	.discussion {
		margin: 0 -16px;
		padding: 6px 16px 0;
		color: #29261f;
		background: linear-gradient(#fff, #fffdf8 76px, #fffdf8 88%, #fff);
	}
	.section-title {
		display: flex;
		align-items: baseline;
		gap: 8px;
		font-size: 22px;
		font-weight: 800;
		line-height: 32px;
	}
	.title-mark { position: relative; z-index: 0; }
	.title-mark::before {
		content: '';
		position: absolute;
		left: -2px;
		right: -3px;
		bottom: 2px;
		height: 9px;
		z-index: -1;
		transform: rotate(-2deg);
		background: #ffe599;
		border-radius: 55% 30% 60% 20%;
	}
	.total { font-size: 20px; }
	.hint { color: #797264; font-size: 13px; line-height: 20px; margin-top: 7px; }
	.status { padding: 12px 0; }
	.thread { padding: 18px 0; }
	.thread + .thread { border-top: 1px dashed #e9e3d8; }
	.comment-line { display: flex; align-items: flex-start; gap: 11px; }
	.face { position: relative; width: 40px; height: 40px; flex-shrink: 0; overflow: hidden; }
	.portraits { position: absolute; width: 400%; height: 300%; }
	.message {
		flex: 1;
		min-width: 0;
		padding: 7px 0;
		font-size: 16px;
		line-height: 26px;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		word-break: break-word;
	}
	.nested { margin: 9px 0 0 51px; padding: 11px 12px; background: #f7f3e9; border-radius: 5px 16px 16px; }
	.reply { gap: 8px; color: #494238; }
	.reply + .reply { margin-top: 9px; }
	.reply .face { width: 28px; height: 28px; }
	.reply .message { font-size: 14px; line-height: 22px; padding: 3px 0; }
	.discussion .toggle {
		min-height: 44px;
		display: flex;
		gap: 7px;
		align-items: center;
		width: 100%;
		color: #845c17;
		font-size: 14px;
		font-weight: 500;
	}
	.reply-actions { gap: 12px; flex-wrap: wrap; margin: 0 0 -8px min(7vw,36px); }
	.nested .toggle { width: auto; gap: 2px; font-size: 13px; }
	.chevron { display: flex; }
	.chevron.up { transform: rotate(180deg); }
	.discussion .more { justify-content: center; background: #fff5d7; border-radius: 22px; }
	@media (max-width: 355px) {
		.nested { margin-left: 22px; }
	}
</style>
