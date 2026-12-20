<template>
	<view>
		<view v-for="dish in dishes" :key="dish.id" class="row dish" :class="{ compact }">
			<button class="row fill" hover-class="pressed" @click="kitchen('dish', 'id=' + dish.id)">
				<view class="media"><dish-cover :photo="dish.photo" :category="dish.category" /></view>
				<view class="fill">
					<view class="name">{{ dish.name }}</view>
					<view class="row tags">
						<text v-if="dish.flavor" class="flavor">{{ dish.flavor }}</text>
						<text>{{ dish.difficulty }}</text>
					</view>
					<view v-if="!compact && dish.minutes" class="row duration"><hako-icon name="time" color="#71717a" :size="15" />{{ dish.minutes }} 分钟</view>
				</view>
			</button>
			<button class="center touch select" :class="{ active: selected[dish.id] }"
				:aria-label="dish.name + '，' + (selected[dish.id] === 'partner' ? store.partner + '想吃，点此加入' : labels[dish.id] ? labels[dish.id] + '，调整份量和口味' : '加入菜单')"
				hover-class="pressed" :disabled="store.editingMenu || store.joining.includes(dish.id)" @click="toggle(dish)">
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

	defineProps<{ dishes: Dish[]; compact?: boolean }>()
	const store = useDinner()
	const space = useSpace()
	const { theme } = useTheme()
	const adjusting = ref<Dish>()
	const selected = computed(() => Object.fromEntries(store.choices.map(c => [c.id, c.person])))
	const labels = computed(() => Object.fromEntries(store.choices.map(c => [c.id,
		c.person === 'both' ? '都想吃' : c.person === 'partner' ? '我也想吃' : '我想吃'])))

	function toggle(dish: Dish) {
		const person = selected.value[dish.id]
		if (person && person !== 'partner') adjusting.value = dish
		else void store.join(dish)
	}
</script>

<style scoped>
	.dish { min-height: 104px; padding: 0 8px 0 12px; background: white; color: #18181b; gap: 4px; }
	.dish + .dish { border-top: 1px solid #f3f3f5; }
	.dish .row.fill { gap: 10px; min-height: 96px; padding: 8px 0; }
	.dish .media { width: 68px; height: 72px; border-radius: 16px; }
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
	.compact { min-height: 94px; }
	.compact .media { width: 70px; height: 70px; }
	@media (max-width: 395px) {
		.dish .media { width: 60px; height: 66px; }
		.tags { gap: 4px; }
		.tags text { padding: 0 5px; }
	}
	@media (max-width: 355px) {
		.dish { padding: 0 6px; }
		.dish .media { width: 48px; height: 56px; }
		.dish .row.fill { gap: 7px; }
	}
</style>
