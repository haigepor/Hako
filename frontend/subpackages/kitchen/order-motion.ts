import { ref } from 'vue'

type Touch = { touches: ArrayLike<{ clientY: number }> }

// 点击调整和手柄拖动都按原行高计算位移，不改变列表高度。
export function useOrderMotion<T>(rows: () => T[], height: number) {
	const shifts = ref<number[]>([])
	const alternate = ref(false)
	const moving = ref(-1)
	const sorting = ref(false)
	let original: T[] = []
	let startY = 0
	let dragged = false

	function animate(before: T[]) {
		shifts.value = rows().map((row, i) => (before.indexOf(row) - i) * height)
		alternate.value = !alternate.value
	}
	function rowClass(i: number) {
		if (!shifts.value[i]) return ''
		return alternate.value ? 'reorder-a' : 'reorder-b'
	}
	function move(i: number, target: number) {
		const list = rows()
		if (i === target || list.length < 2) return
		const before = list.slice()
		if (!sorting.value) original = before
		sorting.value = true
		list.splice(target, 0, ...list.splice(i,1))
		animate(before)
	}
	function sort() {
		if (!sorting.value) return move(1,0)
		const list = rows()
		const before = list.slice()
		list.splice(0,list.length,...original)
		animate(before)
		sorting.value = false
	}
	function resetOrder() {
		sorting.value = false
		shifts.value = []
		original = []
	}
	function start(i: number, e: Touch) {
		moving.value = i
		startY = e.touches[0].clientY
		dragged = false
	}
	function drag(e: Touch) {
		const i = moving.value
		if (i < 0) return
		const distance = e.touches[0].clientY - startY
		const target = Math.min(rows().length - 1, Math.max(0,i + Math.round(distance / height)))
		if (target === i) return
		dragged = true
		move(i,target)
		startY += (target - i) * height
		moving.value = target
	}
	function stop() { moving.value = -1 }
	function moveUp(i: number) {
		if (!dragged) move(i,i ? i - 1 : 1)
		dragged = false
	}
	return { shifts, rowClass, moving, sorting, sort, resetOrder, start, drag, stop, moveUp }
}
