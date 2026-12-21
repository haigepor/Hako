<template>
	<view class="guide">
		<view class="between headline">
			<view class="title" :class="{ long:item.title.length > 8 }">
				{{ displayText(item.title) }}
				<view class="sun" aria-hidden="true" />
			</view>
			<text class="byline">Hako 原创</text>
		</view>
		<view class="between facts">
			<view v-if="item.durationMax" class="row"><hako-icon name="time" :size="19" />{{ duration }}</view>
			<view v-if="item.durationMax && cost" class="divider" />
			<view v-if="cost" class="row"><hako-icon name="wallet" :size="19" />{{ cost }}</view>
			<view v-if="item.difficulty && (item.durationMax || cost)" class="divider" />
			<view v-if="item.difficulty" class="row"><view class="leaf" />{{ item.difficulty }}</view>
		</view>
		<view class="summary">{{ item.summary }}</view>
		<view v-if="item.items.length" class="checklist" :class="{ illustrated, compact:item.items.length <= 2 }">
			<view class="tape" aria-hidden="true" />
			<view class="between">
				<text class="section">准备清单</text>
				<text class="progress" :class="{ ready:item.checked.length === item.items.length }">{{ item.checked.length }}/{{ item.items.length }}</text>
			</view>
			<view class="tasks">
				<button v-for="(label,i) in item.items" :key="i" class="row touch task" role="checkbox"
					:aria-checked="item.checked.includes(i)" :disabled="busy" hover-class="none" @click="emit('toggle',i,!item.checked.includes(i))">
					<view class="center box" :class="{ checked:item.checked.includes(i) }">
						<hako-icon v-if="item.checked.includes(i)" name="check" color="white" :size="15" />
					</view>
					<text class="fill">{{ label }}</text>
				</button>
			</view>
			<image v-if="picnic" class="basket" mode="aspectFit" :src="artwork + 'ideas/basket.png'" />
			<view v-else-if="sticker" class="sticker" aria-hidden="true">
				<image class="sticker-sheet" :src="sticker.src" :style="sticker.position" />
			</view>
		</view>
		<view v-if="item.steps.length" class="directions" :class="{ roomy:longSteps }">
			<view class="fill">
				<view class="section" :class="{ ink:item.heading.length <= 5 }">{{ item.heading || '一起试试' }}</view>
				<view v-for="(step,i) in item.steps" :key="i" class="step">{{ step }}</view>
			</view>
			<button v-if="item.images.length > 1" class="polaroid" hover-class="none" aria-label="放大步骤照片" @click="emit('preview',1)">
				<view class="media shot"><hako-photo :src="item.images[1].src" /></view>
				<view class="rays" aria-hidden="true" />
			</button>
		</view>
		<view v-if="item.related.length" class="more">
			<view class="between">
				<view class="section ink">你们可能还喜欢</view>
				<button hover-class="none" v-if="item.related.length > 2" class="center touch rotate" aria-label="换一组相关灵感" @click="cycle">
					<hako-icon name="retry" color="#797264" :size="16" />
				</button>
			</view>
			<view class="row cards">
				<button v-for="post in related" :key="post.id" class="fill related" hover-class="none" @click="emit('open',post.id)">
					<view class="media thumb"><hako-photo :src="post.cover.src" /></view>
					<view class="ellipsis label">{{ displayText(post.title) }}</view>
					<view class="credit">{{ post.kind === 'note' ? 'haok · 原笔记' : 'Hako 原创' }}</view>
				</button>
			</view>
		</view>
		<view class="extra">
			<button hover-class="none" class="row touch tip" :aria-expanded="tips" @click="tips = !tips">
				<hako-icon name="camera" :size="16" />拍照灵感与贴士
				<view class="center" :class="{ flipped:tips }"><hako-icon name="down" :size="14" /></view>
			</button>
			<button hover-class="none" v-for="link in links" :key="link" class="row touch tip" @click="go(link)">
				{{ link === '厨房' ? '去双人厨房' : link === '旅行' ? '规划行程' : link === '账本' ? '记一笔' : '查看纪念日' }}<hako-icon name="next" :size="14" />
			</button>
		</view>
		<view v-if="tips" class="footnotes">
			<view v-if="item.body && item.body !== item.summary" class="intro">{{ item.body }}</view>
			<view v-if="item.photoTip || item.images.length > 2" class="shoot">
				<view v-if="item.images.length > 2" class="row pair">
					<button v-for="(photo,i) in item.images.slice(2,4)" :key="photo.src" class="media example" hover-class="none" :aria-label="'放大拍照示例 ' + (i+1)" @click="emit('preview',i+2)">
						<hako-photo :src="photo.src" />
					</button>
				</view>
				<view v-if="item.photoTip" class="caption"><hako-icon name="camera" :size="16" color="#b87900" /><text class="fill">{{ item.photoTip }}</text></view>
			</view>
			<view v-if="item.tip" class="intro">{{ item.tip }}</view>
			<button hover-class="none" v-if="item.rainAlternative" class="center touch rain" @click="emit('open',item.rainAlternative)">
				<view class="umbrella"><view class="handle" /></view>
				<text class="rain-label">下雨了？{{ rainTitle ? '试试' + rainTitle : '换个室内玩法' }}</text>
				<hako-icon name="next" :size="15" />
			</button>
		</view>
	</view>
