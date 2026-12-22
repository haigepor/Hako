<template>
	<view v-if="dish && (!store.scope || dish.steps)" class="life detail" :class="{ reading: screen === 'dish' }" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view v-if="screen === 'dish'">
			<view class="album" :class="{ blank: !photos.length }">
				<swiper v-if="photos.length" class="cover" :current="current" :duration="220" @change="current = $event.detail.current">
					<swiper-item v-for="(photo, i) in photos" :key="photo">
						<view class="media slide" :aria-label="'放大第 ' + (i + 1) + ' 张照片'" @click="preview(i)">
							<hako-photo v-if="Math.abs(i - current) <= 1" eager :src="photo" />
						</view>
					</swiper-item>
				</swiper>
				<view v-else class="cover"><dish-cover photo="" :category="dish.category" /></view>
				<hako-header :title="scrolled ? dish.name : ''" :glass="!scrolled" pinned :raised="scrolled" />
				<view class="row thumbs">
					<scroll-view v-if="photos.length > 1" scroll-x class="fill strip" :show-scrollbar="false" :scroll-into-view="'thumb-' + current">
						<view class="row">
							<button v-for="(photo, i) in photos" :id="'thumb-' + i" :key="photo" class="center touch" :aria-label="'查看第 ' + (i + 1) + ' 张照片'"
								:aria-checked="current === i" hover-class="none" @click="current = i">
								<view class="media" :class="{ active: current === i }"><hako-photo :src="thumbnailPath(photo)" /></view>
							</button>
						</view>
					</scroll-view>
					<button v-else-if="!originals.length" class="row glass" hover-class="none" @click="edit('photos')">
						<hako-icon name="camera" :size="18" />添加照片
					</button>
					<button class="row glass favorite" :class="{ loved: dish.favorite }" :disabled="marking"
						:aria-label="dish.favorite ? '取消最爱' : '设为最爱'" hover-class="none" @click="mark">
						<hako-icon :name="dish.favorite ? 'heartOn' : 'heart'" :color="dish.favorite ? '#e11d48' : '#52525b'" />最爱
					</button>
				</view>
			</view>
			<recipe-body class="overview" :name="dish.name" :minutes="dish.minutes" :steps="steps" :visible="visible"
				:count="previewCount" :base="portions" :items="materials" :linked="!!dish.sourceRecipeId && !dish.steps?.length" editable
				@change="previewCount = $event" @edit="edit" @finish="screen = 'done'">
				<template #actions>
					<text v-if="dish.hidden" class="muted">已隐藏</text>
					<button v-if="!recipes[dish.id]" class="row link" hover-class="none" @click="edit()">
						<hako-icon name="edit" :color="theme.accent" :size="16" />编辑
					</button>
					<text v-else-if="choice" class="status">已加入菜单</text>
				</template>
				<template #meta>
					<view v-if="tagsLine" class="muted tags">{{ tagsLine }}</view>
					<button v-if="dish.sourceRecipeId" class="row link original-recipe" hover-class="none"
						@click="kitchen('recipes','id=' + dish.sourceRecipeId + '&fromDish=1&name=' + encodeURIComponent(dish.name))">
						<hako-icon name="book" :color="theme.accent" :size="18" />查看原菜谱与图文步骤<hako-icon name="next" :color="theme.accent" :size="15" />
					</button>
				</template>
				<template #taste>
					<view v-if="unmeasured.length" class="source-amounts">
						<view>原菜谱补充 · 不计入买菜清单</view>
						<text>{{ unmeasured.join('、') }}</text>
					</view>
					<view class="info">
						<view class="between heading">
							<view class="row">我的口味<text v-if="preferred && preferred === currentTaste" class="applied">已用偏好</text></view>
							<button v-if="!dish.hidden" class="row link" hover-class="none" @click="taste()">修改</button>
						</view>
						<view class="note">{{ currentTaste || '原味' }}</view>
						<view v-if="otherTaste" class="notice">{{ store.partner }}：{{ otherTaste }}</view>
						<button v-if="!dish.hidden && hint && hint !== currentTaste" class="row hint" hover-class="none" @click="taste(hint)">
							<image v-if="store.avatar" class="avatar" :src="store.avatar" mode="aspectFill" />
							<text class="fill ellipsis">{{ dish.id === 'wings' ? hint : '默认口味：' + hint }}</text>
							<text>采用</text>
						</button>
					</view>
				</template>
				<template #reminder>
					<view class="reminder">
						<view>我的口味：{{ currentTaste || '原味' }}</view>
						<view v-if="otherTaste">{{ store.partner }}：{{ otherTaste }}</view>
					</view>
				</template>
				<button class="row records" hover-class="none" @click="openRecords">
					<view class="center diary"><hako-icon name="history" color="#b45309" :size="19" /></view>
					我们的美食记录<text class="fill muted">{{ recordSummary }}</text><hako-icon name="next" :size="15" color="#a1a1aa" />
				</button>
			</recipe-body>
			<view class="footer actions">
				<button class="pill soft" hover-class="none" @click="kitchen('menu')">{{ store.menuTitle }}</button>
				<button v-if="dish.hidden" class="pill" hover-class="none" @click="edit()">编辑隐藏菜品</button>
				<button v-else class="pill" hover-class="none" :disabled="store.writing" @click="select">
					<hako-icon :name="mine ? 'check' : 'add'" color="white" />{{ mine ? '已加入 · 调整' : choice ? '我也想吃' : '加入菜单' }}
				</button>
			</view>
		</view>
		<template v-else>
			<hako-header :title="screen === 'past' ? '我们的美食记录' : '完成跟做'" intercept @back="screen = 'dish'" />
			<view v-if="screen === 'past' && !store.scope" class="sections">
				<view v-if="times" class="panel past">
					<view class="heading">{{ dish.name }}</view>一起吃过 <text class="accent">{{ times }}</text> 次
					<view class="muted">{{ todayNote ? '今天已记录' : recorded.length ? '最近记录：' + recorded[0].time : '上次做这道菜是 12 月 15 日' }}</view>
				</view>
				<view v-if="store.sample && (memories.length || todayNote)" class="heading month">{{ month }}</view>
				<view v-if="todayNote" class="panel memory"><view class="between">{{ store.me }}<text class="muted">今天</text></view>{{ todayNote }}</view>
				<view v-for="(item, i) in memories" :key="i" class="panel memory">
					<view class="between">{{ item.person }}<text class="muted">{{ item.time }}</text></view>
					<view v-if="item.photo" class="media"><hako-photo :src="item.photo" /></view>
					{{ item.title }}
				</view>
				<hako-empty v-if="!times" :art="artwork + 'life/diary.webp'"
					title="还没有这道菜的记录" :hint="`第一次一起做${dish.name}，味道怎么样？`" />
				<view class="footer"><button hover-class="none" class="pill" @click="journal"><hako-icon v-if="!todayNote" name="add" color="#fff" :size="18" />{{ todayNote ? '编辑今天的记录' : '记一笔' }}</button></view>
			</view>
			<view v-else-if="screen === 'done'" class="sections">
				<view class="panel finished">
					<view v-if="photos.length" class="media"><hako-photo :src="thumbnailPath(photos[0])" /></view>
					<image v-else :src="artwork + 'kitchen/dine.png'" mode="aspectFit" />
					<view class="title">{{ dish.name }}，上桌啦！</view>
					<view class="muted">{{ recordMenu ? '记录这顿饭时，已为你选好今天的菜单。' : '记下这次的味道，下回做时有个参考。' }}</view>
					<button class="pill" hover-class="none" @click="writeRecord"><hako-icon name="edit" color="#fff" :size="18" />记一笔</button>
					<button class="link center" hover-class="none" @click="openRecords">查看美食记录<hako-icon name="next" :size="15" :color="theme.accent" /></button>
				</view>
				<button class="center replay" hover-class="none" @click="screen = 'dish'"><hako-icon name="book" color="#52525b" :size="17" />回看步骤</button>
			</view>
		</template>
		<hako-gallery v-if="viewing" :photos="photos" :start="current" @close="viewing = false" />
		<choice-sheet v-if="sheet === 'adjust'" :dish="dish" @close="sheet = ''" />
		<hako-sheet class="overlay" v-if="sheet === 'taste'" title="口味备注" @close="sheet = ''">
			<view class="muted scope">{{ dish.name }} · {{ store.menuTitle }} · {{ portions }} 份</view>
			<view class="heading">口味偏好　<text class="muted">可多选</text></view>
			<view class="row taste-options">
				<button hover-class="none" v-for="tag in flavors" :key="tag" class="chip" :class="{ chosen: selected.includes(tag) }" @click="selected = toggleFlavor(selected,tag)">{{ selected.includes(tag) ? '✓ ' : '' }}{{ tag }}</button>
			</view>
			<view class="heading">补充说明</view>
			<view class="field addition">
				<textarea v-model="description" :maxlength="store.scope ? 40 : 100" :cursor-spacing="84" placeholder="这次有什么口味要求？" />
				<view class="muted">{{ description.length }}/{{ store.scope ? 40 : 100 }}</view>
			</view>
			<view class="between remember">记为我的下次口味<switch :color="theme.accent" :checked="preference === 'save'" @change="preference = preference === 'save' ? 'keep' : 'save'" /></view>
			<view v-if="preferred && preference !== 'save'" class="between previous">
				<text class="muted fill">{{ preference === 'clear' ? '下次不再自动带入口味' : '下次默认：' + preferred }}</text>
				<button hover-class="none" class="link" @click="preference = preference === 'clear' ? 'keep' : 'clear'">{{ preference === 'clear' ? '撤销' : '清除偏好' }}</button>
			</view>
			<view v-if="!mine && store.scope" class="muted">加入菜单后生效</view>
			<view v-if="tasteStamp !== ownTaste" class="muted">菜单有变化，当前口味：{{ currentTaste || '原味' }}</view>
			<view class="decisions">
				<button hover-class="none" class="pill cancel" @click="selected = []; description = ''; preference = 'keep'">重置</button>
				<button hover-class="none" class="pill" :disabled="store.writing" @click="saveTaste">{{ tasteStamp === ownTaste ? '完成' : '核对口味' }}</button>
			</view>
		</hako-sheet>
		<hako-sheet class="overlay" v-if="sheet === 'journal'" title="记一笔" @close="sheet = ''">
			<view class="muted scope">{{ dish.name }}　·　今天</view>
			<textarea class="field memo" v-model="memo" maxlength="100" placeholder="今天这道菜怎么样？" />
			<view class="row taste-options presets">
				<button hover-class="none" v-for="item in phrases" :key="item" class="chip fill chosen" @click="memo = item">{{ item }}</button>
			</view>
			<button hover-class="none" class="pill" :disabled="!memo.trim()" @click="saveMemo">保存记录</button>
		</hako-sheet>
	</view>
	<view v-else class="life detail" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<hako-header title="菜品详情" />
		<hako-skeleton v-if="store.loading || auth.busy || (dish && connection !== 'retrying') || (space.signedIn && space.pair === undefined && !space.failed)" layout="note" label="正在加载菜品" />
		<hako-empty v-else-if="dish" failed title="菜品详情暂时无法同步" hint="网络恢复后会自动重试。" action="重新加载" @action="retryDetail" />
		<hako-empty v-else-if="space.failed && !store.scope" :art="artwork + 'kitchen/dine.png'"
			title="双人空间加载失败" action="重新加载" @action="space.refresh()" />
		<hako-empty v-else-if="store.failure" :art="artwork + 'kitchen/dine.png'"
			title="菜品加载失败" :hint="store.failure" action="重新加载" @action="store.refresh(false)" />
		<hako-empty v-else :art="artwork + 'kitchen/not-found.png'" title="找不到这道菜"
			hint="菜品可能已移除，或不在当前厨房里。" action="去选菜" @action="kitchen('choose')" />
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { ingredientsForDish } from './recipe-import'
	import { thumbnailPath } from '@/api/images'
	import { artwork, kitchenArt } from '@/utils/artwork'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { computed, ref, watch } from 'vue'
	import { onLoad, onShow, onHide, onPageScroll } from '@dcloudio/uni-app'
	import HakoGallery from '@/components/hako-gallery/hako-gallery.vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner, tasteText, toggleFlavor } from '@/stores/dinner'
	import { archiveRecords } from '@/api/record-archive'
	import { useSpace } from '@/stores/space'
	import { useAuthStore } from '@/stores/auth'
	import { useSpaceSync } from '@/composables/useSpaceSync'
	import { kitchen } from '@/utils/navigation'
	import ChoiceSheet from './choice-sheet.vue'
	import DishCover from './dish-cover.vue'
	import RecipeBody from './recipe-body.vue'
	import { houseCover, recipe, type Recipe } from './recipes-api'
	import { illustratedSteps, withIllustrations } from './recipe-presentation'
	import { ingredientQuantity, recipePhotos, recipeSteps, recipes } from './demo-recipes'

	const { theme } = useTheme()
	const scrolled = ref(false)
	onPageScroll(({ scrollTop }) => { scrolled.value = scrollTop > 0 })
	const store = useDinner()
	const space = useSpace()
	const auth = useAuthStore()
	const id = ref('')
	const screen = ref<'dish' | 'done' | 'past'>('dish')
	const sheet = ref('')
	const note = ref('')
	const tags = ref<string[]>([])
	const tasteStamp = ref('')
	const current = ref(0)
	const dish = computed(() => store.dishes.find(d => d.id === id.value))
	const tagsLine = computed(() => {
		const row = dish.value
		return row ? [...new Set([row.difficulty, row.flavor, ...(row.tags ?? [])].filter(Boolean))].join(' · ') : ''
	})
	const marking = ref(false)
	const choice = computed(() => store.choices.find(c => c.id === id.value))
	const portions = computed(() => choice.value?.portions ?? 1)
	const previewCount = ref(1)
	watch(portions, value => { previewCount.value = value }, { immediate: true })
	const materials = computed(() => (dish.value?.ingredients ?? []).map(item => ({
		name: item.name, icon: item.icon, quantity: ingredientQuantity(item, previewCount.value)
	})))
	const mine = computed(() => choice.value?.person === 'partner' ? undefined : choice.value)
	const otherTaste = computed(() => choice.value?.partnerTaste ? tasteText(choice.value.partnerTaste) : '')
	const customized = ref(false)
	const currentTaste = computed(() => mine.value ? tasteText(mine.value)
		: customized.value ? tasteText({ tags: tags.value, note: note.value }) : preferred.value)
	const preferred = computed(() => tasteText({ tags: dish.value?.preferredTags, note: dish.value?.preferredNote || '' }))
	const hint = computed(() => preferred.value || (id.value === 'wings' ? store.preference : recipes[id.value]?.hint))
	const originals = computed(() => dish.value ? recipePhotos(dish.value) : [])
	// 链接的封面和步骤仅用于阅读，不能作为私人上传内容提交给厨房。
	const linked = ref<Recipe>()
	const unmeasured = computed(() => {
		if (!linked.value || !dish.value) return []
		const names = new Set(dish.value.ingredients.map(i => i.name))
		return ingredientsForDish(linked.value.materials).pending
			.filter(row => !names.has(row.name)).map(row => row.name + ' ' + row.original)
	})
	watch(() => dish.value?.sourceRecipeId, async (source, _, cleanup) => {
		linked.value = undefined
		if (!source) return
		let current = true
		cleanup(() => { current = false })
		try {
			const result = await recipe(source)
			if (current) linked.value = result
		} catch {
			// 原菜谱入口仍可单独重试；私人用量和编辑操作不依赖上游。
		}
	}, { immediate: true })
	const photos = computed(() => {
		const cover = houseCover(dish.value?.illustrationId ?? '') || linked.value?.cover
		return !originals.value.length && cover ? [cover] : originals.value
	})
	const steps = computed(() => {
		if (!dish.value) return []
		const own = recipeSteps(dish.value)
		if (!linked.value) return withIllustrations(own, dish.value.illustrationId)
		const source = illustratedSteps(linked.value)
		if (!own.length) return source
		return withIllustrations(own, dish.value.illustrationId).map((step, i) => {
			const original = source[i]
			if (step.photo || !original || step.title !== original.title || step.text !== original.text) return step
			return { ...step, photo: original.photo, thumbnail: original.thumbnail }
		})
	})
	const viewing = ref(false)
	const memo = ref('')
	const now = new Date()
	const month = computed(() => todayNote.value || recorded.value.length ? now.getFullYear() + ' 年 ' + (now.getMonth()+1) + ' 月' : '2026 年 12 月')
	const todayNote = computed(() => store.notes[id.value])
	const phrases = ['一起做饭', '今天你掌勺', '下次还想吃']
	const flavors = computed(() => [...new Set(['原味','少糖','不放葱','多留汁','少油','微辣', ...(dish.value?.preferredTags ?? []),
		...(choice.value?.tags ?? []), ...tags.value])])
	const selected = ref<string[]>([])
	const description = ref('')
	const preference = ref<'keep' | 'save' | 'clear'>('keep')
	const ownTaste = computed(() => JSON.stringify([mine.value?.tags, mine.value?.note, preferred.value]))
	let savePreference: boolean | undefined
	const recorded = computed(() => store.memories.filter(m => m.dishes.includes(id.value)))
	const times = computed(() => recorded.value.length + Number(Boolean(todayNote.value)) + (id.value === 'wings' ? 6 : 0))
	const memories = computed(() => [
		...recorded.value.map(m => ({ ...m, person: store.sample ? store.me : '我们的日常' })),
		...(id.value === 'wings' ? [
			{ person: store.me, time: '12 月 15 日 19:26', title: '这次少放了糖，刚刚好。', photo: kitchenArt + 'step4.jpg' },
			{ person: store.partner, time: '12 月 6 日 18:40', title: '第一次一起做，连酱汁都没剩。', photo: kitchenArt + 'table.jpg' }
		] : [])
	])
	onLoad(options => {
		id.value = options?.id ?? ''
		if (!store.scope) note.value = dish.value?.preferredNote || ''
	})
	const connection = useSpaceSync({ dish: () => dish.value }, () => !!dish.value)
	const visible = ref(false)
	onShow(() => { visible.value = true })
	onHide(() => { visible.value = false })
	const counts = ref('')
	const recordSummary = computed(() => store.scope ? counts.value || '查看关联记录' : times.value ? '一起吃过 ' + times.value + ' 次' : '还未记录')
	const recordMenu = computed(() => store.scope && choice.value && store.mealDate === store.today ? store.menuId : '')
	watch(() => visible.value && dish.value?.steps && store.scope, async (scope, _, cleanup) => {
		if (!scope) return
		let active = true
		cleanup(() => { active = false })
		try {
			const { total, mealCount } = await archiveRecords(scope, 'search', { dishId: id.value, limit: 1 })
			if (active) counts.value = total + ' 条记录' + (mealCount == null ? '' : ' · ' + mealCount + ' 份菜单')
		} catch {
			// 统计不可用时仍可进档案页重试，不把未知显示成零条。
			if (active) counts.value = ''
		}
	})
	function openRecords() {
		if (store.scope) kitchen('archive', 'tab=search&dishId=' + id.value)
		else screen.value = 'past'
	}
	function writeRecord() {
		if (store.scope) kitchen('record', recordMenu.value ? 'orderId=' + recordMenu.value : '')
		else journal()
	}
	function edit(part?: 'photos' | 'ingredients' | 'steps') {
		sheet.value = ''
		kitchen('manage', 'edit=' + id.value + (part ? '&part=' + part : ''))
	}
	async function mark() {
		if (!dish.value || marking.value) return
		marking.value = true
		await store.mark(dish.value, !dish.value.favorite)
		marking.value = false
	}
	async function retryDetail() {
		if (!dish.value) return
		try { await store.full(dish.value) }
		catch { uni.showToast({ title: '菜品加载失败，请稍后重试', icon: 'none' }) }
	}
	watch(() => [store.scope, store.mealDate], () => {
		sheet.value = ''
		previewCount.value = portions.value
		customized.value = false
		savePreference = undefined
		tags.value = []
		note.value = ''
	})
	watch(() => store.scope, () => {
		counts.value = ''
		viewing.value = false
		screen.value = 'dish'
		current.value = 0
	})
	watch(photos, (list, before) => {
		const kept = list.indexOf(before[current.value])
		current.value = Math.max(0, kept)
		if (!list.length) viewing.value = false
	})
	watch(screen, () => uni.pageScrollTo({ scrollTop: 0, duration: 0 }), { flush: 'post' })

	function journal() {
		memo.value = todayNote.value || '两个人一起做，味道刚刚好。'
		sheet.value = 'journal'
	}
	function saveMemo() {
		if (!memo.value.trim()) return
		store.notes[id.value] = memo.value.trim()
		sheet.value = ''
	}
	function taste(pref?: string) {
		tasteStamp.value = ownTaste.value
		const useHint = (pref || (!mine.value && !customized.value)) && preferred.value
		selected.value = [...(useHint ? dish.value?.preferredTags ?? [] : mine.value?.tags ?? tags.value)]
		description.value = useHint ? dish.value?.preferredNote || '' : pref ?? mine.value?.note ?? note.value
		preference.value = savePreference === undefined ? 'keep' : savePreference ? 'save' : 'clear'
		sheet.value = 'taste'
	}
	function rememberTaste() {
		if (savePreference === undefined || !dish.value) return
		dish.value.preferredNote = savePreference ? note.value : ''
		dish.value.preferredTags = savePreference ? tags.value : []
		savePreference = undefined
	}
	async function saveTaste() {
		if (tasteStamp.value !== ownTaste.value) {
			tasteStamp.value = ownTaste.value
			uni.showToast({ title: '请核对最新口味后再点完成', icon: 'none' })
			return
		}
		const change = { tags: [...selected.value], note: description.value.trim() }
		const nextPreference = preference.value === 'keep' ? undefined : preference.value === 'save'
		if (mine.value && !await store.select({ ...mine.value, ...change }, nextPreference)) return
		customized.value = !mine.value
		savePreference = nextPreference
		tags.value = change.tags
		note.value = change.note
		if (mine.value || !store.scope) rememberTaste()
		sheet.value = ''
	}
	async function select() {
		if (!dish.value || store.writing) return
		if (mine.value) {
			sheet.value = 'adjust'
			return
		}
		const custom = customized.value ? { tags: tags.value, note: note.value } : undefined
		if (await store.join(dish.value, custom, savePreference)) {
			rememberTaste()
			customized.value = false
		}
	}
	function preview(i: number) {
		current.value = i
		viewing.value = true
	}

	usePullRefresh(async () => {
		if (store.scope) await retryDetail()
	})
