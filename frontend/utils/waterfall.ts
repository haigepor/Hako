// 与菜谱列表使用同一组取景比例。按内容顺序补短列，追加下一页不改变已有卡片的位置。
const frames = [116, 85, 120, 96, 89, 112]

export function waterfall<T extends { title: string }>(
	items: readonly T[],
	coverRatio?: (item: T) => number | undefined,
	extraHeight?: (item: T) => number
) {
	const columns: Array<Array<T & { frame: number }>> = [[], []]
	const heights = [0, 0]
	items.forEach((item, index) => {
		const side = heights[0] <= heights[1] ? 0 : 1
		const ratio = coverRatio?.(item)
		const frame = ratio === undefined ? frames[index % frames.length] : Math.min(150, Math.max(58, ratio * 100))
		columns[side].push({ ...item, frame })
		heights[side] += frame + (item.title.length > 10 ? 54 : 41) + (extraHeight?.(item) ?? 0)
	})
	return columns
}
