import { computed } from 'vue'
import { useAppearanceStore } from '@/stores/appearance'
import { themes } from '@/styles/themes'

export function useTheme() {
	const appearance = useAppearanceStore()
	const theme = computed(() => themes[appearance.themeId])
	return { theme }
}
