<template>
	<view class="recipe-body" :class="{ inspiration: !editable }">
		<view class="between headline">
			<view class="fill">{{ name }}<view v-if="!editable && name.length < 11" class="kitchen-rays" aria-hidden="true" /></view>
			<slot name="actions" />
		</view>
		<view v-if="count || minutes || steps.length || attributed" class="row facts" :class="{ attributed }">
			<slot name="author" />
			<view v-if="editable && count" class="row"><hako-icon name="users" color="#71717a" :size="19" />{{ label }}</view>
			<view v-if="minutes" class="row"><hako-icon name="time" color="#71717a" :size="18" />{{ minutes }} 分钟</view>
			<view v-if="difficulty && !attributed" class="row"><hako-icon name="difficulty" color="#71717a" :size="18" />{{ difficulty }}</view>
			<view v-if="steps.length" class="row step-count"><hako-icon name="layers" color="#71717a" :size="16" />{{ steps.length }} 步</view>
		</view>
		<slot name="meta" />
		<view v-if="items.length || editable" class="block-portion">
			<view class="between section-title">
				<text>食材用量</text>
				<view v-if="count && items.length" class="row counter">
					<button class="touch center less" aria-label="减少用量" :disabled="count <= 1" hover-class="none" @click="change(-1)">
						<hako-icon name="minus" :size="18" :color="theme.accent" />
					</button>
					<text>{{ label }}</text>
					<button class="touch center plus" aria-label="增加用量" :disabled="count >= 99" hover-class="none" @click="change(1)">
						<hako-icon name="add" :size="18" :color="theme.accent" />
					</button>
				</view>
				<button hover-class="none" v-else-if="editable" class="link" @click="emit('edit','ingredients')">添加食材</button>
			</view>
			<view v-if="items.length" class="foods" :class="{ dense: !editable && items.length >= 5 }">
				<view v-for="(item,i) in shown" :key="i" class="food">
					<view class="symbol center" :class="{ illustrated: item.illustrated }" :style="{ background: item.background }"><image mode="aspectFit" :src="item.image" /></view>
					<view class="food-name">{{ item.name }}</view>
					<text class="quantity">{{ item.quantity }}</text>
				</view>
			</view>
			<view v-else class="muted">添加每份用量，买菜清单会自动汇总。</view>
			<button hover-class="none" v-if="items.length > limit" class="center link expand" @click="expanded = !expanded">
				{{ expanded ? '收起食材' : '全部 ' + items.length + ' 种食材' }}<hako-icon name="down" :size="16" :color="theme.accent" :class="{ up: expanded }" />
			</button>
			<view v-if="count && count !== base" class="notice">{{ editable ? '仅预览用量，菜单仍为 ' + base + ' 份' : '仅预览用量，加入菜谱时保留原始两人份' }}</view>
		</view>
		<slot name="taste" />
		<view v-if="steps.length || editable" class="block-portion">
			<view class="between section-title">
				<text>{{ linked ? '原菜谱步骤' : '烹饪步骤' }}</text>
				<button v-if="steps.length" class="row link start" hover-class="none" @click="start = 0">
					<hako-icon name="book" :size="18" :color="theme.accent" />开始跟做<hako-icon v-if="!editable" name="next" :size="14" :color="theme.accent" />
				</button>
				<button hover-class="none" v-else class="link" @click="emit('edit','steps')">添加步骤</button>
			</view>
			<view v-for="(step,i) in steps" :key="i" class="row instruction">
				<button class="row fill directions" hover-class="none" :aria-label="'跟做第' + (i + 1) + '步 ' + step.title" @click="start = i">
					<text class="center number">{{ i + 1 }}</text>
					<view class="fill">
						<view class="row step-heading" v-if="step.title || step.minutes || step.seconds">
							<view v-if="step.title" class="step-title">{{ step.title }}</view>
							<view v-if="step.minutes || step.seconds" class="row duration"><hako-icon name="time" :size="14" color="#d65b0b" />{{ step.seconds ? durationText(step.seconds) : step.minutes + ' 分钟' }}</view>
						</view>
						<view v-if="step.text" class="text">{{ step.text }}</view>
					</view>
				</button>
				<button v-if="step.photo" class="media thumbnail" hover-class="none" :aria-label="'放大第' + (i + 1) + '步照片'" @click="photo = step.photo">
					<hako-photo :src="step.thumbnail || step.photo" :fallback="step.thumbnail && step.photo.startsWith('https://cp1.douguo.com/') ? step.photo : ''" />
				</button>
			</view>
			<view v-if="!steps.length" class="muted">{{ attributed ? '这份菜谱暂无分步做法。' : linked ? '图文做法也可从上方「查看原菜谱」打开。' : '写下每一步的做法，就可以边看边做了。' }}</view>
			<view v-if="editable" class="row shortcuts">
				<button hover-class="none" v-if="items.length" class="link" @click="emit('edit','ingredients')">编辑食材</button>
				<button hover-class="none" v-if="steps.length" class="link" @click="emit('edit','steps')">{{ linked ? '添加自己的步骤' : '编辑步骤' }}</button>
			</view>
		</view>
		<slot />
		<hako-gallery v-if="photo" :photos="[photo]" :start="0" @close="photo = ''" />
		<cook-along v-if="start >= 0" class="guide" :name="name" :start="start" :steps="steps" :visible="visible"
			:items="foods" :label="label" :editable="editable" @close="start = -1" @finish="finish" @edit="emit('edit','ingredients')">
			<slot name="reminder" />
		</cook-along>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoGallery from '@/components/hako-gallery/hako-gallery.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { useTheme } from '@/composables/useTheme'
	import type { RecipeStep } from '@/stores/dinner'
	import type { Material } from './recipe-presentation'
	import { kitchenArt } from '@/utils/artwork'
	import { foodSymbol } from './food-symbols'
	import CookAlong from './cook-along.vue'

	function durationText(seconds: number) {
		const minutes = Math.floor(seconds / 60)
		return (minutes ? minutes + ' 分钟' : '') + (seconds % 60 ? seconds % 60 + ' 秒' : '')
	}
	const props = defineProps<{
		attributed?: boolean; difficulty?: string; name: string; minutes: number; steps: RecipeStep[]; items: Material[]; visible: boolean
		count: number; base: number; editable?: boolean; linked?: boolean
	}>()
	const emit = defineEmits<{ change: [count: number]; edit: [part: 'ingredients' | 'steps']; finish: [] }>()
	const { theme } = useTheme()
	const expanded = ref(false)
	const start = ref(-1)
	const photo = ref('')
	const limit = computed(() => props.editable ? 8 : 10)
	const illustrations: Record<string, string> = {
		鸡翅中: 'wing', 鸡中翅: 'wing', 可乐: 'cola', 姜: 'ginger', 生抽: 'soy', 白芝麻: 'sesame'
	}
	// 同一份食材清单统一用立体插画或线描图标。
	const foods = computed(() => {
		const illustrated = props.items.every(item => Object.prototype.hasOwnProperty.call(illustrations, item.name))
		return props.items.map(item => {
			const symbol = illustrated
				? { image: kitchenArt + 'menu-v1/recipes/' + illustrations[item.name] + '.webp', background: '#fff4e6' }
				: foodSymbol(item.name)
			return { ...item, ...symbol, illustrated }
		})
	})
	const shown = computed(() => expanded.value ? foods.value : foods.value.slice(0, limit.value))
	const label = computed(() => props.count ? props.count + (props.editable ? '份' : '人份') : '')
	function change(delta: number) {
		const next = props.count + delta
		if (next >= 1 && next <= 99) emit('change',next)
	}
	function finish() {
		start.value = -1
		emit('finish')
	}
