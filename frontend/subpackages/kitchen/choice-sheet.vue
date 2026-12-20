<template>
	<hako-sheet :title="dish.name" @close="emit('close')">
		<view class="row portion">
			<view class="fill">
				<view class="heading">份量</view>
				<view v-if="selected" class="muted ellipsis">{{ store.people[selected.person] }}</view>
			</view>
			<button hover-class="none" class="pill touch soft" aria-label="减少一份" :disabled="portions === 1" @click="portions--"><hako-icon name="minus" :color="theme.accent" /></button>
			<text class="count">{{ portions }}</text>
			<button hover-class="none" class="pill touch" aria-label="增加一份" :disabled="portions >= 99" @click="portions++"><hako-icon name="add" color="white" /></button>
		</view>
		<view v-if="otherTaste" class="partner muted">{{ store.partner }}：{{ otherTaste }}</view>
		<view class="heading">我的口味</view>
		<view class="chips flavors">
			<button hover-class="none" v-for="tag in flavors" :key="tag" class="chip" :class="{ chosen: tags.includes(tag) }" :aria-checked="tags.includes(tag)"
				@click="tags = toggleFlavor(tags, tag)">{{ tags.includes(tag) ? '✓ ' : '' }}{{ tag }}</button>
		</view>
		<input v-model="note" class="field" :maxlength="40" :cursor-spacing="72" placeholder="补充说明，如多留一点汤汁" />
		<view class="between remember">
			<text>记为我的下次口味</text>
			<switch :color="theme.accent" :checked="remember" @change="remember = !remember" />
		</view>
		<view v-if="changed" class="conflict">
			<view>这道菜有更新 · 现在是 {{ selected?.portions }} 份</view>
			<view>我的口味：{{ selected ? tasteText(selected) || '原味' : '' }}</view>
			<view class="actions">
				<button hover-class="none" class="pill soft" @click="reset">采用新版</button>
				<button hover-class="none" class="pill soft" @click="acceptChanges">保留调整</button>
			</view>
		</view>
		<view class="actions">
			<button hover-class="none" class="pill cancel" :disabled="store.writing || changed" @click="remove">取消想吃</button>
			<button class="pill" hover-class="none" :disabled="store.writing || changed" @click="save">保存调整</button>
		</view>
	</hako-sheet>
</template>

<script setup lang="ts">
	import { computed, ref, watch, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner, tasteText, toggleFlavor, type Dish } from '@/stores/dinner'

	const props = defineProps({ dish: { type: Object as PropType<Dish>, required: true } })
	const emit = defineEmits<{ close: [] }>()
	const { theme } = useTheme()
	const store = useDinner()
	const selected = computed(() => store.choices.find(c => c.id === props.dish.id))
	const otherTaste = computed(() => selected.value?.partnerTaste ? tasteText(selected.value.partnerTaste) : '')
	const portions = ref(1)
	const note = ref('')
	const tags = ref<string[]>([])
	const flavors = computed(() => [...new Set(['原味', '少糖', '不放葱', '多留汁', '少油', '微辣', ...(selected.value?.tags ?? []), ...tags.value])])
	const remember = ref(false)
	const originalPortions = ref(1)
	const originalTaste = ref('')
	const signature = computed(() => JSON.stringify([selected.value?.tags ?? [], selected.value?.note]))
	const changed = computed(() => signature.value !== originalTaste.value || selected.value?.portions !== originalPortions.value)
	function acceptChanges() {
		originalPortions.value = selected.value?.portions ?? 1
		originalTaste.value = signature.value
	}
	function reset() {
		const row = selected.value
		if (!row) return
		acceptChanges()
		remember.value = false
		portions.value = row.portions
		tags.value = [...(row.tags ?? [])]
		note.value = row.note
	}
	reset()
	watch(selected, row => {
		if (!row || row.person === 'partner') return emit('close')
		if (portions.value === originalPortions.value || portions.value === row.portions) {
			originalPortions.value = portions.value = row.portions
		}
		if (JSON.stringify([tags.value, note.value]) === originalTaste.value) {
			originalTaste.value = signature.value
			tags.value = [...(row.tags ?? [])]
			note.value = row.note
		}
	})
	watch(() => store.scope, () => emit('close'), { flush: 'sync' })

	async function save() {
		if (changed.value || !selected.value) return
		const next = { ...selected.value, portions: portions.value, tags: tags.value, note: note.value.trim() }
		if (await store.select(next, remember.value || undefined)) emit('close')
	}
	async function remove() {
		if (changed.value || !selected.value) return
		if (await store.remove(props.dish.id)) emit('close')
	}
</script>

<style scoped>
	.portion { gap: 12px; margin: 8px 0 20px; }
	.portion .muted { margin-top: 4px; }
	.portion .touch { height: 44px; }
	.count { min-width: 30px; text-align: center; font-size: 19px; font-weight: 600; }
	.partner { margin-bottom: 16px; overflow-wrap: anywhere; }
	.flavors { margin: 12px 0; }
	.flavors .chip { min-height: 44px; }
	.remember { margin-top: 8px; font-size: 15px; min-height: 44px; }
	.remember switch { transform: scale(.85); transform-origin: right; }
	.actions { margin-top: 16px; }
	.actions .cancel { flex: .75; background: #f5f5f5; color: #52525b; }
	.conflict { margin-top: 12px; padding: 12px; border-radius: 16px; background: var(--tint); font-size: 14px; line-height: 22px; overflow-wrap: anywhere; }
</style>
