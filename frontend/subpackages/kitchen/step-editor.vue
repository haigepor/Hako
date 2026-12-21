<template>
	<view>
		<hako-header class="nav" :title="!step ? '烹饪步骤' : index === steps.length ? '添加步骤' : '编辑步骤'" intercept @back="back" />
		<view v-if="!step" class="inset list">
			<view class="between heading">
				<text class="fill ellipsis">{{ dish.name || '新增菜品' }}</text>
				<text class="muted">{{ steps.length }} / 30 步</text>
			</view>
			<view v-if="steps.length > 1" class="between sort-hint">
				<text class="muted">拖动右侧手柄调整顺序</text>
				<button hover-class="none" v-if="sorting" class="link" @click="sort">恢复顺序</button>
			</view>
			<hako-empty v-if="!steps.length" compact :art="artwork + 'kitchen/steps.png'"
				title="写下第一步" hint="从洗菜、切配或腌制开始吧。" />
			<view v-for="(item,i) in steps" :key="item.key" class="panel row step" :class="[rowClass(i),{ moving: moving === i }]" :style="{ '--shift': (shifts[i] || 0) + 'px' }">
				<button class="row fill body" hover-class="none" @click="edit(i)">
					<view class="media" v-if="item.photo"><hako-photo :src="item.thumbnail || item.photo" /></view>
					<view class="number center">{{ i+1 }}</view>
					<view class="fill">
						<view class="ellipsis heading">{{ item.title }}</view>
						<view v-if="item.text" class="ellipsis muted">{{ item.text }}</view>
						<view v-if="item.minutes" class="accent">{{ item.minutes }} 分钟</view>
					</view>
				</button>
				<button hover-class="none" v-if="steps.length > 1" class="touch center drag" :aria-label="i ? '上移第' + (i+1) + '步' : '下移第一步'" @touchstart="start(i,$event)" @touchmove.stop.prevent="drag" @touchend="stop" @touchcancel="stop" @click="moveUp(i)"><view class="bars" /></button>
			</view>
			<button v-if="steps.length < 30" class="pill soft add-step" hover-class="none" @click="edit(steps.length)"><hako-icon name="add" :color="theme.accent" :size="18" />添加步骤</button>
			<view v-else class="notice">最多可添加 30 步</view>
			<view class="footer"><button hover-class="none" class="pill" @click="finish">完成</button></view>
		</view>
		<view v-else class="inset editing">
			<view class="panel fields">
				<view class="between">步骤名称 <text class="muted">第 {{ index + 1 }} 步</text></view>
				<input class="heading" v-model="step.title" maxlength="100" placeholder="例如：准备食材" />
				<view>操作说明 <text class="muted">选填</text></view>
				<textarea v-model="step.text" maxlength="100" auto-height placeholder="描述这一步的做法" />
				<view v-if="!step.title && !step.text" class="chips"><button hover-class="none" v-for="s in examples" :key="s.title" class="chip" @click="preset(s)">{{ s.title }}</button></view>
				<view class="between counter"><text :class="problem ? 'error' : 'muted'">{{ problem || '含名称、说明和计时' }}</text><text class="muted">{{ length }} / 100</text></view>
			</view>
			<view class="panel picture">
				<view v-if="step.photo" class="media"><hako-photo :src="step.photo" /></view>
				<view v-if="step.photo" class="row">
					<button hover-class="none" class="fill center link" :disabled="picking" @click="photo">更换照片</button>
					<button hover-class="none" class="fill center link remove" :disabled="picking" @click="replace('')">移除照片</button>
				</view>
				<button hover-class="none" v-else class="center attach" :disabled="picking" @click="photo"><hako-icon name="camera" :color="theme.accent" :size="24" />添加步骤照片</button>
				<view v-if="photoError" class="notice error">照片读取失败，请重新选择。</view>
			</view>
			<view class="panel">
				<view class="between entry">步骤计时<switch :checked="!!step.minutes" :color="theme.accent" @change="step.minutes = step.minutes ? 0 : 5" /></view>
				<button hover-class="none" v-if="step.minutes" class="between entry" @click="time = step.minutes">计时时长<text class="accent">{{ step.minutes }} 分钟 ›</text></button>
			</view>
			<button hover-class="none" v-if="index < steps.length" class="link center remove delete" @click="removing = true">删除此步骤</button>
			<view class="footer"><button hover-class="none" class="pill" :disabled="!step.title.trim() || !!problem || picking" @click="save">保存步骤</button></view>
			<hako-sheet v-if="time" title="计时时长" @close="time = 0">
				<view class="times"><button hover-class="none" v-for="n in [1,2,3,5,10,15,20,30]" :key="n" class="chip" :aria-checked="time === n" :class="{chosen: time === n}" @click="time = n">{{ n }} 分钟</button></view>
				<button hover-class="none" class="pill" @click="step.minutes = time; time = 0">完成</button>
			</hako-sheet>
			<hako-sheet v-if="leaving" title="保留这一步的修改？" @close="leaving = false">
				<view class="decisions">
					<button hover-class="none" class="pill cancel" @click="leaving = false">继续编辑</button>
					<button hover-class="none" class="pill" :disabled="!step.title.trim() || !!problem" @click="save">保存步骤</button>
				</view>
				<button hover-class="none" class="center link remove delete" @click="returnToList">放弃本步修改</button>
			</hako-sheet>
			<view v-if="removing" class="confirm center" @touchmove.stop.prevent>
				<view class="panel">
					<view class="heading">删除此步骤？</view>
					<view class="muted">其他步骤会保留。</view>
					<view class="decisions"><button hover-class="none" class="pill cancel" @click="removing = false">取消</button><button hover-class="none" class="pill destructive" @click="remove">确认删除</button></view>
				</view>
			</view>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { artwork, kitchenArt } from '@/utils/artwork'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { computed, ref, type PropType } from 'vue'
	import { formatStep } from '@/api/kitchen'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useSpace } from '@/stores/space'
	import type { Dish, RecipeStep } from '@/stores/dinner'
	import { useOrderMotion } from './order-motion'

	const props = defineProps({ dish: { type: Object as PropType<Dish>, required: true } })
	const emit = defineEmits<{ close: []; done: [steps: RecipeStep[]] }>()
	const { theme } = useTheme()
	const examples = useSpace().demo ? [
		{ title: '处理鸡翅', text: '两面划刀，擦干水分。' },
		{ title: '小火慢煎', text: '小火慢煎，两面上色。' },
		{ title: '大火收汁', text: '翻动鸡翅，酱汁浓稠时出锅。' }
	] : [
		{ title: '准备食材', text: '洗净食材，切好备用。' },
		{ title: '下锅翻炒', text: '热锅加油，倒入食材翻炒。' },
		{ title: '调味装盘', text: '按口味调味，出锅装盘。' }
	]
	type Row = RecipeStep & { key: number }
	const steps = ref((props.dish.steps || []).map((s,key) => ({ ...s,key })))
	let key = steps.value.length
	const step = ref<Row>()
	const index = ref(0)
	const time = ref(0)
	const removing = ref(false)
	const leaving = ref(false)
	const picking = ref(false)
	const photoError = ref(false)
	let original = ''
	const cleanStep = computed(() => {
		if (!step.value) return
		return { ...step.value, title: step.value.title.trim(), text: step.value.text.trim().replace(/[\r\n\t]+/g, ' ') }
	})
	const length = computed(() => cleanStep.value ? formatStep(cleanStep.value).length : 0)
	const problem = computed(() => {
		if (cleanStep.value?.title.includes('：')) return '名称中请勿使用中文冒号'
		if (length.value > 100) return '请缩短名称或说明'
		return ''
	})
	const { shifts, rowClass, moving, sorting, sort, resetOrder, start, drag, stop, moveUp } =
		useOrderMotion(() => steps.value,126)

	function top() { uni.pageScrollTo({ scrollTop: 0, duration: 0 }) }
	function back() {
		if (picking.value) return
		if (removing.value) { removing.value = false; return }
		if (leaving.value) { leaving.value = false; return }
		if (time.value) { time.value = 0; return }
		if (!step.value) return finish()
		if (JSON.stringify(step.value) !== original) { leaving.value = true; return }
		returnToList()
	}
	function returnToList() {
		leaving.value = false
		photoError.value = false
		step.value = undefined
		top()
	}
	function edit(i: number) {
		index.value = i
		shifts.value = []
		step.value = steps.value[i] ? { ...steps.value[i] } : { title: '', text: '', minutes: 0, photo: '', key: key++ }
		original = JSON.stringify(step.value)
		top()
	}
	function preset(s: {title: string; text: string}) {
		if (step.value) Object.assign(step.value,s)
	}
	function replace(path: string) {
		if (!step.value) return
		step.value.photo = path
		step.value.thumbnail = undefined
		photoError.value = false
	}
	function photo() {
		if (!step.value || picking.value) return
		if (useSpace().demo) return replace(kitchenArt + 'step4.jpg')
		picking.value = true
		uni.chooseImage({
			count: 1, sizeType: ['original', 'compressed'],
			success: result => {
				const paths = result.tempFilePaths
				const path = Array.isArray(paths) ? paths[0] : paths
				if (steps.value.some((row, i) => i !== index.value && row.photo === path)) {
					uni.showToast({ title: '这张照片已用于其他步骤', icon: 'none' })
				} else replace(path)
			},
			fail: error => { photoError.value = !error.errMsg.includes('cancel') },
			complete: () => { picking.value = false }
		})
	}
	function save() {
		if (!cleanStep.value?.title || problem.value || picking.value) return
		steps.value[index.value] = cleanStep.value
		resetOrder()
		returnToList()
	}
	function remove() {
		steps.value.splice(index.value,1)
		resetOrder()
		removing.value = false
		returnToList()
	}
	function finish() {
		emit('done',steps.value.map(({ key, ...row }) => row))
	}
