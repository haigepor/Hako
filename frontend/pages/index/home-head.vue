<template>
	<view class="welcome">
		<view class="row faces">
			<button class="person" hover-class="none" @click="personal('space')">
				<image class="avatar" :src="store.avatar" mode="aspectFill" />
				<text class="block ellipsis">{{ store.me }}</text>
			</button>
			<button class="together" hover-class="none" @click="space.failed ? space.refresh() : personal('space')">
				<view class="center love" aria-hidden="true">
					<image v-if="space.pair" class="swallows" mode="aspectFit" src="/static/life/together.png" />
					<space-emblem v-else :state="space.waiting ? 'waiting' : 'invite'" />
				</view>
				<view v-if="days" class="duration" :aria-label="'在一起' + days + '天'">
					<view>在一起</view>
					<view class="center days">
						<view class="digits accent" :class="{ compact: days > 999 }" aria-hidden="true">
							<text class="numeral">{{ days }}</text>
						</view>
						<text>天</text>
					</view>
				</view>
				<view v-else class="hint">
					{{ !space.signedIn ? '登录 Hako' : space.failed ? '重新加载空间' : space.pair === undefined ? '正在加载' : space.pair ? '设置纪念日' : space.waiting ? '等待对方加入' : '邀请另一半' }}
				</view>
			</button>
			<button class="person" hover-class="none" @click="personal('space')">
				<image v-if="space.pair" class="avatar" :src="space.partnerAvatar" mode="aspectFill" />
				<view v-else class="avatar center invite-face"><hako-icon :name="space.waiting ? 'time' : 'add'" :color="theme.accent" :size="28" /></view>
				<text class="block ellipsis">{{ store.partner }}</text>
			</button>
		</view>
		<view class="tools">
			<button v-for="tool in tools" :key="tool.id" class="tool" :class="tool.id" hover-class="none" @click="open(tool.id)">
				<view class="art"><image class="tool-art" :src="artwork + 'life/idea-tools.webp'" mode="scaleToFill" /></view>
				<view class="title">{{ tool.title }}</view>
				<view class="caption ellipsis">{{ tool.caption }}</view>
			</button>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { computed, ref, watch } from 'vue'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { kitchen, personal } from '@/utils/navigation'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import SpaceEmblem from './space-emblem.vue'
	import { toolboxSummary } from '@/api/toolbox'
	import { storyOrders } from '@/api/story-editor'
	import { today } from '@/api/kitchen'

	const props = defineProps<{ shown: number }>()
	const space = useSpace()
	const store = useDinner()
	const { theme } = useTheme()
	const days = computed(() => space.pair?.daysTogether)
	const summary = ref<Awaited<ReturnType<typeof toolboxSummary>>>()
	const dishes = ref(0)
	const hideBalance = ref(true)

	watch([() => store.scope, () => props.shown], ([id], previous, cleanup) => {
		if (previous[0] !== id) {
			summary.value = undefined
			dishes.value = 0
		}
		hideBalance.value = uni.getStorageSync('hako:hide-balance') === true
		if (!id) return
		let active = true
		cleanup(() => { active = false })
		toolboxSummary(id).then(data => {
			if (active) summary.value = data
		}).catch(() => { if (active) summary.value = undefined })
		// 首页不调用打开共享菜单的 POST；只取当天已选菜的晚餐。
		storyOrders(id, 0, { limit: 1, slot: 'dinner' }).then(([menu]) => {
			if (active) dishes.value = menu?.mealDate === today() ? menu.dishes.length : 0
		}).catch(() => { if (active) dishes.value = 0 })
	}, { immediate: true })

	const tools = computed(() => {
		const count = space.demo ? store.selected.length : dishes.value
		const date = summary.value?.next
		const ledger = summary.value && !hideBalance.value ? '本月 ¥' + (summary.value.netCents / 100).toFixed(2) : '记一笔'
		return [
			{ id: 'cook', title: '双人厨房', caption: count ? '今晚已选 ' + count + ' 道菜' : '今晚吃什么' },
			{ id: 'ledger', title: '双人账本', caption: ledger },
			{ id: 'dates', title: '纪念日', caption: date ? date.title + (date.days ? '还有 ' + date.days + ' 天' : ' · 今天') : '添加重要日子' },
			{ id: 'travel', title: '双人旅行', caption: summary.value?.trip?.title || '找目的地' }
		] as const
	})
	function open(id: (typeof tools.value)[number]['id']) {
		if (id === 'cook') return kitchen('choose')
		if (id !== 'travel' && !store.scope) return personal('space')
		uni.navigateTo({ url: '/subpackages/' + id + '/index' })
	}
</script>

<style scoped>
	.welcome { padding: 4px 12px 0; color: #18181b; }
	.faces { width: min(100%, 370px); margin: 0 auto 24px; justify-content: center; gap: 6px; text-align: center; font-weight: 600; font-size: 13px; }
	.faces .person { width: 24%; max-width: 92px; min-width: 0; text-align: center; }
	.person .avatar { width: min(16vw, 64px); height: min(16vw, 64px); margin: 0 auto 4px; background: var(--tint); box-shadow: 0 3px 10px rgba(24, 24, 27, .08); }
	.faces .together { width: 33%; min-width: 98px; text-align: center; }
	.together .love { height: 44px; }
	.swallows { width: 84px; height: 40px; }
	.together .duration { margin-top: 2px; text-align: center; font-size: 14px; }
	.together .hint { display: inline-block; margin: 6px 0; font-size: 13px; line-height: 28px; padding: 0 10px; border-radius: 16px; background: #ffffffb8; color: #263c60; }
	.days { gap: 4px; white-space: nowrap; font-size: 17px; }
	.digits { display: flex; height: 1.15em; overflow: hidden; font-size: min(9vw,36px); font-weight: 800; font-variant-numeric: tabular-nums; }
	.digits.compact { font-size: min(6.5vw,26px); }
	.numeral { display: block; height: 1.15em; line-height: 1.15; }
	.tools { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 12px 8px; }
	.tools .tool {
		position: relative; display: flex; flex-direction: column; justify-content: center; align-items: flex-start;
		height: min(19vw, 86px); padding: 0 0 0 12px; border-radius: 17px;
		box-shadow: inset 0 0 0 1px #ffffffbd, 0 4px 12px #3343670a;
		transition: transform 140ms var(--out), opacity 140ms ease;
	}
	.tools .tool:active { transform: scale(.975); opacity: .92; }
	.tools .cook { background: linear-gradient(115deg,#fff6ed,#ffe3ce); }
	.tools .ledger { background: linear-gradient(115deg,#f1fbf4,#d4f2e4); }
	.tools .dates { background: linear-gradient(115deg,#fff6fb,#ffdfeb); }
	.tools .travel { background: linear-gradient(115deg,#f1fcff,#c9f1ff); }
	.art { width: min(19vw,86px); position: absolute; right: -2px; top: 0; height: 100%; overflow: hidden; }
	.art .tool-art { width: 200%; height: 200%; position: absolute; top: 0; left: 0; }
	.ledger .tool-art, .travel .tool-art { left: -100%; }
	.dates .tool-art, .travel .tool-art { top: -100%; }
	.title { position: relative; font-size: min(4.35vw,18px); font-weight: 700; }
	.caption { position: relative; font-size: min(3.15vw,13px); margin-top: 2px; color: #656571; max-width: 60%; }
</style>
