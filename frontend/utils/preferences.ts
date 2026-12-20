import { themes, type ThemeId } from '@/styles/themes'

const themeKey = 'hako:theme'

export function readTheme(): ThemeId {
	const saved: unknown = uni.getStorageSync(themeKey)
	return (Object.keys(themes) as ThemeId[]).find(id => id === saved) ?? 'lake'
}

export function saveTheme(id: ThemeId) {
	uni.setStorageSync(themeKey, id)
}
