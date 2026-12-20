<template>
	<view class="progress" :class="{ batch: count > 1 }">
		<view class="art" aria-hidden="true">
			<view class="pocket">
				<view class="lining" />
				<view class="slip" />
				<view :key="current" class="paper" :class="{ lifting: !recognizing }">
					<view class="currency">¥</view>
					<view class="items">
						<view class="item" /><view class="item short" /><view class="item" />
					</view>
					<view v-if="recognizing" class="beam" />
				</view>
				<view class="fold"><view class="stitches" /></view>
				<view class="tab" />
			</view>
		</view>
		<view class="headline">
			{{ recognizing ? (retry ? '正在重新识别' : '正在识别账单') : retry ? '正在读取凭证' : '正在上传凭证' }}
			<text v-if="count > 1" class="counter">{{ current }} / {{ count }}</text>
		</view>
		<view class="caption">{{ recognizing ? '提取实付金额，匹配商品分类' : '请留在此页，稍后自动开始识别' }}</view>
		<view v-if="count === 1" class="original" role="button" aria-label="放大查看凭证"
			hover-class="none" @click="emit('preview')">
			<view class="thumbnail"><hako-photo :src="src" mode="aspectFit" eager /></view>
			<view class="zoom"><hako-icon name="overview" :size="14" color="#656e7e" />查看凭证</view>
		</view>
		<view class="note">
			{{ stopped ? '处理完这张后停止' : auto ? '符合条件的账单会自动入账，可撤销' : '核对并确认后才会入账' }}
		</view>
	</view>
</template>

<script setup lang="ts">
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'

	const emit = defineEmits<{ preview: [] }>()
	defineProps<{
		src: string
		recognizing: boolean
		retry: boolean
		auto: boolean
		stopped: boolean
		current: number
		count: number
	}>()
</script>

<style scoped>
	.progress {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		box-sizing: border-box;
		min-height: calc(100vh - 100px);
		padding: clamp(16px,7vh,80px) 0 var(--safe);
	}
	.art { position: relative; width: 180px; height: 178px; }
	.pocket { position: absolute; inset: 0; height: 178px; }
	.lining, .fold {
		position: absolute;
		left: 18px;
		bottom: 10px;
		width: 144px;
		border-radius: 16px;
	}
	.lining {
		height: 98px;
		background: linear-gradient(145deg,#62cdb6,#13867c 65%);
		box-shadow: inset 0 3px 0 #a8f3d9, 0 14px 18px -9px #14736742;
	}
	.slip {
		position: absolute;
		top: 48px;
		left: 83px;
		width: 68px;
		height: 88px;
		border-radius: 10px;
		background: linear-gradient(125deg,#ffdf8c,#ffb442);
		transform: rotate(14deg);
	}
	.paper {
		position: absolute;
		left: 36px;
		top: 9px;
		width: 99px;
		height: 136px;
		border-radius: 10px;
		transform: rotate(-6deg);
		background: linear-gradient(160deg,#fff 45%,#e5f1f6);
		box-shadow: 0 3px 12px #1143731c, inset 0 0 0 1px #ffffffd9;
		overflow: hidden;
	}
	.currency {
		width: 28px;
		margin: 13px auto 10px;
		font: bold 19px/28px Arial,sans-serif;
		color: #149883;
		background: #d9f8ee;
		border-radius: 50%;
	}
	.items { margin: 0 14px; border-top: 1px dashed #c9dce2; }
	.item { margin-top: 8px; height: 4px; border-radius: 2px; background: linear-gradient(90deg,#d1e1e7 54%,transparent 54% 74%,#b7d0da 74%); }
	.item.short { background: linear-gradient(90deg,#d1e1e7 35%,transparent 35% 74%,#b7d0da 74%); }
	.lifting { animation: lift 1.8s ease-in-out infinite; }
	@keyframes lift {
		0%, 100% { transform: translateY(9px) rotate(-6deg); }
		52% { transform: translateY(0) rotate(-6deg); }
	}
	.beam {
		position: absolute;
		top: 0;
		width: 100%;
		height: 2px;
		background: linear-gradient(90deg,transparent,#22c7a9 14%,#22c7a9 86%,transparent);
		animation: scan 2.2s ease-in-out infinite;
	}
	@keyframes scan {
		0% { transform: translateY(2px); opacity: 0; }
		15%, 80% { opacity: 1; }
		100% { transform: translateY(90px); opacity: 0; }
	}
	.fold {
		height: 72px;
		background: linear-gradient(145deg,#91edcf,#49ceb0 55%,#24aa99);
		box-shadow: inset 0 2px 1px #beffe2, inset 0 -3px 3px #07877542, 0 -3px 6px #0c5f6214;
	}
	.stitches { position: absolute; inset: 7px; border: 1px dashed #e2fff987; border-radius: 11px; }
	.tab {
		position: absolute;
		right: 15px;
		bottom: 32px;
		width: 38px;
		height: 28px;
		border-radius: 14px 5px 5px 14px;
		background: linear-gradient(140deg,#27af98,#0a8a7b);
		box-shadow: inset 0 1px 1px #ffffff80, 0 2px 3px #087e7640;
	}
	.tab::after {
		content: '';
		position: absolute;
		left: 9px;
		top: 9px;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: linear-gradient(135deg,#fff5ac,#ffb52d);
		box-shadow: 0 1px 2px #08645b88;
	}
	.headline { margin: 20px 0 6px; font-size: 22px; line-height: 32px; font-weight: 650; color: var(--ink); }
	.caption, .note { font-size: 14px; line-height: 22px; color: var(--quiet); }
	.original { margin-top: clamp(20px,5vh,52px); }
	.thumbnail {
		width: clamp(108px,16vh,152px);
		height: clamp(130px,21vh,198px);
		padding: 5px;
		border-radius: 14px;
		background: white;
		box-shadow: 0 2px 5px #1b3a5910, 0 8px 24px #1b3a590a;
	}
	.zoom { display: flex; align-items: center; justify-content: center; gap: 5px; margin-top: 10px; font-size: 13px; color: var(--quiet); }
	.note { margin-top: auto; padding: 20px 0 8px; font-size: 13px; }
	@media (max-height: 680px) {
		.progress { padding-top: 12px; }
		.art { height: 132px; }
		.pocket { transform: scale(.74); transform-origin: center top; }
		.headline { margin-top: 12px; }
		.original { margin-top: 20px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.lifting { animation: none; }
		.beam { animation: none; top: 56px; }
	}
	.batch { min-height: 0; padding: 4px 0 20px; }
	.batch .art { height: 102px; }
	.batch .pocket { transform: scale(.56); transform-origin: center top; }
	.batch .headline { margin: 8px 0 4px; font-size: 19px; }
	.batch .note { padding: 2px 0 0; }
	.counter { margin-left: 6px; color: var(--quiet); font-size: 15px; font-weight: 500; }
</style>
