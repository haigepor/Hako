<template>
	<hako-sheet travel title="行李清单" @close="emit('close')">
		<view class="travel packing">
			<view class="between progress-card">
				<view>
					<view class="row progress-head">
						<text class="strong">已准备 {{ doneCount }} / {{ items.length }} 项</text>
						<text class="sync-pill" :class="{ cloud: cloudSynced }">
							{{ syncing ? '同步中…' : cloudSynced ? (isShared ? '双人同步' : '云端已同步') : '仅在本机' }}
						</text>
					</view>
					<view v-if="isShared" class="hint">点标签分配给同行人</view>
				</view>
				<view class="center progress-pct" :style="{ backgroundColor: theme.tint, color: theme.accent }">
					{{ progressPercent }}%
				</view>
			</view>

			<view class="pack-meter"><view :style="{ width: progressPercent + '%' }" /></view>
			<scroll-view scroll-x :show-scrollbar="false" class="filter-rail">
				<view class="row filter-row">
					<button
						v-for="f in filters"
						:key="f.id"
						hover-class="none"
						class="center filter-chip"
						:class="{ active: filter === f.id }"
						@click="filter = f.id"
					>
						{{ f.label }}
					</button>
				</view>
			</scroll-view>

			<view class="row add-row">
				<input
					v-model="draft"
					class="grow add-input"
					maxlength="32"
					confirm-type="done"
					placeholder="添加物品"
					@confirm="addItem"
				/>
				<button hover-class="none" class="center owner-pick" @click="cycleDraftOwner">
					{{ ownerLabel(draftOwner) }}
				</button>
				<button hover-class="none" aria-label="添加物品" class="center add-btn" :disabled="!draft.trim()" @click="addItem">
					<hako-icon name="add" :size="17" color="#ffffff" />
				</button>
			</view>

			<scroll-view scroll-y class="item-list">
				<view v-for="item in visibleItems" :key="item.id" class="between item-row" :class="{ checked: item.checked }">
					<button hover-class="none" class="row grow check-btn" @click="toggleItem(item.id)">
						<view class="center check-box" :class="{ on: item.checked }">
							<hako-icon v-if="item.checked" name="check" :size="13" color="#ffffff" />
						</view>
						<view class="grow item-copy">
							<view class="item-title">{{ item.title }}</view>
							<view class="item-group">{{ item.group }}</view>
						</view>
					</button>
					<button hover-class="none" class="center owner-tag" :class="item.owner" @click="cycleOwner(item.id)">
						{{ ownerLabel(item.owner) }}
					</button>
					<button hover-class="none" class="center del-btn" aria-label="删除物品" @click="removeItem(item.id)">
						<hako-icon name="x" :size="14" color="#a1a1aa" />
					</button>
				</view>
				<view v-if="!visibleItems.length" class="center empty-tip hint">
					{{ filter === 'todo' ? '所有行前物品都已准备妥当' : '当前筛选下没有物品' }}
				</view>
			</scroll-view>

			<view class="between footer-bar">
				<text class="hint">{{ cloudSynced && isShared ? '已同步到双人行程' : '可自己添加物品' }}</text>
				<button hover-class="none" class="accent small reset-btn" @click="resetDefault">恢复推荐清单</button>
			</view>
		</view>
	</hako-sheet>
</template>

<script setup lang="ts">
	import { computed, ref, type PropType } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { defaultPackingList, type PackingItem, type PackingOwner } from './trip-local'
	import { toast } from './actions'

	const props = defineProps({
		items: { type: Array as PropType<PackingItem[]>, required: true },
		partnerLabel: { type: String, default: 'TA' },
		isShared: Boolean,
		syncing: Boolean,
		cloudSynced: Boolean
	})
	const emit = defineEmits<{ close: []; update: [items: PackingItem[]] }>()
	const { theme } = useTheme()

	const draft = ref('')
	const draftOwner = ref<PackingOwner>('both')
	const filter = ref<'all' | 'todo' | PackingOwner>('all')

	const filters = computed(() => [
		{ id: 'all' as const, label: '全部' },
		{ id: 'todo' as const, label: '待准备' },
		{ id: 'me' as const, label: '我带' },
		...(props.isShared ? [{ id: 'partner' as const, label: 'TA 带' }] : []),
		{ id: 'both' as const, label: '共享' }
	])

	const doneCount = computed(() => props.items.filter(i => i.checked).length)
	const progressPercent = computed(() => props.items.length ? Math.round((doneCount.value / props.items.length) * 100) : 0)

	const visibleItems = computed(() => {
		const list = props.items.filter(item => {
			if (filter.value === 'all') return true
			if (filter.value === 'todo') return !item.checked
			return item.owner === filter.value
		})
		return [...list].sort((a, b) => Number(a.checked) - Number(b.checked))
	})

	function ownerLabel(owner: PackingOwner) {
		if (owner === 'me') return '我带'
		if (owner === 'partner') return (props.partnerLabel || 'TA') + '带'
		return '共享'
	}

	function nextOwner(current: PackingOwner): PackingOwner {
		if (!props.isShared) return current === 'me' ? 'both' : 'me'
		if (current === 'both') return 'me'
		if (current === 'me') return 'partner'
		return 'both'
	}

	function cycleDraftOwner() {
		draftOwner.value = nextOwner(draftOwner.value)
	}

	function addItem() {
		const title = draft.value.trim()
		if (!title) return
		if (props.items.length >= 80) return toast('清单最多支持 80 项物品')
		emit('update', [
			{ id: 'custom-' + Date.now(), title, group: '其他', owner: draftOwner.value, checked: false },
			...props.items
		])
		draft.value = ''
	}

	function toggleItem(id: string) {
		emit('update', props.items.map(item => (item.id === id ? { ...item, checked: !item.checked } : item)))
	}

	function cycleOwner(id: string) {
		emit('update', props.items.map(item => (item.id === id ? { ...item, owner: nextOwner(item.owner) } : item)))
	}

	function removeItem(id: string) {
		emit('update', props.items.filter(item => item.id !== id))
	}

	function resetDefault() {
		emit('update', defaultPackingList())
		toast('已恢复推荐行前清单')
	}
