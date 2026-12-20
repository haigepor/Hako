<template>
	<view v-if="activeStep" class="cook">
		<hako-header :title="'跟做 · ' + name" intercept @back="emit('close')" />
		<scroll-view scroll-y class="scroll" :key="index">
			<view class="sections">
				<view class="between progress-label">
					<view class="heading">第 {{ index + 1 }} 步 <text class="muted">/ 共 {{ steps.length }} 步</text></view>
					<button v-if="items.length || editable" class="row link" hover-class="none" @click="basket = true"><hako-icon name="cart" :color="theme.accent" :size="17" />查看食材</button>
				</view>
				<view class="progress"><view :style="{ width: ((index + 1) / steps.length * 100) + '%' }" /></view>
				<view class="panel follow" :key="index">
					<view class="media" v-if="activeStep.photo" aria-label="放大步骤照片" @click="preview = true">
						<hako-photo eager :src="activeStep.photo" />
					</view>
					<view v-else class="center no-photo"><image :src="artwork + 'kitchen/steps.png'" mode="aspectFit" /></view>
					<view class="step-body">
						<view v-if="duration" class="row timing">
							<hako-icon name="time" :color="theme.accent" :size="19" />
							<text class="fill">{{ remaining === 0 ? '时间到' : clock }}</text>
							<button hover-class="none" v-if="remaining < duration" class="center link" @click="resetTimer">重置</button>
							<button class="pill soft" hover-class="none" @click="toggleTimer">{{ timerAction }}</button>
						</view>
						<view class="title">{{ activeStep.title }}</view>
						<view v-if="activeStep.text" class="instruction">{{ activeStep.text }}</view>
						<view v-if="activeStep.note" class="note">{{ activeStep.note }}</view>
					</view>
				</view>
				<slot />
			</view>
		</scroll-view>
		<view class="footer actions">
			<button class="pill soft" hover-class="none" @click="previousStep">{{ index ? '上一步' : '全部步骤' }}</button>
			<button class="pill" hover-class="none" @click="next">
				{{ index + 1 === steps.length ? '完成跟做' : '下一步' }}<hako-icon :name="index + 1 === steps.length ? 'check' : 'next'" color="#fff" :size="18" />
			</button>
		</view>
		<hako-gallery v-if="preview && activeStep.photo" :photos="[activeStep.photo]" :start="0" @close="preview = false" />
		<hako-sheet class="overlay" v-if="basket" :title="name + ' · 食材'" @close="basket = false">
			<template v-if="items.length">
				<view class="between totals">
					<text>共 {{ items.length }} 种</text>
					<text v-if="label" class="muted">{{ label }}</text>
				</view>
				<scroll-view class="basket" scroll-y>
					<view v-for="(item, i) in items" :key="i" class="row entry ingredient">
						<view class="symbol center" :style="{ background: item.background }"><image class="ingredient-icon" :src="item.image" mode="aspectFit" /></view>
						<text class="fill">{{ item.name }}</text><text class="amount">{{ item.quantity }}</text>
					</view>
				</scroll-view>
				<view class="actions sheet-controls">
					<button v-if="editable" class="pill soft" hover-class="none" @click="edit">编辑食材</button>
					<button class="pill" hover-class="none" @click="basket = false">知道了</button>
				</view>
			</template>
			<hako-empty v-else compact :art="artwork + 'kitchen/basket.png'" title="还没有添加食材"
				hint="填好一份的用量，选菜后就能自动生成买菜清单。" action="添加食材" @action="edit" />
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { computed, ref, watch } from 'vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoGallery from '@/components/hako-gallery/hako-gallery.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import { useTheme } from '@/composables/useTheme'
	import type { RecipeStep } from '@/stores/dinner'
	import type { Material } from './recipe-presentation'
	import { locateStep } from './demo-recipes'

	const props = defineProps<{
		name: string; start: number; steps: RecipeStep[]; visible: boolean
		items: (Material & { image: string; background: string })[]; label: string; editable?: boolean
	}>()
	const emit = defineEmits<{ close: []; finish: []; edit: [] }>()
	const { theme } = useTheme()
	const index = ref(props.start)
	const activeStep = computed(() => props.steps[index.value])
	const preview = ref(false)
	const basket = ref(false)
	function previousStep() {
		if (index.value) index.value--
		else emit('close')
	}
	function next() {
		if (index.value + 1 < props.steps.length) index.value++
		else emit('finish')
	}
	function edit() {
		basket.value = false
		emit('edit')
	}
	watch(() => props.steps, (list, before) => {
		const step = before[index.value]
		const kept = step ? locateStep(step, index.value, list) : -1
		if (kept >= 0) {
			index.value = kept
			if (!list[kept].photo) preview.value = false
			return
		}
		emit('close')
		if (props.visible) uni.showToast({ title: '步骤已更新，请重新选择', icon: 'none' })
	})
	// 计时只属于当前步骤。页面隐藏时停止刷新，回来时用截止时刻校准。
	const duration = computed(() => activeStep.value?.seconds || (activeStep.value?.minutes || 0) * 60)
	const remaining = ref(0)
	const deadline = ref(0)
	const clock = computed(() => Math.floor(remaining.value / 60) + ':' + String(remaining.value % 60).padStart(2, '0'))
	const timerAction = computed(() => deadline.value ? '暂停' : !remaining.value ? '再计一次' : remaining.value === duration.value ? '开始计时' : '继续')
	function resetTimer() {
		deadline.value = 0
		remaining.value = duration.value
	}
	function tick() {
		remaining.value = Math.max(0, Math.ceil((deadline.value - Date.now()) / 1000))
		if (!remaining.value) {
			deadline.value = 0
			uni.showToast({ title: '这一步计时结束', icon: 'none' })
		}
	}
	function toggleTimer() {
		if (deadline.value) {
			tick()
			deadline.value = 0
		} else {
			if (!remaining.value) resetTimer()
			deadline.value = Date.now() + remaining.value * 1000
		}
	}
	watch([index, duration], resetTimer, { immediate: true })
	watch([() => props.visible, deadline], ([shown, end], _, cleanup) => {
		if (!shown || !end) return
		tick()
		if (!deadline.value) return
		const timer = setInterval(tick, 500)
		cleanup(() => clearInterval(timer))
	})