</script>

<style scoped>
	@import './recipe-rays.css';
	.recipe-body { position: relative; background: white; margin-top: -24px; border-radius: 26px 26px 0 0; padding: 16px 20px 0; overflow-wrap: anywhere; }
	.headline { gap: 10px; font-size: 22px; font-weight: 700; line-height: 1.32; }
	.inspiration .headline { font-size: clamp(21px,6vw,26px); }
	.facts { flex-wrap: wrap; margin-top: 8px; gap: 8px 0; font-size: 14px; color: #3f3f46; }
	.facts .row { gap: 6px; line-height: 18px; padding: 0 13px; border-left: 1px solid var(--line); }
	.facts.attributed { flex-wrap: nowrap; gap: 10px; font-size: 13px; color: #626877; }
	.facts.attributed .row { padding: 0; border: none; flex-shrink: 0; gap: 4px; }
	.attributed .step-count { margin-left: auto; }
	.facts .row:first-child { padding-left: 0; border: none; }
	.block-portion { margin-top: 20px; padding-top: 8px; border-top: 1px solid #e8e8eb; }
	.section-title { font-size: 18px; font-weight: 700; min-height: 44px; margin-bottom: 6px; }
	.counter { background: #f4f4f5; height: 32px; border-radius: 18px; font-size: 14px; font-weight: 500; font-variant-numeric: tabular-nums; }
	.counter button[disabled] { opacity: .32; }
	.foods { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 14px 4px; margin: 0 -6px; }
	.foods.dense { grid-template-columns: repeat(5,minmax(0,1fr)); }
	.food { text-align: center; }
	.food .symbol { width: 48px; height: 48px; border-radius: 17px; margin: auto; }
	.food image { width: 30px; height: 30px; }
	.inspiration .symbol { width: clamp(46px,14vw,62px); height: clamp(46px,14vw,62px); border-radius: 50%; }
	.food .illustrated image { width: 95%; height: 95%; }
	.inspiration .block-portion { margin-top: 15px; padding-top: 9px; }
	.inspiration .counter { height: 30px; }
	.inspiration .food-name { margin-top: 4px; font-weight: 500; }
	.inspiration .quantity { margin-top: 1px; }
	.food { font-size: 14px; overflow-wrap: anywhere; }
	.food-name { margin-top: 7px; font-weight: 600; line-height: 20px; }
	.quantity { display: block; margin-top: 3px; font-size: 13px; line-height: 18px; color: #71717a; }
	.recipe-body .expand { width: 100%; gap: 6px; margin: 6px auto -10px; }
	.up { transform: rotate(180deg); }
	.section-title .start { gap: 5px; font-weight: 500; }
	.inspiration .section-title .start { position: relative; z-index: 0; height: 44px; padding: 0 12px; font-size: 14px; }
	.inspiration .start::before { content: ''; position: absolute; z-index: -1; inset: 6px 0; background: var(--tint); border-radius: 20px; }
	.inspiration .number { color: #d65b0b; background: #ffead6; }
	.recipe-body .directions { align-items: flex-start; text-align: left; gap: 8px; min-height: 44px; align-self: stretch; }
	.step-heading { flex-wrap: wrap; gap: 0 8px; }
	.recipe-body .instruction { align-items: flex-start; width: 100%; text-align: left; gap: 9px; padding: 3px 0 15px; }
	.instruction + .instruction { border-top: 1px solid var(--line); padding-top: 16px; }
	.number { flex: none; width: 25px; height: 25px; color: var(--accent); background: var(--tint); border-radius: 50%; font-weight: 700; }
	.step-title { font-size: 17px; font-weight: 600; line-height: 25px; }
	.text { white-space: pre-wrap; font-size: 14px; color: #3f3f46; line-height: 1.55; }
	.step-heading + .text { margin-top: 5px; }
	.duration { gap: 4px; color: #bf5008; font-size: 13px; line-height: 24px; }
	.recipe-body .thumbnail { width: 35%; height: clamp(76px,22vw,108px); border-radius: 12px; }
	.inspiration .thumbnail { width: 39%; }
	.instruction button:active { opacity: .72; }
	.shortcuts { gap: 20px; justify-content: flex-end; }
	@media (max-width: 360px) {
		.recipe-body { padding: 14px 16px 0; }
		.headline { font-size: 20px; }
		.facts .row { padding: 0 9px; gap: 4px; }
		.block-portion { margin-top: 16px; }
		.recipe-body .instruction,.recipe-body .directions { gap: 6px; }
		.inspiration .thumbnail { width: 33%; }
		.food-name { font-size: 13px; }
	}
</style>
