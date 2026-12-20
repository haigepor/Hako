<template>
	<hako-sheet :title="adding ? '新增分类' : manage ? '快捷分类' : '全部分类'" @close="emit('close')">
		<template v-if="adding">
			<view class="between heading">分类名称<text class="muted">{{ name.length }}/6</text></view>
			<input class="field" v-model="name" maxlength="6" placeholder="例如：烘焙" />
			<view class="heading">选择图标</view>
			<view class="tiles">
				<button hover-class="none" v-for="symbol in symbols" :key="symbol" class="symbol" :class="{ chosen: symbol === icon }" @click="icon = symbol">{{ symbol }}</button>
			</view>
			<view class="between">添加到常用<switch :color="theme.accent" :disabled="quick.length >= 5" :checked="pin" @change="pin = !pin" /></view>
			<view v-if="quick.length >= 5" class="notice">常用分类已满，可在管理中移出一个。</view>
			<view class="actions"><button hover-class="none" class="pill soft" @click="adding = false">返回</button><button hover-class="none" class="pill" :disabled="!name.trim() || busy" @click="save">保存分类</button></view>
		</template>
		<template v-else>
			<view class="between">
				<text v-if="manage" class="muted">长按右侧拖动排序 · {{ quick.length }}/5</text>
				<view v-else class="row fill search">
					<hako-icon name="search" :size="18" color="#64748b" />
					<input v-model="query" class="fill" placeholder="搜索分类" />
					<button hover-class="none" v-if="query" class="touch center" aria-label="清空分类搜索" @click="query = ''"><hako-icon name="x" :size="16" color="#64748b" /></button>
				</view>
				<button hover-class="none" class="link" @click="manage = !manage">{{ manage ? '返回' : '管理' }}</button>
			</view>
			<template v-if="manage">
				<view class="heading">常用分类</view>
				<view v-if="!quick.length" class="empty-quick muted">从下方添加常用分类，记账时就能直接选。</view>
				<view v-for="(c,i) in quick" :key="c.name" class="row order" :class="{ chosen: drag === i }">
					<button hover-class="none" class="touch center" @click="c.quick = false"><hako-icon name="minus" color="#ed4051" /></button>
					<text class="symbol">{{ c.icon }}</text><text class="fill">{{ c.name }}</text>
					<view class="center touch" @touchstart="begin(i,$event)" @touchmove.stop.prevent="move" @touchend="drag = -1" @touchcancel="drag = -1"><hako-icon name="bars" color="#8a94a4" /></view>
				</view>
				<view class="heading">可添加</view>
				<button hover-class="none" v-for="c in others" :key="c.name" class="row order" :disabled="quick.length >= 5" @click="c.quick = true">
					<text class="symbol">{{ c.icon }}</text><text class="fill">{{ c.name }}</text><hako-icon name="add" :color="quick.length >= 5 ? '#aaa' : theme.accent" />
				</button>
			</template>
			<template v-else>
				<hako-empty v-if="!groups.length" compact :art="artwork + 'ledger/book.png'"
					title="没有匹配的分类" hint="换个关键词，或新增分类。" />
				<view v-for="group in groups" :key="group.title">
					<view class="heading">{{ group.title }}</view>
					<view class="tiles">
						<button hover-class="none" v-for="c in group.options" :key="c.name" :class="{ chosen: selected === c.name }" @click="emit('choose',c.name)">
							<view class="symbol">{{ c.icon }}</view><view>{{ c.name }}</view>
							<view v-if="selected === c.name" class="tick"><hako-icon name="checkCircle" :size="16" :color="theme.accent" /></view>
						</button>
					</view>
				</view>
			</template>
			<button hover-class="none" class="pill" :disabled="busy" @click="manage ? save() : adding = true">{{ manage ? '保存排序' : '＋ 新增分类' }}</button>
		</template>
	</hako-sheet>
</template>
<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { ref,computed } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { ledger,ledgerError,type Month } from './api'

	import type { PropType } from 'vue'
	const props = defineProps({
		space: { type: String,required: true },
		book: { type: Object as PropType<Month>,required: true },
		selected: { type: String,required: true }
	})
	const emit = defineEmits<{ close: []; choose: [name: string]; updated: [] }>()
	const { theme } = useTheme()
	const all = ref(props.book.categories.map(c => ({ ...c })))
	const quick = computed(() => all.value.filter(c => c.quick))
	const others = computed(() => all.value.filter(c => !c.quick))
	const query = ref('')
	const manage = ref(false)
	const groups = computed(() => [
		{ title: '常用',options: quick.value.filter(c => c.name.includes(query.value)) },
		{ title: '更多分类',options: others.value.filter(c => c.name.includes(query.value)) }
	].filter(group => group.options.length))
	const symbols = ['🥐','🧁','🍩','🍰','🍪','🍜','🍣','🥛','🎂','🍔','💻','🏀','📱','🚗','🎧']
	const name = ref('')
	const icon = ref(symbols[0])
	const pin = ref(false)
	const adding = ref(false)
	const busy = ref(false)
	const drag = ref(-1)
	let start = 0
	function begin(i: number,e: { touches: ArrayLike<{ clientY: number }> }) {
		drag.value = i
		start = e.touches[0].clientY - i * 50
	}
	function move(e: { touches: ArrayLike<{ clientY: number }> }) {
		const next = Math.max(0, Math.min(quick.value.length - 1,Math.round((e.touches[0].clientY - start)/50)))
		if (drag.value < 0 || drag.value === next) return
		const order = quick.value.slice()
		order.splice(next,0,...order.splice(drag.value,1))
		all.value = [...order,...others.value]
		drag.value = next
	}
	async function save() {
		if (busy.value) return
		const categories = [...quick.value,...others.value]
		if (adding.value) {
			if (categories.some(c => c.name === name.value.trim())) return uni.showToast({ title: '分类名称已存在',icon: 'none' })
			categories.push({ name: name.value.trim(),icon: icon.value,quick: pin.value })
		}
		busy.value = true
		try {
			await ledger(props.space).categories(categories,props.book.categoryVersion)
			emit('updated')
			if (adding.value) emit('choose',name.value.trim())
			else emit('close')
		} catch (e) { ledgerError(e) }
		finally { busy.value = false }
	}
</script>
<style scoped>
	.search { background: #f5f6fa; padding-left: 12px; border-radius: 14px; gap: 8px; }
	.search input { height: 44px; }
	.empty-quick { padding: 14px; background: #f5f8fc; border-radius: 14px; }
	.tiles { display: grid; grid-template-columns: repeat(5,1fr); gap: 8px 2px; margin: 8px 0 18px; }
	.tiles button { text-align: center; padding: 6px 2px; font-size: 14px; border-radius: 14px; min-width: 0; min-height: 48px; position: relative; overflow-wrap: anywhere; }
	.tick { position: absolute; top: 3px; right: 1px; }
	.order + .order { border-top: 1px solid var(--line); }
	.order.chosen { border-radius: 12px; }
	.tiles { align-items: start; }
	.symbol, .tiles .symbol { font-size: 29px; }
	.heading { margin: 14px 0 10px; }
	.order { height: 50px; gap: 10px; width: 100%; }
	.link { padding-left: 16px; }
	.pill { margin-top: 14px; }
</style>
