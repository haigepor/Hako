export const themes = {
	lake: { name: '晴空蓝', sky: '#d6e7ff', sun: '#fffbea', ridge: '#83b3fa', accent: '#006fee', tint: '#e7f1ff' },
	peach: { name: '蜜桃粉', sky: '#ffe3eb', sun: '#fff8ef', ridge: '#ffacc0', accent: '#f06482', tint: '#fef1f4' },
	mint: { name: '薄荷绿', sky: '#d7f5ed', sun: '#ffffed', ridge: '#82dfc7', accent: '#1a9e80', tint: '#eaf6f3' },
	pine: { name: '松林', sky: '#cee7df', sun: '#fff5ce', ridge: '#81b6a2', accent: '#206351', tint: '#ebf1ef' },
	dusk: { name: '暮橙', sky: '#ffdfc3', sun: '#fff5bc', ridge: '#ea9974', accent: '#a04330', tint: '#f6eeec' },
} as const

export type ThemeId = keyof typeof themes
