import { computed } from 'vue'
import { useAppearanceStore } from '@/stores/appearance'
import { themes } from '@/styles/themes'

export function useTheme() {
	const appearance = useAppearanceStore()
	const themeId = computed(() => appearance.themeId)
	const theme = computed(() => themes[appearance.themeId])
	const themeStyle = computed(() => ({ '--accent': theme.value.accent, '--tint': theme.value.tint }))
	return { themeId, theme, themeStyle }
}
