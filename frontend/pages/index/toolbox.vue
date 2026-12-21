<template>
	<view class="toolbox" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view class="between group">
			<text>日常生活</text>
			<button class="row edit" hover-class="none" @click="draft = reversed; editing = true">
				<hako-icon name="edit" :size="17" />编辑
			</button>
		</view>
		<view class="cards">
			<view v-for="item in cards" :key="item.id" :class="['tool',item.id]">
				<button class="enter" hover-class="none" @click="open(item.id)">
					<text class="label">{{ item.title }}</text>
					<view v-if="item.id === 'dates'" class="subtitle row">
						<text class="ellipsis">{{ next ? next.title : status || '添加重要日子' }}</text>
						<text v-if="next" class="days">{{ next.days ? '还有 ' + next.days + ' 天' : '今天' }}</text>
					</view>
					<view v-else class="subtitle">{{ status || (hidden ? '本月 ••••' : '本月 ¥' + amount) }}</view>
					<view v-if="item.id === 'ledger'" class="wallet-art"><view class="buckle" /><view class="coin">¥</view></view>
					<view v-else class="object calendar"><image class="object-img calendar-img" :src="artwork + 'life/objects.webp'" /></view>
				</button>
				<button v-if="item.id === 'ledger' && !status" class="center eye" hover-class="none" :aria-label="hidden ? '显示金额' : '隐藏金额'" @click="toggle">
					<hako-icon :name="hidden ? 'eyeOff' : 'eye'" :size="16" color="#475569" />
				</button>
			</view>
		</view>
		<button class="travel" hover-class="none" @click="travel">
			<view class="photo"><image class="photo-img" :src="artwork + 'life/sea.jpg'" mode="aspectFill" /></view>
			<view class="object suitcase"><image class="object-img suitcase-img" :src="artwork + 'life/objects.webp'" /></view>
			<view class="travel-copy">
				<view class="row label">双人旅行<view class="plane"><hako-icon name="plane" :size="17" color="#ce713e" /></view></view>
				<view class="ellipsis subtitle">{{ trip ? trip.title : '找目的地，规划路线' }}</view>
				<view class="row explore">{{ trip ? '查看行程' : '去发现' }}<hako-icon name="arrow" :size="15" color="#914723" /></view>
			</view>
		</button>
		<button hover-class="none" v-if="failed" class="retry accent" @click="refresh">加载失败，点此重试</button>
		<hako-sheet v-if="editing" title="编辑百宝箱" confirm-text="完成" @confirm="save" @close="editing = false">
			<view class="row heading">日常生活<text class="muted">拖动排序</text></view>
			<view v-for="(item,i) in ordered" :key="item.id" class="row setting"
				:class="{ moving: moving === i }" :style="{transform: 'translateY(' + (moving === i ? offset : 0) + 'px)'}">
				<hako-icon :name="item.icon" :color="item.color" :size="26" />
				<text class="fill">{{ item.title }}</text>
				<button hover-class="none" class="center touch" :aria-label="i ? '上移' : '下移'" @touchstart="start($event,i)" @touchmove.stop.prevent="move"
					@touchend="end" @touchcancel="moving = -1" @click="swap">
					<hako-icon name="bars" color="#929baa" />
				</button>
			</view>
			<view class="row heading">待开发<text class="muted">暂不可启用</text></view>
			<view v-for="entry in later" :key="entry.label" class="row setting off">
				<hako-icon :name="entry.icon" :size="22" color="#8296ba" /><text class="fill">{{ entry.label }}</text>
				<switch class="toggle-switch" disabled :checked="false" />
			</view>
		</hako-sheet>
	</view>