</script>

<style scoped>
	@import './travel.css';
	.packing { display: flex; flex-direction: column; gap: 12px; }
	.progress-card {
		padding: 14px; border-radius: 18px; background: #f4f4f5; gap: 12px;
	}
	.progress-head { gap: 6px; flex-wrap: wrap; }
	.sync-pill {
		font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px;
		background: #e4e4e7; color: #52525b;
	}
	.sync-pill.cloud { background: #dcfce7; color: #15803d; }
	.progress-card .hint { font-size: 12px; margin-top: 3px; }
	.progress-pct {
		flex: none; min-width: 48px; height: 32px; padding: 0 10px; border-radius: 999px;
		font-size: 13.5px; font-weight: 700; font-variant-numeric: tabular-nums;
	}
	.filter-rail { white-space: nowrap; }
	.filter-row { gap: 5px; padding: 2px 0; }
	.filter-chip {
		flex: 1 0 auto; height: 44px; padding: 0 5px; border-radius: 999px;
		background: #f4f4f5; border: 1px solid transparent; font-size: 12.5px; font-weight: 550; color: #52525b;
	}
	.filter-chip.active { background: var(--accent); color: #ffffff; font-weight: 600; }
	.add-row {
		gap: 6px; padding: 4px 4px 4px 14px; border-radius: 999px;
		background: #f4f4f5;
	}
	.add-input { height: 36px; font-size: 14px; color: #18181b; }
	.owner-pick {
		flex: none; height: 44px; padding: 0 10px; border-radius: 999px;
		background: #ffffff; color: #52525b; font-size: 12px; font-weight: 600;
		box-shadow: 0 1px 4px rgba(24, 24, 27, 0.06);
	}
	.add-btn { width: 44px; height: 44px; border-radius: 50%; background: var(--accent); flex: none; }
	.item-list { max-height: 40vh; }
	.item-row { padding: 6px 2px; border-bottom: 1px solid #f4f4f5; gap: 8px; }
	.item-row.checked .item-title { text-decoration: line-through; color: #a1a1aa; }
	.check-btn { text-align: left; gap: 10px; min-height: 44px; }
	.check-box {
		width: 22px; height: 22px; border-radius: 50%; flex: none;
		border: 1.5px solid #d4d4d8; background: #ffffff; box-sizing: border-box;
	}
	.check-box.on { background: var(--accent); border-color: var(--accent); }
	.item-copy { min-width: 0; }
	.item-title { font-size: 14.5px; font-weight: 550; color: #18181b; line-height: 1.35; }
	.item-group { font-size: 11.5px; color: #a1a1aa; margin-top: 2px; }
	.owner-tag {
		max-width: 30%; overflow: hidden;
		flex: none; height: 44px; padding: 0 9px; border-radius: 999px; font-size: 11.5px; font-weight: 600;
	}
	.owner-tag.me { background: var(--tint); color: var(--accent); }
	.owner-tag.partner { background: #fce7f3; color: #be185d; }
	.owner-tag.both { background: #f4f4f5; color: #52525b; }
	.del-btn { width: 44px; height: 44px; flex: none; }
	.empty-tip { min-height: 84px; }
	.footer-bar { padding-top: 4px; }
	.reset-btn { font-weight: 600; }
	.pack-meter { height: 6px; border-radius: 8px; background: #f4f4f5; overflow: hidden; }
	.pack-meter view { height: 100%; background: var(--accent); transition: width .2s; }
	.packing .progress-card { background: white; padding: 4px 0; }
	.packing .check-box { border-radius: 7px; }
	.reset-btn { min-height: 44px; }
</style>
