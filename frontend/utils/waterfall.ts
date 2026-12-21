// 按内容顺序补短列，追加下一页不改变已有卡片的位置。
export function createColumns<T>() {
	const columns: T[][] = [[], []]
	const heights = [0, 0]
	const shorter = () => heights[0] <= heights[1] ? 0 : 1
	function push(item: T, height: number) {
		const side = shorter()
		columns[side].push(item)
		heights[side] += height
		return side
	}
	return { columns, shorter, push }
}

// 与菜谱列表使用同一组取景比例。
const frames = [116, 85, 120, 96, 89, 112]

export function createWaterfall<T extends { title: string }>(
	coverRatio?: (item: T) => number | undefined,
	extraHeight?: (item: T) => number
) {
	const flow = createColumns<T & { frame: number }>()
	function push(item: T) {
		const index = flow.columns[0].length + flow.columns[1].length
		const ratio = coverRatio?.(item)
		const frame = ratio === undefined ? frames[index % frames.length] : Math.min(150, Math.max(58, ratio * 100))
		return flow.push({ ...item, frame }, frame + (item.title.length > 10 ? 54 : 41) + (extraHeight?.(item) ?? 0))
	}
	return { ...flow, push }
}

export function waterfall<T extends { title: string }>(
	items: readonly T[],
	coverRatio?: (item: T) => number | undefined,
	extraHeight?: (item: T) => number
) {
	const flow = createWaterfall(coverRatio, extraHeight)
	items.forEach(flow.push)
	return flow.columns
}