</template>
<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { computed, ref, watch, onUnmounted } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { toolboxSummary } from '@/api/toolbox'
	import { useTheme } from '@/composables/useTheme'
	import { useSpace } from '@/stores/space'
	import { personal } from '@/utils/navigation'
	const { theme } = useTheme()
	const props = defineProps<{ shown:number }>()
	const space = useSpace()
	const tools = [
		{ id:'ledger', title:'双人账本', icon:'wallet', color:'#1fb99a' },
		{ id:'dates', title:'纪念日', icon:'calendar', color:'#fa6686' }
	] as const
	const later = [
		{label:'共同待办',icon:'menu'},{label:'家务分工',icon:'home'},{label:'物品在哪',icon:'search'},
		{label:'心愿清单',icon:'gift'},{label:'约会地图',icon:'map'},{label:'帮我选',icon:'swatch'}
	] as const
	const reversed = ref(uni.getStorageSync('hako:dates-first') === true)
	const hidden = ref(uni.getStorageSync('hako:hide-balance') === true)
	const draft = ref(false)
	const editing = ref(false)
	const cards = computed(() => reversed.value ? [...tools].reverse() : tools)
	const ordered = computed(() => draft.value ? [...tools].reverse() : tools)
	const moving = ref(-1)
	const offset = ref(0)
	let y = 0
	let lastDrag = 0
	type Drag = { touches:ArrayLike<{ clientY:number }> }
	function start(event:Drag,i:number) { moving.value = i; offset.value = 0; y = event.touches[0].clientY }
	function move(event:Drag) {
		const min = moving.value ? -50 : 0
		offset.value = Math.max(min,Math.min(min+50,event.touches[0].clientY-y))
	}
	function end() {
		if (Math.abs(offset.value) > 22) { draft.value = !draft.value; lastDrag = Date.now() }
		moving.value = -1
	}
	function swap() { if (Date.now()-lastDrag > 350) draft.value = !draft.value }
	function save() {
		uni.setStorageSync('hako:dates-first',draft.value)
		reversed.value = draft.value
		editing.value = false
	}
	function toggle() {
		hidden.value = !hidden.value
		uni.setStorageSync('hako:hide-balance',hidden.value)
	}

	const scope = computed(() => space.demo ? '' : space.pair?.id)
	const summary = ref<Awaited<ReturnType<typeof toolboxSummary>>>()
	const failed = ref(false)
	const next = computed(() => summary.value?.next)
	const trip = computed(() => summary.value?.trip)
	function travel() {
		const query = trip.value ? '?tab=trips' : ''
		uni.navigateTo({ url:'/subpackages/travel/index' + query })
	}
	const amount = computed(() => ((summary.value?.netCents ?? 0) / 100).toFixed(2).replace(/\B(?=(\d{3})+\.)/g,','))
	const status = computed(() => failed.value ? '点此查看' : !scope.value ? '开启双人空间' : !summary.value ? '加载中…' : '')
	let revision = 0
	async function refresh() {
		hidden.value = uni.getStorageSync('hako:hide-balance') === true
		const current = ++revision
		failed.value = false
		if (!scope.value) return
		try {
			const data = await toolboxSummary(scope.value)
			if (current === revision) summary.value = data
		} catch {
			if (current === revision) {
				summary.value = undefined
				failed.value = true
			}
		}
	}
	watch(scope, () => { summary.value = undefined; void refresh() },{immediate:true})
	watch(() => props.shown, refresh)
	onUnmounted(() => { revision++ })
	function open(page: 'ledger'|'dates') {
		if (!scope.value) return personal('space')
		uni.navigateTo({url:'/subpackages/' + page + '/index'})
	}
