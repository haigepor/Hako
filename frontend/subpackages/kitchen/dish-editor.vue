<template>
	<view class="editor">
		<ingredient-editor v-if="screen === '食材用量'" class="ingredients" :dish="dish" @close="resume" @done="saveIngredients" />
		<step-editor v-else-if="screen === '烹饪步骤'" class="steps" :dish="dish" @close="resume" @done="saveSteps" />
		<photo-editor v-else-if="screen === '管理照片'" class="photos" :photos="dish.photos" :failed="failed" @close="resume" @done="savePhotos" />
		<template v-else>
			<hako-header class="nav" :title="preview ? '菜品预览' : dish.id ? '编辑菜品' : '新增菜品'" intercept @back="back" />
			<view v-if="preview" class="preview">
				<swiper v-if="dish.photos.length" @change="slide = $event.detail.current" class="media hero" :indicator-dots="dish.photos.length > 1" :indicator-active-color="theme.accent">
					<swiper-item v-for="(path,i) in dish.photos" :key="path"><hako-photo v-if="Math.abs(i - slide) <= 1" eager :src="path" /></swiper-item>
				</swiper>
				<view v-else-if="dish.sourceRecipeId" class="media hero">
					<dish-cover photo="" :category="dish.category" :source="dish.sourceRecipeId" />
				</view>
				<button hover-class="none" v-else class="center hero no-photo" @click="enter('管理照片')">
					<image :src="artwork + 'kitchen/dine.png'" mode="aspectFit" />
					<view class="row"><hako-icon name="camera" :size="19" :color="theme.accent" />添加菜品照片</view>
				</button>
				<view class="panel summary">
					<view class="name">{{ dish.name }}</view>
					<view class="chips"><text v-if="dish.category" class="chip">{{ dish.category }}</text><text v-if="dish.minutes" class="chip">{{ dish.minutes }} 分钟</text><text class="chip">{{ dish.difficulty }}</text><text v-for="tag in dish.tags" :key="tag" class="chip chosen">{{ tag }}</text></view>
				</view>
				<view class="panel summary">
					<view class="between heading">主要食材<text class="muted">按 1 份计算</text></view>
					<view v-for="(item,i) in dish.ingredients" :key="i" class="between line"><text class="fill">{{ item.name }}</text><text>{{ item.unit === '适量' ? '' : item.amount }}{{ item.unit }}</text></view>
					<button hover-class="none" class="link" @click="enter('食材用量')">{{ dish.ingredients.length ? '编辑食材' : '添加食材' }}</button>
				</view>
				<view class="panel summary">
					<view class="between heading">烹饪步骤<text class="muted">{{ !dish.steps.length && dish.sourceRecipeId ? '关联原菜谱' : dish.steps.length + ' 步' }}</text></view>
					<view v-for="(step,i) in dish.steps" :key="i" class="row step-preview">
						<view v-if="step.photo" class="media"><hako-photo :src="step.thumbnail || step.photo" /></view>
						<view class="fill"><view>{{ i+1 }}. {{ step.title }}<text v-if="step.minutes" class="accent"> · {{ step.minutes }} 分钟</text></view>
							<view v-if="step.text" class="muted">{{ step.text }}</view>
						</view>
					</view>
					<button hover-class="none" class="link" @click="enter('烹饪步骤')">{{ dish.steps.length ? '编辑步骤' : '添加步骤' }}</button>
				</view>
			</view>
			<view v-else class="form" :class="{ 'has-error': retry }">
				<view class="panel main">
					<view class="between"><text class="label">菜品名称 <text class="error">*</text></text><text class="muted">{{ dish.name.length }} / 25</text></view>
					<input class="name" :disabled="saving" placeholder-style="font-weight:400;color:#8a94a4" v-model="dish.name" maxlength="25" placeholder="例如：可乐鸡翅" />
					<view v-if="duplicate" class="between error">已有同名菜品<button hover-class="none" class="link" @click="kitchen('dish','id=' + duplicate.id)">查看已有菜品</button></view>
					<view v-else-if="dish.name && !dish.name.trim()" class="error">菜品名称不能全为空格</view>
					<view class="between category-label">
						<text class="label">所属分类 <text class="error">*</text></text>
						<button hover-class="none" v-if="store.categories.length < 50" class="link row" @click="open('新增分类')">
							<hako-icon name="add" :size="16" :color="theme.accent" />新增分类
						</button>
					</view>
					<view class="chips">
						<button v-for="item in categoryChoices" :key="item.id || item.name" class="chip category" hover-class="none"
							:aria-checked="dish.category === item.name" :class="{chosen: dish.category === item.name}" @click="selectCategory(item)">
							<image :src="categoryImage(item.icon)" mode="aspectFit" />
							<text class="ellipsis">{{ item.name }}</text>
							<hako-icon v-if="dish.category === item.name" name="check" :color="theme.accent" :size="15" />
						</button>
					</view>
					<button hover-class="none" v-if="store.categories.length > 6" class="center link all-categories" @click="expanded = !expanded">{{ expanded ? '收起分类' : '展开全部 ' + store.categories.length + ' 个分类' }}</button>
					<view v-if="categoryMissing" class="error">原分类已删除，请重新选择分类。</view>
					<view v-else-if="!store.categories.length" class="muted">请先新增一个分类。</view>
				</view>
				<button class="panel row upload" hover-class="none" @click="enter('管理照片')">
					<view class="media" v-if="dish.photo || dish.sourceRecipeId"><dish-cover :photo="dish.photo" :category="dish.category" :source="dish.sourceRecipeId" /></view>
					<view v-else class="center badge soft"><hako-icon name="camera" :color="theme.accent" :size="23" /></view>
					<view class="fill">{{ dish.photo ? '管理照片' : '添加照片' }}
						<view v-if="failed" class="error">请核对照片后重新保存</view>
						<view v-else-if="!dish.photo && dish.sourceRecipeId" class="muted">默认使用原菜谱封面</view>
						<view v-else class="muted">{{ dish.photo ? dish.photos.length + ' / 9 张' : '最多 9 张，首张为封面' }}</view>
					</view>
					<hako-icon :name="dish.photo ? 'next' : 'add'" :color="theme.accent" :size="18" />
				</button>
				<view class="heading more">更多信息 <text class="muted">选填</text></view>
				<view v-if="!dish.id && dish.sourceRecipeId?.startsWith('dg-')" class="muted import-hint">用时和难度默认填为 30 分钟、简单，可自行修改。</view>
				<view class="panel details">
					<button v-for="(item,i) in options" :key="item.title" class="row option" hover-class="none" @click="open(item.title)">
						<view class="center badge" :style="{backgroundColor:item.color + '18'}"><hako-icon :name="item.icon" :color="item.color" :size="18" /></view>
						{{ item.title }}<text class="muted fill ellipsis">{{ values[i] }}</text><hako-icon name="next" color="#a1a6b2" :size="14" />
					</button>
				</view>
				<view class="panel between visibility">
					<view class="fill">允许点这道菜<view v-if="dish.hidden" class="muted">隐藏后会从今天及未来的菜单中移除。</view></view>
					<switch :checked="!dish.hidden" :color="theme.accent" @change="dish.hidden = !dish.hidden" />
				</view>
			</view>
			<view class="footer row controls">
				<view v-if="retry && !saving" class="error retry">{{ saveError || '保存失败，请重试' }}，已保留草稿。</view>
				<button hover-class="none" class="pill soft" :disabled="saving || (!preview && !dish.name.trim())" @click="togglePreview">{{ preview ? '继续编辑' : '预览' }}</button>
				<button class="pill fill" hover-class="none" :disabled="saving || (!ready && !preview)" @click="save">{{ saving ? '保存中…' : !ready && preview ? '返回修改' : retry ? '重新保存' : dish.id ? '保存修改' : '保存菜品' }}</button>
			</view>
			<hako-sheet class="overlay" v-if="sheet" :title="sheet" @close="sheet = ''">
				<template v-if="sheet === '新增分类'">
					<input v-model="category" :disabled="creating" class="field" maxlength="12" placeholder="分类名称，最多 12 字" @input="error = ''" />
					<food-picker class="art" :selected="icon" @pick="icon = $event" />
					<view class="error">{{ error }}</view>
					<button hover-class="none" class="pill" :disabled="creating || !category.trim()" @click="create">{{ creating ? '正在创建…' : '创建并选中' }}</button>
				</template>
				<template v-else-if="sheet === '菜品标签'">
					<view v-for="group in groups" :key="group.name" class="group">
						<view>{{ group.name }}<text v-if="store.scope" class="muted"> · 单选</text></view>
						<view class="chips">
							<button hover-class="none" v-for="tag in group.items" :key="tag" class="chip fill" :class="{chosen: tags.includes(tag)}" @click="toggle(tag)">{{ tags.includes(tag) ? '✓ ' : '' }}{{ tag }}</button>
						</view>
					</view>
					<view>自定义标签</view>
					<view class="row custom"><input class="fill" maxlength="8" v-model="custom" placeholder="输入标签" @input="error = ''" @confirm="addTag" /><text class="muted">{{ custom.length }}/8</text><button hover-class="none" class="link" @click="addTag">添加</button></view>
					<view class="error">{{ error }}</view>
					<view class="chips"><button hover-class="none" v-for="tag in extras" :key="tag" class="chip chosen" @click="toggle(tag)">{{ tag }} ×</button></view>
					<view class="decisions"><button hover-class="none" class="pill cancel" @click="reset">重置</button><button hover-class="none" class="pill" @click="apply">完成</button></view>
				</template>
				<template v-else>
					<view class="grid-options">
						<button hover-class="none" v-for="value in choices" :key="value" class="chip" :class="{chosen: choice === value}" :aria-checked="choice === value" @click="choice = value">{{ choice === value ? '✓ ' : '' }}{{ value }}</button>
					</view>
					<view v-if="sheet === '烹饪用时'" class="row custom">
						<input class="fill" v-model="minutes" type="number" maxlength="4" placeholder="1–1440" />
						<text class="muted">分钟</text>
					</view>
					<view v-if="invalidMinutes" class="error">请输入 1 至 1440 的整数分钟。</view>
					<view v-if="sheet === '难度'" class="between selected-line">当前选择<text class="accent">{{ choice }}</text></view>
					<button hover-class="none" class="pill" :disabled="invalidMinutes" @click="apply">完成</button>
				</template>
			</hako-sheet>
			<view v-if="confirm" class="confirm center" @touchmove.stop.prevent>
				<view class="panel">
					<view class="heading">{{ confirm }}</view>
					<view class="muted">下次可以接着编辑这道菜。</view>
					<view class="decisions">
						<button hover-class="none" class="pill cancel" @click="confirm = ''">继续编辑</button>
						<button hover-class="none" class="pill" @click="draft">保存草稿</button>
					</view>
					<button hover-class="none" class="link center" @click="emit('close')">放弃修改</button>
				</view>
			</view>
		</template>
	</view>