</script>

<style scoped>
	.original-recipe { gap: 6px; font-weight: 500; justify-content: flex-start; }
	.source-amounts { padding: 12px 16px; background: #f6f7fa; border-radius: 14px; color: #626775; font-size: 13px; line-height: 21px; }
	.source-amounts view { font-weight: 600; color: #393d46; margin-bottom: 4px; }
	.detail {
		--ink: #18181b;
		--quiet: #71717a;
		--line: #eeeef0;
		padding-bottom: calc(88px + var(--safe));
		overflow-wrap: anywhere;
	}
	.detail .sections { padding: 12px 16px 0; }
	.detail .footer { padding: 12px 16px var(--safe); box-shadow: 0 -4px 18px #18181b06; }
	.detail .actions .soft { flex: .75; }
	.detail .actions .pill { height: 48px; font-size: 15px; }
	.detail .link { min-width: 44px; gap: 5px; font-weight: 500; }
	.info .heading .link, .actions .link { justify-content: flex-end; }
	.detail .heading { font-size: 16px; }
	.detail .title { font-size: 24px; font-weight: 700; line-height: 1.4; gap: 10px; }
	.album { position: relative; height: clamp(246px, 34vh, 340px); background: #f4f4f5; }
	.album.blank { background: #fff4e8; height: clamp(216px, 30vh, 270px); }
	.album .cover { position: absolute; inset: 0; width: 100%; height: 100%; }
	.album.blank .cover { top: 12px; height: calc(100% - 40px); }
	.slide { width: 100%; height: 100%; }
	.thumbs { position: absolute; left: 16px; right: 16px; bottom: 36px; gap: 5px; }
	.strip .touch { flex: none; margin-right: 4px; }
	.thumbs .media { width: 42px; height: 42px; box-sizing: border-box; border-radius: 12px; opacity: .8; transition: opacity 160ms ease, border-color 160ms ease, transform 160ms ease; }
	.thumbs .active { border: 2px solid white; opacity: 1; box-shadow: 0 2px 8px #18181b26; }
	.thumbs .glass { flex: none; color: #3f3f46; height: 44px; gap: 6px; font-size: 14px; background: #fffffff2; padding: 0 14px; border-radius: 24px; }
	.thumbs .favorite { margin-left: auto; }
	.thumbs .loved { background: #fff1f2; color: #be123c; }
	.status { color: #137649; font-size: 13px; font-weight: 500; }
	.tags { margin-top: 4px; }
	.info .heading { margin-top: 12px; padding-top: 4px; border-top: 1px solid var(--line); min-height: 44px; }
	.applied { margin-left: 8px; font-size: 12px; font-weight: 500; color: var(--accent); background: var(--tint); padding: 3px 9px; border-radius: 12px; }
	.info .notice { text-align: left; margin: 6px 0 0; font-size: 14px; color: #52525b; }
	.info .note { font-size: 16px; line-height: 24px; white-space: pre-wrap; }
	.info .hint { margin-top: 12px; background: var(--tint); color: var(--accent); font-size: 14px; min-height: 48px; padding: 0 12px; border-radius: 16px; gap: 10px; }
	.hint image { width: 32px; height: 32px; }
	.detail .records { min-height: 68px; gap: 8px; width: 100%; border-top: 1px solid var(--line); font-weight: 500; }
	.records text { font-size: 13px; text-align: right; }
	.diary { width: 33px; height: 33px; border-radius: 11px; background: #fff4e4; }
	.finished .media { width: 100%; height: clamp(180px, 33vh, 300px); }
	.reminder { margin: 16px 4px; color: #52525b; font-size: 14px; line-height: 24px; }
	.finished { text-align: center; }
	.finished image { width: 156px; height: 136px; margin: 28px auto 0; }
	.finished .title { margin: 20px 20px 8px; font-size: 22px; }
	.finished .muted { margin: 0 20px; }
	.finished .pill { margin: 24px 20px 4px; }
	.finished .link { justify-content: center; margin: 0 auto 12px; }
	.detail .replay { margin-top: 12px; gap: 6px; width: 100%; min-height: 44px; color: #52525b; }
	.memory, .past { padding: 16px; margin: 12px 0; }
	.past .accent { font-size: 23px; font-weight: bold; }
	.past .muted { margin-top: 6px; }
	.memory .media { width: 100%; height: 164px; margin: 12px 0; border-radius: 12px; }
	.scope { margin: -10px 0 20px; }
	.taste-options { gap: 8px; margin: 10px 0 19px; flex-wrap: wrap; }
	.taste-options .chip { padding: 0 10px; min-height: 44px; }
	.addition { margin: 9px 0 10px; }
	.addition textarea { width: 100%; height: 49px; font-size: 14px; }
	.addition .muted { text-align: right; font-size: 12px; }
	.remember { min-height: 44px; }
	.remember switch { transform: scale(.85); transform-origin: right; }
	.previous { gap: 12px; overflow-wrap: anywhere; }
	.field.memo { box-sizing: border-box; width: 100%; height: 94px; }
	.presets { margin: 17px 0 52px; }
	@media (max-width: 350px) {
		.detail .actions .pill { font-size: 14px; }
	}
</style>
