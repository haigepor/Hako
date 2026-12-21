<template>
	<hako-sheet v-if="ideas.panel === 'filter'" title="筛选手记" @close="ideas.panel = ''">
		<scroll-view scroll-y class="conditions" :show-scrollbar="false">
			<view v-for="group in groups" :key="group.key" class="condition">
				<view class="subtitle">{{ group.title }}</view>
				<view class="options">
					<button hover-class="none" v-for="option in group.options" :key="option.label" class="option center"
						:aria-pressed="draft[group.key] === option.value" @click="select(group.key, option.value)">
						<view class="center label" :class="{ chosen: draft[group.key] === option.value }">
							<hako-icon v-if="draft[group.key] === option.value" name="check" :size="15" :color="theme.accent" />
							{{ option.label }}
						</view>
					</button>
				</view>
			</view>
			<button hover-class="none" class="between toggle" @click="expanded = !expanded">
				<text class="subtitle">{{ expanded ? '收起条件' : '更多条件' }}</text>
				<view class="row hint">季节、预约、精力、双人状态<hako-icon name="down" :size="15" :class="{ up: expanded }" /></view>
			</button>
		</scroll-view>
		<view v-if="count === 0" class="hint center empty-hint">没有符合条件的灵感，试着减少几个条件</view>
		<view class="row actions">
			<button hover-class="none" class="pill reset" @click="reset">重置</button>
			<button hover-class="none" v-if="unavailable" class="pill fill" @click="recount">加载失败，点此重试</button>
			<button hover-class="none" v-else class="pill fill" :disabled="count === null || count === 0" @click="ideas.apply(draft)">
				{{ count === null ? '正在查找…' : '查看 ' + count + ' 个结果' }}
			</button>
		</view>
	</hako-sheet>
</template>

<script setup lang="ts">
	import { computed, ref, watch } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useIdeas, type JournalFilter } from '@/stores/ideas'
	import { useSpace } from '@/stores/space'
	import { feed } from '@/api/ideas'
	import { personal } from '@/utils/navigation'

	const ideas = useIdeas()
	const space = useSpace()
	const { theme } = useTheme()
	const draft = ref<JournalFilter>({ ...ideas.filter })
	const expanded = ref(false)
	const count = ref<number | null>(null)
	const unavailable = ref(false)

	type Key = Exclude<keyof JournalFilter, 'q' | 'category' | 'seed'>
	function group<K extends Key>(key: K, title: string, entries: [string, JournalFilter[K]][]) {
		return { key, title, options: [{ label: '不限', value: undefined }, ...entries.map(([label, value]) => ({ label, value }))] }
	}
	const basic = [
		group('minutes', '可用时间', [['30 分钟内',30], ['1 小时内',60], ['3 小时内',180], ['半天内',360], ['全天内',1440]]),
		group('budget', '双人预算', [['免费',0], ['50 元以内',50], ['100 元以内',100], ['300 元以内',300]]),
		group('place', '地点', [['室内','室内'], ['室外','室外']]),
		group('weather', '适合天气', [['晴天','晴'], ['雨天','雨'], ['雪天','雪']]),
		group('mood', '现在的心情', [['想放松','放松'], ['找新鲜感','新鲜感'], ['要仪式感','仪式感']])
	]
	const extra = [
		group('season', '适合季节', [['春','春'], ['夏','夏'], ['秋','秋'], ['冬','冬']]),
		group('preparation', '准备程度', [['随时开始','随时开始'], ['简单准备','简单准备'], ['提前预约','提前预约']]),
		group('energy', '精力', [['低','低'], ['中','中'], ['高','高']]),
		group('state', '我的收藏与双人状态', [['已收藏','favorite'], ['我想做','mine'], ['对方想做','partner'], ['都想做','both'], ['已安排','planned'], ['已完成','done']])
	]
	expanded.value = extra.some(g => draft.value[g.key] !== undefined)
	const groups = computed(() => expanded.value ? [...basic, ...extra] : basic.map(g => ({
		...g, options: g.options.filter((o, index) => index < 4 || o.value === draft.value[g.key])
	})))

	function select(key: Key, value: JournalFilter[Key]) {
		if (key === 'state' && value && (space.demo || !space.signedIn || (!space.pair && value !== 'favorite'))) {
			ideas.panel = ''
			return personal('space')
		}
		draft.value = { ...draft.value, [key]: value }
	}

	function reset() {
		draft.value = { q: ideas.filter.q, category: ideas.filter.category }
		expanded.value = false
	}

	const revision = ref(0)
	function recount() { revision.value++ }
	watch([draft, revision], ([filter], _, cleanup) => {
		if (ideas.panel !== 'filter') return
		count.value = null
		unavailable.value = false
		let active = true
		const timer = setTimeout(async () => {
			try {
				const page = await feed({ ...filter, kind: 'original', limit: 1 })
				if (active) count.value = page.total
			} catch {
				if (active) unavailable.value = true
			}
		}, 180)
		cleanup(() => { active = false; clearTimeout(timer) })
	}, { immediate: true })
</script>

<style scoped>
	.conditions { height: min(59vh,545px); }
	.condition { padding: 4px 0 10px; }
	.subtitle { font-size: 16px; font-weight: 600; }
	.options { display: flex; flex-wrap: wrap; gap: 0 7px; margin-top: 4px; }
	.options .option { flex: 1 0 auto; height: 44px; }
	.label { width: 100%; box-sizing: border-box; padding: 0 10px; border-radius: 20px; background: #f3f4f6; height: 34px; gap: 3px; color: #46474d; font-size: 13px; }
	.label.chosen { background: var(--tint); color: var(--accent); font-weight: 600; }
	.conditions .toggle { width: 100%; height: 48px; }
	.hint { color: #71717a; font-size: 13px; gap: 5px; }
	.empty-hint { padding-top: 6px; }
	.up { transform: rotate(180deg); }
	.actions { margin-top: 14px; gap: 10px; }
	.actions .reset { background: #f3f4f6; color: #44454a; width: 27%; }
	@media (max-width: 360px) {
		.label { padding: 0 6px; }
	}
</style>