</template>

<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { computed, ref, watch, type PropType } from 'vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner, type Dish, type Ingredient, type RecipeStep } from '@/stores/dinner'
	import { saveCategory } from '@/api/kitchen'
	import { message } from '@/api/validation'
	import { kitchen } from '@/utils/navigation'
	import FoodPicker from './food-picker.vue'
	import DishCover from './dish-cover.vue'
	import { categoryImage, fixed } from './category-art'
	import { recipePhotos, recipeSteps } from './demo-recipes'
	import IngredientEditor from './ingredient-editor.vue'
	import StepEditor from './step-editor.vue'
	import PhotoEditor from './photo-editor.vue'

	const props = defineProps({ initial: { type: Object as PropType<Dish>, required: true }, scenario: String, part: String, saveError: String, saving: Boolean })
	const emit = defineEmits<{ close: []; save: [dish: Dish] }>()
	const { theme } = useTheme()
	const store = useDinner()
	const scope = store.scope
	const source = props.initial
	const dish = ref({
		...source, photos: recipePhotos(source).slice(), steps: recipeSteps(source).slice(),
		tags: source.tags?.slice() ?? (source.flavor ? [source.flavor] : [])
	})
	const original = JSON.stringify(dish.value)
	const failed = ref(props.scenario === '上传失败')
	const retry = computed(() => props.saveError || props.scenario === '保存中断')
	const sections: Record<string, string> = { steps: '烹饪步骤', ingredients: '食材用量', photos: '管理照片' }
	const screen = ref(sections[props.part || ''] || '')
	const sheet = ref('')
	const preview = ref(false)
	const slide = ref(0)
	const confirm = ref('')
	const duplicate = computed(() => store.dishes.find(item => item.id !== dish.value.id && item.name === dish.value.name.trim()))
	const categoryId = ref(store.categories.find(item => item.name === source.category)?.id)
	const categoryMissing = ref(false)
	const expanded = ref(false)
	const categoryChoices = computed(() => {
		const rows = store.categories
		if (expanded.value || rows.length <= 6) return rows
		const selected = rows.find(row => row.name === dish.value.category)
		return selected && rows.indexOf(selected) >= 6 ? [...rows.slice(0,5), selected] : rows.slice(0,6)
	})
	function selectCategory(item: { id?: string; name: string }) {
		categoryId.value = item.id
		dish.value.category = item.name
		categoryMissing.value = false
	}
	watch(() => store.categories.map(({ id, name }) => ({ id, name })), rows => {
		if (!dish.value.category) return
		const selected = rows.find(row => categoryId.value ? row.id === categoryId.value : row.name === dish.value.category)
		if (selected) selectCategory(selected)
		else {
			categoryId.value = undefined
			dish.value.category = ''
			categoryMissing.value = true
		}
	})
	const ready = computed(() => !!dish.value.name.trim() && !duplicate.value &&
		store.categories.some(item => item.name === dish.value.category && (!scope || (item.id && item.id === categoryId.value))))
	const category = ref('')
	const creating = ref(false)
	const icon = ref('egg')
	const options = [
		{ title: '烹饪用时', icon: 'time', color: '#0072f5' },
		{ title: '难度', icon: 'pot', color: '#ed8b32' },
		{ title: '菜品标签', icon: 'star', color: '#a05dee' },
		{ title: '食材用量', icon: 'menu', color: '#11a46c' },
		{ title: '烹饪步骤', icon: 'book', color: '#0072f5' }
	] as const
	const values = computed(() => {
		const d = dish.value
		return [d.minutes ? d.minutes + ' 分钟' : '选择时长', d.difficulty, d.tags.join(' · ') || '添加',
			d.ingredients.length ? d.ingredients.length + ' 种' : '按 1 份添加', d.steps.length ? d.steps.length + ' 步' : d.sourceRecipeId ? '关联原菜谱' : '添加']
	})
	const choice = ref('')
	const minutes = computed({
		get: () => choice.value.split(' ')[0],
		set: (value: string) => { choice.value = value + ' 分钟' }
	})
	const invalidMinutes = computed(() => sheet.value === '烹饪用时' &&
		(!Number.isInteger(Number(minutes.value)) || Number(minutes.value) < 1 || Number(minutes.value) > 1440))
	const choices = computed(() => sheet.value === '难度' ? ['简单','适中','困难'] : [5,10,15,20,30,45,60,90,120].map(n => n + ' 分钟'))
	const groups = [{ name: '口味', items: ['咸甜','酸甜','微辣','清淡'] }]
	if (!store.scope) groups.push({ name: '特点', items: ['家常','快手','下饭','慢炖'] })
	const tags = ref<string[]>([])
	const extras = computed(() => tags.value.filter(tag => !groups.some(g => g.items.includes(tag))))
	const error = ref('')
	const custom = ref('')

	function top() { uni.pageScrollTo({ scrollTop: 0, duration: 0 }) }
	function enter(page: string) {
		screen.value = page
		top()
	}
	function resume() { enter('') }
	function saveIngredients(items: Ingredient[]) { dish.value.ingredients = items; resume() }
	function saveSteps(items: RecipeStep[]) { dish.value.steps = items; resume() }
	function savePhotos(photos: string[]) {
		dish.value.photos = photos
		dish.value.photo = photos[0] || ''
		failed.value = false
		resume()
	}
	function open(title: string) {
		if (title === '烹饪步骤' || title === '食材用量') return enter(title)
		error.value = custom.value = category.value = ''
		tags.value = dish.value.tags.slice()
		choice.value = title === '难度' ? dish.value.difficulty : (dish.value.minutes || 30) + ' 分钟'
		sheet.value = title
	}
	function toggle(tag: string) {
		const i = tags.value.indexOf(tag)
		if (i < 0 && store.scope) tags.value = [tag]
		else if (i < 0) tags.value.push(tag)
		else tags.value.splice(i,1)
		error.value = ''
	}
	function reset() {
		tags.value = []
		error.value = custom.value = ''
	}
	function addTag() {
		const value = custom.value.trim()
		if (!value) return
		if (tags.value.includes(value)) { error.value = '标签已存在'; return }
		toggle(value)
		custom.value = ''
	}
	function apply() {
		if (invalidMinutes.value) return
		if (sheet.value === '烹饪用时') dish.value.minutes = Number(minutes.value)
		if (sheet.value === '难度') dish.value.difficulty = choice.value
		if (sheet.value === '菜品标签') {
			if (custom.value.trim()) {
				addTag()
				if (error.value) return
			}
			dish.value.tags = tags.value.slice()
			dish.value.flavor = store.scope ? (tags.value[0] || '') : tags.value.find(t => groups[0].items.includes(t) || t === source.flavor) || ''
		}
		sheet.value = ''
	}
	async function create() {
		if (creating.value) return
		const name = category.value.trim()
		if (!name) { error.value = '请输入分类名称'; return }
		if ([...fixed,...store.categories].some(item => item.name === name)) { error.value = '分类已存在'; return }
		creating.value = true
		const categoryIcon = icon.value
		try {
			const created = scope ? await saveCategory(scope,name) : { name, id: undefined }
			if (scope !== store.scope) return
			const existing = store.categories.find(row => created.id ? row.id === created.id : row.name === name)
			if (existing) existing.icon = categoryIcon
			else store.categories.push({ ...created, icon: categoryIcon })
			store.rememberCategories()
			if (sheet.value === '新增分类' && category.value.trim() === name) {
				selectCategory(existing || created)
				sheet.value = ''
			}
		} catch (e) {
			if (sheet.value === '新增分类' && category.value.trim() === name) error.value = message(e)
		} finally { creating.value = false }
	}
	function togglePreview() { slide.value = 0; preview.value = !preview.value; top() }
	function back() {
		if (props.saving) return
		if (confirm.value) { confirm.value = ''; return }
		if (sheet.value) { sheet.value = ''; return }
		if (preview.value) return togglePreview()
		if (!props.scenario && original === JSON.stringify(dish.value)) emit('close')
		else confirm.value = '保存为草稿？'
	}
	function draft() {
		if (scope !== store.scope) return
		store.pendingDish = dish.value
		emit('close')
	}
	function save() {
		if (scope !== store.scope || props.saving) return
		if (!ready.value) { if (preview.value) togglePreview(); return }
		if (failed.value) return enter('管理照片')
		dish.value.name = dish.value.name.trim()
		emit('save', { ...dish.value })
	}