</script>
<style scoped>
	.toolbox { position: relative; padding: 8px 16px 0; color: var(--ink); }
	.group { padding: 0 3px; margin-bottom: 7px; font-size: 18px; font-weight: 650; }
	.group .edit { height: 44px; font-size: 15px; font-weight: 400; gap: 5px; }
	.cards { display: flex; gap: 10px; }
	.tool, .toolbox .travel { position: relative; min-width: 0; border-radius: 22px; box-shadow: inset 0 0 0 1.5px #ffffffcb, 0 6px 18px #435c9712; }
	.tool { flex: 1; height: 132px; }
	.ledger { background: linear-gradient(130deg,#effffb,#cbfff1); }
	.dates { background: linear-gradient(130deg,#fff4fa,#ffdeed); }
	.tool .enter { position: relative; padding: 15px 14px; height: 100%; width: 100%; text-align: left; display: block; }
	.label { font-size: 18px; font-weight: 650; }
	.subtitle { font-size: 13px; color: #425268; margin-top: 4px; white-space: nowrap; font-variant-numeric: tabular-nums; }
	.ledger .subtitle { overflow: hidden; text-overflow: ellipsis; }
	.days { flex: none; margin-left: 3px; }
	.tool .eye { position: absolute; width: 44px; height: 44px; right: 2px; top: 6px; }
	.wallet-art { position: absolute; bottom: 15px; right: 17px; width: 56px; height: 39px; border-radius: 9px; transform: rotate(-8deg); background: linear-gradient(145deg,#96ffe0,#14c999 74%); box-shadow: inset 2px 2px 2px #ffffffab,inset -2px -3px 4px #008a7275,0 5px 5px #20866635; }
	.wallet-art::before { content:''; position:absolute; top:-5px; left:3px; border:2px solid #48cca1; height:6px; width:43px; border-radius:6px 6px 2px 2px; background:#c8ffdd; }
	.buckle { position:absolute; top:11px; right:-3px; width:18px; height:16px; border-radius:10px 5px 5px 10px; background:radial-gradient(circle at 35% 45%,#ffed83 0 15%,#74edce 24%,#24b386); box-shadow:0 2px 3px #12463245; }
	.coin { position:absolute; left:-9px; bottom:-2px; width:19px; height:19px; border:2px solid #fff3b4; border-radius:30px; font-size:13px; font-weight:700; text-align:center; color:#ce8808; background:linear-gradient(135deg,#fffacc,#ffc33e); box-shadow:1px 2px 2px #da9706; }
	.object { position: absolute; overflow: hidden; mix-blend-mode: multiply; pointer-events: none; }
	.object-img { position: absolute; width: 300%; height: 300%; max-width: none; }
	.calendar { width: 72px; height: 72px; bottom: 0; right: 6px; transform: rotate(7deg); }
	.calendar-img { top: 0; left: 0; }
	.toolbox .travel {
		display: block;
		overflow: hidden;
		margin-top: 12px;
		padding: 16px;
		width: 100%;
		text-align: left;
		background: linear-gradient(115deg,#fff8ef,#ffe7d2 63%,#ffd4be);
	}
	.photo { position: absolute; right: 4%; top: 11%; width: 34%; height: 106%; padding: 5px; border-radius: 13px; background: white; transform: rotate(8deg); box-shadow: 0 6px 20px #bf7c473b; }
	.photo-img { width: 100%; height: 87%; border-radius: 9px; }
	.suitcase { width: 68px; height: 68px; right: 40%; bottom: 1px; transform: rotate(-10deg); }
	.suitcase-img { left: -100%; top: -100%; }
	.travel-copy { width: 52%; }
	.plane { margin-left: 8px; transform: rotate(-25deg); }
	.travel .subtitle { color: #805139; }
	.explore { margin-top: 16px; gap: 6px; font-size: 14px; color: #914723; font-weight: 600; }
	@media(max-width: 355px) {
		.tool .enter { padding: 15px 11px; }
		.tool .eye { right: 0; }
		.subtitle { font-size: 12px; }
		.tool .days { margin-left: 2px; }
		.suitcase { width: 57px; height: 57px; }
	}
	@media(max-height: 550px) {
		.toolbox { max-height: calc(100vh - 185px); overflow-y: auto; }
	}
	.row.heading { gap:12px; margin:12px 0 4px; }
	.setting { height:49px; gap:14px; border-bottom:1px solid #edf0f4; background:white; }
	.off { height:42px; }
	.off .toggle-switch { transform:scale(.74); transform-origin:right center; }
	.moving { position:relative; z-index:2; box-shadow:0 6px 20px #10295125; }
	.toolbox .retry { padding:16px 0; font-size:14px; }
</style>