</template>
<script setup lang="ts">
	import { displayText } from '@/utils/xhs'
	import { artwork } from '@/utils/artwork'
	import { ref, computed, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import type { Detail } from '@/api/ideas'
	import { kitchen } from '@/utils/navigation'

	const props = defineProps({
		item: { type:Object as PropType<Detail>, required:true },
		busy: { type:Boolean, required:true }
	})
	const emit = defineEmits<{ toggle:[index:number,value:boolean]; preview:[index:number]; open:[id:string] }>()
	const tips = ref(false)
	const picnic = computed(() => props.item.sticker === 'basket')
	// 每行四枚，按水彩贴纸图集从左到右排列。
	const sheets = [
		{
			src: artwork + 'ideas/journal.webp',
			keys: ['cups','bike','popcorn','map','pizza','bento','radio','camera',
				'letter','shell','market','rackets','puzzle','flowers','dumplings','mint']
		},
		{
			src: artwork + 'ideas/journal-more.webp',
			keys: ['indigo','thread','candle','boats','noodles','toast','lemon','moss',
				'binoculars','snowmen','tent','wheel','dice','books','sax','balloons']
		}
	]
	const sticker = computed(() => {
		for (const { src,keys } of sheets) {
			const i = keys.indexOf(props.item.sticker)
			if (i >= 0) return { src, position: { left: -(i % 4) * 100 + '%', top: -Math.floor(i / 4) * 100 + '%' } }
		}
	})
	const illustrated = computed(() => picnic.value || !!sticker.value)
	const longSteps = computed(() => props.item.steps.some(step => step.length > 10))
	const start = ref(0)
	const related = computed(() => {
		const cards = props.item.related
		return cards.slice(start.value,start.value + 2)
	})
	function cycle() {
		start.value = start.value + 2 >= props.item.related.length ? 0 : start.value + 2
	}
	const rainTitle = computed(() => props.item.related.find(r => r.id === props.item.rainAlternative)?.title ||
		(props.item.rainAlternative === 'living-cinema' ? '客厅里的电影院' : ''))
	const links = computed(() => props.item.modules.filter(m => ['厨房','账本','旅行','纪念日'].includes(m)))
	const duration = computed(() => {
		const minutes = props.item.durationMax
		if (!minutes) return ''
		return minutes % 60 ? minutes + ' 分钟' : minutes / 60 + ' 小时'
	})
	const cost = computed(() => {
		const { budgetMinCents:low,budgetMaxCents:high } = props.item
		if (high === null || low === null) return ''
		if (!high) return '免费'
		return '双人 ¥' + (low !== high ? low / 100 + '–' : '') + high / 100
	})
	function go(link:string) {
		if (link === '厨房') return kitchen('choose')
		const route = link === '账本' ? 'ledger' : link === '旅行' ? 'travel' : 'dates'
		uni.navigateTo({ url:'/subpackages/' + route + '/index' })
	}
</script>

<style scoped>
	.guide { color: #1a1916; }
	.section,.title { font-weight: 800; }
	.section { font-size: min(5.2vw,22px); line-height: 1.35; letter-spacing: .4px; }
	.headline { gap: 34px; align-items: baseline; }
	.title { position: relative; font-size: min(6.85vw,30px); line-height: 1.35; letter-spacing: 1.2px; }
	.title.long { font-size: min(5.6vw,25px); letter-spacing: .3px; text-wrap: balance; }
	.byline { flex: none; color: #646361; font-size: 13px; }
	.sun { width: 30px; height: 30px; position: absolute; right: -35px; top: -7px; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 35 34'%3E%3Cg fill='none' stroke='%23ffbb00' stroke-linecap='round' stroke-width='1.5'%3E%3Cpath d='M16 11C23 9 27 16 22 21C17 27 8 21 12 15Q13 12 16 11M17 2l.4 5M26 9l3-3M28 16l5-1M26 23l4 3M19 27l1 5M11 26l-3 4M7 20l-5 .5M8 11L4 9'/%3E%3C/g%3E%3C/svg%3E") center/contain no-repeat; }
	.ink { position: relative; display: inline-block; }
	.ink::after,.title::after { content: ''; position: absolute; height: 9px; width: 44px; right: -51px; bottom: 0; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 108 10' preserveAspectRatio='none'%3E%3Cpath d='M1 7 Q23 1 27 3 C32 5 19 10 37 7 S64 1 60 5 S57 9 73 6 Q94 2 107 3' stroke='%23ffbf00' fill='none' stroke-linecap='round' stroke-width='1.6'/%3E%3C/svg%3E") center/100% 100% no-repeat; }
	.title::after { width: 64%; right: -14%; bottom: -5px; }
	.facts { padding: 17px 5px 0; font-size: min(3.85vw,16px); font-weight: 500; }
	.facts .row { gap: 7px; line-height: 1.2; }
	.facts .divider { height: 14px; border-left: 1px solid #b9b8b6; }
	.leaf { width: 19px; height: 19px; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M5 18C1 9 10 4 21 3c0 10-4 20-14 16M2 22L15 9' fill='none' stroke='%23201f1a' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/contain no-repeat; }
	.summary,.intro { line-height: 1.7; color: #535253; font-size: 15px; margin-top: 12px; }
	.checklist { position: relative; margin: 18px -6px 0; border-radius: 15px; padding: 11px 16px 5px; background: linear-gradient(110deg,#fffbf1,#fff8e6); box-shadow: 0 2px 5px #90682b16,inset 0 0 0 1px #b68b2908; }
	.tape { width: 64px; height: 20px; position: absolute; right: 5px; top: -5px; transform: rotate(11deg); box-shadow: 0 2px 2px #ad780d24; background: repeating-linear-gradient(0deg,#ffd56b55 0 6px,transparent 6px 12px),repeating-linear-gradient(90deg,#ffd56b66 0 6px,transparent 6px 12px),#fffbef; }
	.progress { font-size: 14px; color: #686460; margin-right: 13%; font-variant-numeric: tabular-nums; }
	.compact .progress { margin-right: 23%; }
	.ready { color: var(--accent); }
	.tasks { display: flex; flex-wrap: wrap; margin-top: 3px; }
	.illustrated .tasks { margin-right: 21%; }
	.tasks .task { width: 50%; gap: 10px; text-align: left; box-sizing: border-box; padding: 3px 2px; font-weight: 500; font-size: min(3.95vw,16px); }
	.tasks .task:only-child { width: 100%; }
	.task .fill { overflow-wrap: anywhere; }
	.box { flex: none; width: 18px; height: 18px; border-radius: 50%; border: 1.25px solid #29271f; box-sizing: border-box; }
	.checked { background: var(--accent); border-color: var(--accent); }
	.basket,.sticker { position: absolute; right: 3px; bottom: 0; width: min(23vw,102px); height: min(23vw,102px); pointer-events: none; }
	.basket { bottom: -6px; width: min(27vw,115px); }
	.sticker { overflow: hidden; }
	.compact .sticker { width: min(19vw,70px); height: min(19vw,70px); right: 6px; }
	.sticker-sheet { position: absolute; width: 400%; height: 400%; }
	.directions { display: flex; align-items: center; gap: 9px; margin-top: 21px; }
	.directions .section { margin-bottom: 11px; }
	.step { position: relative; padding-left: 21px; text-wrap: pretty; line-height: 1.6; font-size: min(3.65vw,16px); }
	.step + .step { margin-top: 6px; }
	.step::before { content: ''; position: absolute; top: 8px; left: 7px; border: 1.5px solid var(--accent); width: 5px; height: 5px; border-radius: 50%; }
	.step:not(:last-child)::after { content: ''; position: absolute; top: 18px; left: 10px; bottom: -11px; border-left: 1px dashed #a6a49e; }
	.directions .polaroid { position: relative; flex: none; overflow: visible; background: #fffdfa; padding: 7px 7px 15px; margin-right: 1%; width: 45%; transform: rotate(6deg); box-shadow: 0 2px 7px #4f412932,0 1px 1px #46352019; border-radius: 2px; }
	.shot { width: 100%; height: min(24vw,116px); }
	.rays,.rays::before,.rays::after { position: absolute; width: 2px; height: 11px; background: #ffc300; border-radius: 5px; }
	.rays { right: 10px; top: -17px; transform: rotate(19deg); }
	.rays::before,.rays::after { content: ''; height: 7px; top: 5px; }
	.rays::before { left: -8px; transform: rotate(-42deg); }
	.rays::after { right: -8px; transform: rotate(38deg); }
	.roomy .polaroid { width: 37%; }
	.roomy .shot { height: min(29vw,138px); }
	.more { margin-top: 9px; }
	.more .rotate { margin-right: -10px; }
	.cards { gap: 10px; margin: 4px -5px 0; }
	.related { text-align: left; }
	.related .thumb { width: 100%; height: min(30vw,144px); border-radius: 12px; }
	.label { font-weight: 600; margin: 4px 2px 0; font-size: 15px; }
	.credit { margin: 1px 2px 0; font-size: 13px; color: #686560; }
	.footnotes { margin-bottom: 16px; }
	.flipped { transform: rotate(180deg); }
	.shoot { margin-top: 14px; }
	.pair { gap: 7px; margin: 10px -4px 0; }
	.pair .example { flex: 1; height: min(32vw,155px); border-radius: 13px; }
	.pair .example:first-child:not(:only-child) { flex: 1.55; }
	.caption { display: flex; margin-top: 8px; color: #5c5b58; font-size: 14px; gap: 7px; line-height: 1.6; }
	.guide .rain { width: 100%; font-size: 14px; gap: 5px; margin-top: 12px; }
	.rain-label { border-bottom: 1px solid #f9ca42; padding: 4px 0; }
	.umbrella { border: 1.5px solid #ffbb00; border-radius: 15px 15px 0 0; width: 24px; height: 11px; position: relative; margin: 0 8px 7px 0; transform: rotate(-22deg); }
	.handle { position: absolute; top: 0; left: 11px; height: 21px; width: 4px; border-left: 1.5px solid #ffbb00; border-bottom: 1.5px solid #ffbb00; border-radius: 0 0 0 4px; }
	.extra { display: flex; flex-wrap: wrap; gap: 0 20px; margin-top: 14px; border-top: 1px solid #eae6de; padding-top: 4px; }
	.extra .tip { gap: 3px; color: #686763; font-size: 14px; }
	@media (max-width: 365px) { .tasks .task { padding-left: 1px; gap: 6px; font-size: 14px; } .directions .section::after { width: 28px; right: -32px; } .facts .row { gap: 3px; } .step { font-size: 14px; } }
</style>