</script>

<style scoped>
	.form, .preview { padding: 12px 16px 120px; }
	.form.has-error { padding-bottom: 178px; }
	.form .main { padding: 16px; }
	.name { font-size: 20px; font-weight: 600; height: 48px; line-height: 48px; }
	.main .name { border-bottom: 1px solid var(--line); }
	.main .muted { font-size: 13px; }
	.label { font-weight: 600; }
	.category-label { min-height: 48px; margin-top: 4px; }
	.category-label .link { gap: 4px; }
	.form .category { box-sizing: border-box; height: 44px; padding: 0 12px; max-width: 100%; gap: 6px; }
	.category image { width: 26px; height: 26px; flex: none; }
	.category.chosen { box-shadow: inset 0 0 0 1px var(--accent); }
	.main .all-categories { margin: 8px 0 -8px; }
	.form .upload { margin-top: 16px; min-height: 80px; padding: 12px 16px; gap: 12px; font-weight: 600; }
	.upload .badge, .upload .media { width: 56px; height: 56px; border-radius: 14px; }
	.upload .muted, .visibility .muted { margin-top: 4px; font-size: 13px; }
	.import-hint { margin: -4px 4px 12px; }
	.more.heading { margin: 20px 4px 12px; font-size: 16px; }
	.details .option { min-height: 56px; margin: 0 16px; gap: 12px; }
	.details .option + .option { border-top: 1px solid var(--line); }
	.option .muted { text-align: right; }
	.badge { width: 32px; height: 32px; border-radius: 10px; }
	.form .visibility { margin-top: 16px; min-height: 60px; padding: 12px 16px; box-sizing: border-box; gap: 12px; }
	.visibility switch { transform: scale(.82); transform-origin: right; }
	.editor .controls { gap: 12px; padding-bottom: var(--safe); flex-wrap: wrap; }
	.controls .retry { width: 100%; padding: 10px 12px; border-radius: 14px; background: #fff0ed; color: #ac3221; box-sizing: border-box; }
	.controls .pill { height: 46px; }
	.controls .soft { width: 32%; }
	.preview .hero { width: 100%; height: 252px; flex-direction: column; gap: 12px; border-radius: 24px; overflow: hidden; margin-bottom: 16px; }
	.preview .no-photo { background: #fff; gap: 12px; color: var(--accent); }
	.no-photo .row { gap: 6px; }
	.preview .summary .name { height: auto; line-height: 28px; margin-bottom: 10px; overflow-wrap: anywhere; }
	.no-photo image { width: 110px; height: 97px; }
	.preview .summary { padding: 16px; margin-bottom: 16px; }
	.summary .chip { height: 32px; padding: 0 12px; }
	.line { min-height: 44px; gap: 12px; overflow-wrap: anywhere; }
	.step-preview { gap: 12px; padding-top: 16px; overflow-wrap: anywhere; }
	.step-preview .media { width: 60px; height: 60px; border-radius: 12px; }
	.step-preview .muted { margin-top: 4px; line-height: 1.6; }
	.grid-options { display: grid; grid-template-columns: repeat(3,1fr); gap: 8px; }
	.grid-options .chip { height: 44px; padding: 0; }
	.selected-line { height: 58px; }
	.group { margin-bottom: 22px; }
	.group .chips { margin-top: 14px; }
	.group .chip { height: 44px; padding: 0; }
	.custom { gap: 12px; margin: 12px 0; padding: 0 16px; background: #f5f6fa; border-radius: 12px; }
	.custom input { height: 48px; }
</style>
