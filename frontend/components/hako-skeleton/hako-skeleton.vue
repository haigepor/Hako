<template>
	<view class="placeholders" :class="layout" :aria-label="label" aria-busy="true">
		<template v-if="layout === 'feed' || layout === 'grid' || layout === 'feed-card'">
			<view v-for="(column, side) in layout === 'feed-card' ? [[112]] : columns" :key="side" class="column">
				<view v-for="(ratio, index) in column" :key="index" class="card">
					<view class="shade" :style="{ paddingTop: ratio + '%' }" />
					<view class="copy">
						<view class="shade line" />
						<view v-if="(side + index) % 2 === 0" class="shade short line" />
						<view class="byline"><view class="shade face" /><view class="shade line short" /><view class="shade mark" /></view>
					</view>
				</view>
			</view>
		</template>
		<template v-else-if="layout === 'note' || layout === 'video'">
			<view class="shade media" />
			<view class="copy">
				<view class="shade line title" />
				<view v-for="i in 3" :key="i" class="shade line" :class="{ short: i === 3 }" />
			</view>
			<view class="actions"><view v-for="i in 3" :key="i" class="shade face" /><view class="shade submit" /></view>
		</template>
		<template v-else>
			<view v-if="layout === 'ledger' || layout === 'dates' || layout === 'journal' || layout === 'menu'" class="summary">
				<view class="shade line short" /><view class="shade amount" /><view class="shade line" />
				<view class="shade art" />
			</view>
			<view v-if="layout === 'ledger' || layout === 'dates'" class="byline">
				<view v-for="i in 3" :key="i" class="shade tab" />
			</view>
			<view v-if="layout !== 'journal'">
				<view v-for="i in rows" :key="i" class="placeholder">
					<view class="shade tile" />
					<view class="lines"><view class="shade line" /><view class="shade line short" /></view>
					<view v-if="layout === 'ledger' || layout === 'dates'" class="shade number" />
				</view>
			</view>
		</template>
	</view>
</template>

<script setup lang="ts">
	withDefaults(defineProps<{
		label: string
		rows?: number
		layout?: 'list' | 'feed' | 'grid' | 'feed-card' | 'note' | 'video' | 'ledger' | 'dates' | 'menu' | 'journal' | 'dish' | 'comment' | 'profile'
	}>(), { rows: 3, layout: 'list' })
	const columns = [[125, 96, 112], [85, 125, 116]]
</script>

<style scoped>
	.placeholders { box-sizing: border-box; width: 100%; padding: 16px; pointer-events: none; }
	.shade { background: #e8edf4; border-radius: 10px; animation: breathe 1.4s ease-in-out infinite alternate; }
	.placeholder, .byline, .actions { display: flex; align-items: center; gap: 12px; }
	.placeholder { padding: 14px; border-radius: 20px; background: #ffffffd9; }
	.placeholder + .placeholder { margin-top: 12px; }
	.tile { width: 48px; height: 48px; border-radius: 14px; }
	.lines { flex: 1; }
	.line { width: 78%; height: 13px; }
	.line + .line { margin-top: 9px; }
	.short { width: 46%; height: 10px; }
	.title { height: 19px; margin-bottom: 18px; }
	.feed, .grid, .feed-card { display: flex; align-items: flex-start; gap: 11px; padding: 0; }
	.column { flex: 1; min-width: 0; }
	.card { border-radius: 16px; background: white; overflow: hidden; margin-bottom: 12px; }
	.card > .shade { border-radius: 0; }
	.copy { padding: 12px 10px; }
	.byline { gap: 7px; margin-top: 11px; }
	.face { width: 22px; height: 22px; border-radius: 50%; }
	.mark { margin-left: auto; width: 14px; height: 16px; border-radius: 4px; }
	.note, .video, .journal, .comment, .dish { padding: 0; }
	.note, .video { background: white; min-height: 85vh; }
	.media { height: min(125vw,600px,58vh); border-radius: 0; }
	.note .copy, .video .copy { padding: 20px 16px; }
	.actions { justify-content: space-between; padding: 14px 16px; }
	.submit { width: 46%; height: 44px; border-radius: 24px; }
	.video { background: #0a0a0b; }
	.video .shade { background: #202124; }
	.video .media { height: 60vh; }
	.summary { position: relative; background: white; padding: 22px 20px; border-radius: 23px; margin-bottom: 12px; }
	.summary .line { width: 52%; }
	.summary .short { width: 26%; }
	.amount { height: 28px; width: 41%; margin: 14px 0; }
	.art { position: absolute; right: 6%; top: 17%; width: 28%; height: 66%; border-radius: 20px; }
	.journal .summary { box-sizing: border-box; height: 155px; margin: 0; }
	.tab { flex: 1; height: 35px; margin-bottom: 14px; border-radius: 20px; }
	.number { width: 54px; height: 18px; }
	.ledger .summary { min-height: 130px; }
	.ledger .tile, .comment .tile, .profile .tile { border-radius: 50%; width: 36px; height: 36px; }
	.comment .placeholder { padding: 12px 0; }
	.dish .tile { width: 32%; height: 78px; }
	.dish .placeholder { padding: 9px; gap: 9px; }
	@keyframes breathe { to { opacity: .48; } }
	@media (prefers-reduced-motion: reduce) { .shade { animation: none; } }
</style>