</script>

<style scoped>
	.cook { position: fixed; inset: 0; z-index: 10; display: flex; flex-direction: column; background: var(--color-background); max-width: 480px; margin: auto; }
	.scroll { flex: 1; min-height: 0; height: 0; }
	.sections { padding: 12px 16px 20px; }
	.cook .footer { position: relative; width: 100%; padding: 12px 16px var(--safe); box-shadow: 0 -4px 18px #18181b06; }
	.cook .footer .soft { flex: .75; }
	.cook .link { min-width: 44px; gap: 5px; font-weight: 500; }
	.title { font-size: 24px; font-weight: 700; line-height: 1.4; }
	.instruction { line-height: 1.65; white-space: pre-wrap; }
	.amount { font-weight: 500; font-variant-numeric: tabular-nums; }
	.totals { font-size: 15px; font-weight: 600; padding-bottom: 12px; border-bottom: 1px solid var(--line); }
	.basket { max-height: 48vh; }
	.basket .ingredient { margin: 0; min-height: 56px; height: auto; padding: 8px 0; box-sizing: border-box; }
	.ingredient .symbol { width: 38px; height: 38px; border-radius: 13px; }
	.ingredient-icon { width: 25px; height: 25px; }
	.ingredient .amount { max-width: 46%; text-align: right; }
	.sheet-controls { margin-top: 16px; }
	.progress-label { margin: -6px 2px 4px; }
	.progress { height: 6px; margin-bottom: 16px; overflow: hidden; border-radius: 8px; background: #e4e4e7; }
	.progress view { height: 100%; background: var(--accent); border-radius: inherit; transition: width 180ms ease-out; }
	.follow .media { width: 100%; height: clamp(180px, 33vh, 300px); }
	.no-photo { height: clamp(130px, 24vh, 220px); background: #fff8ef; }
	.no-photo image { width: 68%; height: 86%; }
	.step-body { padding: 20px; }
	.step-body .timing { gap: 8px; color: var(--accent); margin: -4px 0 14px; font-weight: 600; font-variant-numeric: tabular-nums; font-size: 20px; }
	.timing .pill { height: 44px; padding: 0 16px; font-size: 14px; }
	.timing .link { min-width: 44px; color: #52525b; font-weight: 400; }
	.step-body .note { margin-top: 14px; padding: 12px 14px; color: #674421; background: #fff6e9; border-radius: 16px; font-size: 15px; white-space: pre-line; line-height: 1.6; }
	.step-body .instruction { margin-top: 12px; font-size: 18px; color: #3f3f46; }
</style>
