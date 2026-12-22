<template>
	<view>
		<view v-for="dish in dishes" :key="dish.id" class="row dish" :class="{ compact, catalog: !compact }">
			<button class="row fill" hover-class="none" @click="kitchen('dish', 'id=' + dish.id)">
				<view class="media"><dish-cover :photo="dish.photo" :category="dish.category" :source="dish.sourceRecipeId" /></view>
				<view class="fill">
					<view class="name">{{ dish.name }}</view>
					<view class="row tags">
						<text v-if="dish.flavor" class="flavor" :class="{ light: /清淡|清爽|蒜香/.test(dish.flavor) }">{{ dish.flavor }}</text>
						<text>{{ dish.difficulty }}</text>
					</view>
					<view v-if="!compact && dish.minutes" class="row duration"><hako-icon name="time" color="#71717a" :size="15" />{{ dish.minutes }} 分钟</view>
				</view>
			</button>
			<button class="center touch select" :class="{ active: selected[dish.id] }"
				:aria-label="dish.name + '，' + (selected[dish.id] === 'partner' ? store.partner + '想吃，点此加入' : labels[dish.id] ? labels[dish.id] + '，调整份量和口味' : '加入菜单')"
				hover-class="none" :disabled="store.editingMenu || store.joining.includes(dish.id)" @click="toggle(dish)">
				<text v-if="store.joining.includes(dish.id)" class="muted">加入中</text>
				<view v-else-if="!selected[dish.id]" class="center plus"><hako-icon name="add" color="#fff" :size="19" /></view>
				<template v-else>
					<view class="row diners">
						<image v-if="selected[dish.id] !== 'partner'" class="avatar" :src="store.avatar" mode="aspectFill" />
						<image v-if="selected[dish.id] !== 'me'" class="avatar" :src="space.partnerAvatar" mode="aspectFill" />
						<view class="center badge">
							<hako-icon :name="selected[dish.id] === 'partner' ? 'add' : 'check'" :size="11" color="#fff" />
						</view>
					</view>
					<text>{{ labels[dish.id] }}</text>
				</template>
			</button>
		</view>
		<choice-sheet v-if="adjusting" :dish="adjusting" @close="adjusting = undefined" />
	</view>
</template>

<script setup lang="ts">
	import DishCover from './dish-cover.vue'
	import { computed, ref } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import { useDinner, type Dish } from '@/stores/dinner'
	import { useSpace } from '@/stores/space'
	import { kitchen } from '@/utils/navigation'
	import ChoiceSheet from './choice-sheet.vue'

	const props = defineProps<{ dishes: Dish[]; compact?: boolean }>()
	const emit = defineEmits<{ adjust: [dish: Dish] }>()
	const store = useDinner()
	const space = useSpace()
	const { theme } = useTheme()
	const adjusting = ref<Dish>()
	const selected = computed(() => Object.fromEntries(store.choices.map(c => [c.id, c.person])))
	const labels = computed(() => Object.fromEntries(store.choices.map(c => [c.id,
		c.person === 'both' ? '都想吃' : c.person === 'partner' ? '我也想吃' : '我想吃'])))

	function toggle(dish: Dish) {
		const person = selected.value[dish.id]
		if (!person || person === 'partner') void store.join(dish)
		else if (props.compact) adjusting.value = dish
		else emit('adjust', dish)
	}
</script>

<style scoped>
	.dish { background: white; color: #18181b; gap: 4px; }
	.compact + .compact { border-top: 1px solid #f3f3f5; }
	.dish .row.fill { gap: 10px; min-height: 96px; padding: 8px 0; }
	.name { display: -webkit-box; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; font-weight: 600; font-size: 16px; line-height: 23px; }
	.tags { gap: 7px; margin-top: 4px; }
	.tags text { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; text-align: center; background: #f5f6fa; color: var(--quiet); border-radius: 12px; font-size: 12px; padding: 0 7px; max-width: 62px; line-height: 23px; }
	.tags .flavor { color: #944410; background: #fff1e0; }
	.duration { margin-top: 6px; gap: 5px; font-size: 13px; color: var(--quiet); }
	.dish .select { flex: none; width: 60px; }
	.dish .select.active { flex-direction: column; gap: 4px; min-height: 66px; font-size: 12px; font-weight: 500; color: var(--accent); }
	.diners { position: relative; }
	.diners .avatar { height: 32px; width: 32px; background: var(--tint); box-shadow: 0 1px 4px #18181b14; }
	.diners .avatar + .avatar { margin-left: -11px; }
	.diners .badge { position: absolute; bottom: -1px; right: -2px; width: 15px; height: 15px; border-radius: 50%; background: var(--accent); border: 1.5px solid white; }
	.plus { width: 34px; height: 34px; border-radius: 50%; background: var(--accent); }
	.compact { min-height: 94px; padding: 0 8px 0 12px; }
	.compact .media { width: 70px; height: 70px; border-radius: 16px; }
	@media (max-width: 395px) {
		.compact .media { width: 60px; height: 66px; }
		.compact .tags { gap: 4px; }
		.compact .tags text { padding: 0 5px; }
	}
	@media (max-width: 355px) {
		.compact { padding: 0 6px; }
		.compact .media { width: 48px; height: 56px; }
		.compact .row.fill { gap: 7px; }
	}
	.catalog.dish {
		position: relative; padding: 0 10px 0 12px;
		--image-size: clamp(68px,20.5vw,88px);
	}
	.catalog + .catalog::before { content: ''; position: absolute; top: 0; left: 12px; right: 12px; height: 1px; background: #f0f1f4; }
	.catalog .row.fill { gap: 12px; box-sizing: border-box; }
	.catalog .row.fill:active { opacity: .72; }
	.catalog .media { width: var(--image-size); height: var(--image-size); border-radius: 15px; }
	.catalog .name { line-height: 21px; }
	.catalog .tags { gap: 5px; margin-top: 5px; }
	.catalog .tags text { padding: 0 6px; line-height: 20px; border-radius: 7px; background: #f4f4f6; color: #62646b; }
	.catalog .tags .flavor { color: #ad490c; background: #fff0e4; }
	.catalog .tags .light { color: #237342; background: #e5f7eb; }
	.catalog .duration { margin-top: 6px; line-height: 17px; color: #727783; }
	.catalog .select { min-width: 48px; width: 48px; min-height: 52px; transition: transform 140ms var(--out); }
	.catalog .select.active { width: 58px; font-weight: 600; }
	.catalog .select:active { transform: scale(.9); }
	.catalog .plus { width: 31px; height: 31px; }
	.catalog .diners .avatar { width: 34px; height: 34px; }
	@media (max-width: 369px) {
		.catalog.dish { padding: 0 5px 0 9px; --image-size: 19vw; }
		.catalog .row.fill { gap: 8px; }
		.catalog .name { font-size: 15px; line-height: 20px; }
		.catalog .tags text { padding: 0 4px; }
		.catalog .select.active { width: 52px; }
		.catalog .diners .avatar { width: 30px; height: 30px; }
	}
</style>
