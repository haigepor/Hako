import type { Bill, Fields } from '@/api/ledger'

export const now = () => new Date(Date.now() + 28800000).toISOString().slice(0,16)
export const money = (cents: number) => '¥' + (cents / 100).toFixed(2).replace(/\B(?=(\d{3})+\.)/g,',')
export const when = (spentAt: string) => Number(spentAt.slice(5,7)) + '月' + Number(spentAt.slice(8,10)) + '日 ' + spentAt.slice(11)
export const net = (bill: Bill) => bill.amountCents - bill.refunds.reduce((sum,r) => sum + r.amountCents,0)
export const title = (b: Bill) => b.note || b.merchant || b.items[0]?.name || b.category
export const image = (id: string) => '/api/images/' + id + '/content/main'
export function fields(b: Bill): Fields {
	const { amountCents, spentAt, category, note, merchant, payerId, items, imageIds } = b
	return { amountCents, spentAt, category, note, merchant, payerId, items: items.map(i => ({ ...i })), imageIds: imageIds.slice() }
}
export function confirm(title: string, content: string, confirmText: string) {
	return new Promise<boolean>(resolve => uni.showModal({
		title, content, confirmText, success: result => resolve(result.confirm), fail: () => resolve(false)
	}))
}

export function keypad(value: string,key: string) {
	if (key === '⌫') return value.slice(0,-1)
	const next = (value + key).replace(/^0(?=\d)/,'').replace(/^\./,'0.')
	return /^\d{1,7}(\.\d{0,2})?$/.test(next) ? next : value
}
