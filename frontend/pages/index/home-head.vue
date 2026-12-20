<template>
	<view class="welcome">
		<view class="row faces">
			<button class="person" hover-class="pressed" @click="personal('space')">
				<image class="avatar" :src="store.avatar" mode="aspectFill" />
				<text class="block ellipsis">{{ store.me }}</text>
			</button>
			<view class="together">
				<button class="center love" aria-label="点亮爱心" hover-class="none" @click="burst">
					<image class="heart" src="/static/life/heart.png" />
					<text class="spark glow-left">✦</text>
					<text class="spark glow-right">✦</text>
					<text class="spark glow-small">✦</text>
					<view v-for="id in bursts" :key="id" class="burst">
						<image v-for="i in 6" :key="i" class="particle" :class="'p' + i" src="/static/life/heart.png" />
					</view>
				</button>
				<button v-if="days" class="duration" :aria-label="'在一起' + days + '天'" @click="personal('space')">
					<view>在一起</view>
					<view class="center days">
						<view class="digits accent" :class="{ compact: days > 999 }" aria-hidden="true">
							<view v-for="(digit, index) in digits" :key="index" class="reel" :style="{ animationDelay: index * 65 + 'ms' }">
								<text v-for="n in digit" :key="n" class="numeral">{{ n }}</text>
							</view>
						</view>
						<text>天</text>
					</view>
				</button>
				<button v-else class="hint" @click="space.failed ? space.refresh() : personal('space')">
					{{ !space.signedIn ? '登录 Hako' : space.failed ? '重新加载空间' : space.pair === undefined ? '正在加载' : space.pair ? '设置纪念日' : '邀请另一半' }}
				</button>
			</view>
			<button class="person" hover-class="pressed" @click="personal('space')">
				<image v-if="space.pair" class="avatar" :src="space.partnerAvatar" mode="aspectFill" />
				<view v-else class="avatar center invite-face"><hako-icon name="add" :color="theme.accent" :size="28" /></view>
				<text class="block ellipsis">{{ store.partner }}</text>
			</button>
		</view>
		<view class="tools">
			<button v-for="tool in tools" :key="tool.id" class="tool" :class="tool.id" hover-class="pressed" @click="open(tool.id)">
				<view class="art"><image class="tool-art" src="/static/life/idea-tools.webp" mode="scaleToFill" /></view>
				<view class="title">{{ tool.title }}</view>
				<view class="caption ellipsis">{{ tool.caption }}</view>
			</button>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { computed, onUnmounted, ref, watch } from 'vue'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { kitchen, personal } from '@/utils/navigation'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { toolboxSummary } from '@/api/toolbox'
	import { storyOrders } from '@/api/story-editor'
	import { today } from '@/api/kitchen'

	const props = defineProps<{ shown: number }>()
	const space = useSpace()
	const store = useDinner()
	const { theme } = useTheme()
	const days = computed(() => space.pair?.daysTogether)
	const digits = computed(() => String(days.value ?? '').split('').map(digit =>
		[7, 8, 9, 0].map(offset => (Number(digit) + offset) % 10)
	))
	const bursts = ref<number[]>([])
	let sequence = 0
	let clearBursts: ReturnType<typeof setTimeout>
	function burst() {
		// 微信端用带独立 key 的列表项重播动画，连续轻点不会中断上一组。
		bursts.value = [...bursts.value.slice(-2), ++sequence]
		clearTimeout(clearBursts)
		clearBursts = setTimeout(() => { bursts.value = [] }, 900)
	}
	onUnmounted(() => clearTimeout(clearBursts))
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
		const trip = id === 'travel' && summary.value?.trip
		uni.navigateTo({ url: '/subpackages/' + id + '/index' + (trip ? '?tripId=' + encodeURIComponent(trip.id) : '') })
	}
</script>

<style scoped>
	.welcome { padding: 0 12px; color: #18181b; }
	.faces { width: min(100%, 370px); margin: 0 auto 14px; justify-content: center; gap: 6px; text-align: center; font-weight: 600; font-size: 13px; }
	.faces .person { width: 24%; max-width: 92px; min-width: 0; text-align: center; }
	.person .avatar { width: min(16vw, 64px); height: min(16vw, 64px); margin: 0 auto 4px; background: #eaf3ff; box-shadow: 0 3px 10px #4279b524; }
	.together { width: 33%; min-width: 98px; }
	.together .love { position: relative; height: 44px; overflow: visible; margin-top: -5px; z-index: 1; }
	.heart { width: 23px; height: 19px; animation: heartbeat 2.25s ease-in-out infinite; }
	.spark { position: absolute; font-size: 16px; color: #ffbf36; text-shadow: 0 0 5px white; animation: twinkle 2.25s ease-in-out infinite; }
	.glow-left { right: calc(50% + 18px); top: 8px; }
	.glow-right { left: calc(50% + 18px); top: 13px; animation-delay: -.75s; }
	.glow-small { right: calc(50% + 31px); top: 19px; animation-delay: -1.5s; font-size: 12px; }
	.burst { position: absolute; inset: 0; pointer-events: none; }
	.particle { position: absolute; left: calc(50% - 6px); top: 17px; width: 12px; height: 10px; animation: scatter 780ms ease-out both; opacity: 0; }
	.p1 { --dx: -53px; --dy: -16px; }
	.p2 { --dx: -24px; --dy: -28px; animation-delay: 60ms; }
	.p3 { --dx: 22px; --dy: -30px; }
	.p4 { --dx: 54px; --dy: -18px; animation-delay: 80ms; }
	.p5 { --dx: -45px; --dy: 16px; }
	.p6 { --dx: 43px; --dy: 14px; animation-delay: 40ms; }
	@keyframes scatter {
		from { opacity: 1; transform: scale(.45); }
		40% { opacity: 1; }
		to { transform: translate(var(--dx),var(--dy)) rotate(24deg) scale(1.15); opacity: 0; }
	}
	@keyframes heartbeat {
		0%, 38%, 100% { transform: scale(1); }
		12% { transform: scale(1.23); }
		21% { transform: scale(1.03); }
		28% { transform: scale(1.14); }
	}
	@keyframes twinkle {
		0%, 100% { opacity: .35; transform: scale(.65); }
		45% { opacity: 1; transform: scale(1.18); }
	}
	.together .duration { margin-top: -6px; text-align: center; font-size: 14px; }
	.together .hint { font-size: 14px; min-height: 44px; text-align: center; }
	.days { gap: 4px; white-space: nowrap; font-size: 17px; }
	.digits { display: flex; height: 1.15em; overflow: hidden; font-size: min(9vw,36px); font-weight: 800; font-variant-numeric: tabular-nums; }
	.digits.compact { font-size: min(6.5vw,26px); }
	.reel { transform: translateY(-300%); animation: roll 660ms cubic-bezier(.22,.7,.25,1) backwards; }
	.numeral { display: block; height: 1.15em; line-height: 1.15; }
	@keyframes roll { from { transform: translateY(0); } to { transform: translateY(-300%); } }
	.tools { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; }
	.tools .tool {
		position: relative; display: flex; flex-direction: column; justify-content: center; align-items: flex-start;
		height: min(19vw, 86px); padding: 0 0 0 12px; border-radius: 17px;
		box-shadow: inset 0 0 0 1px #ffffffbd, 0 4px 12px #3343670a;
	}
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