</script>

<style scoped>
	.list .add-step { margin: 0 auto; max-width: 235px; }
	.list.inset { padding-top: 10px; }
	.list .between { min-height: 40px; gap: 12px; }
	.list .sort-hint { min-height: 44px; margin-bottom: 8px; }
	.sort-hint .muted { font-size: 13px; }
	.step { height: 114px; margin-bottom: 12px; }
	.step.moving { box-shadow: inset 0 0 0 2px var(--accent); }
	.step .body { padding: 0 8px 0 16px; gap: 12px; position: relative; height: 100%; }
	.body .media { width: 78px; height: 78px; border-radius: 14px; }
	.number { color: white; background: var(--accent); border-radius: 50%; width: 23px; height: 23px; }
	.body .media + .number { position: absolute; left: 12px; top: 12px; }
	.body .muted { margin: 8px 0; }
	.body .accent { font-size: 13px; }
	.drag { touch-action: none; height: 100%; width: 48px; }
	.bars { height: 9px; width: 19px; border-block: 2px solid #a0a5b2; background: linear-gradient(#a0a5b2,#a0a5b2) center/100% 2px no-repeat; }
	.fields { padding: 16px; }
	.fields input { height: 48px; margin: 4px 0 16px; border-bottom: 1px solid var(--line); }
	.fields textarea { margin: 12px 0; width: 100%; min-height: 72px; line-height: 1.55; }
	.fields .chip { min-height: 44px; padding: 0 12px; }
	.fields .counter { gap: 8px; margin-top: 12px; }
	.counter .muted { font-size: 13px; }
	.picture { margin: 16px 0; }
	.picture .attach { min-height: 84px; width: 100%; gap: 8px; color: var(--accent); }
	.picture .media { width: 100%; height: 194px; }
	.editing .remove { color: #d73546; }
	.editing .delete { margin-top: 12px; }
	.times { display: grid; grid-template-columns: repeat(4,1fr); gap: 10px; margin-bottom: 32px; }
	.times .chip { min-height: 44px; padding: 0; }
</style>
