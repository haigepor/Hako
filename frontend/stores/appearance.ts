import { defineStore } from 'pinia'
import { readTheme, saveTheme } from '@/utils/preferences'
import type { ThemeId } from '@/styles/themes'

export const useAppearanceStore = defineStore('appearance', {
	state: () => ({ themeId: readTheme() }),
	actions: {
		select(id: ThemeId) {
			saveTheme(id)
			this.themeId = id
		}
	}
})
