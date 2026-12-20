import { z } from 'zod'
import { BusinessError } from '../../errors.ts'

export const cents = z.number().int().min(0).max(999999999)
export const label = (limit: number) => z.string().trim().max(limit).regex(/^[^\x00]*$/)
export const month = z.string().regex(/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/)
// Local wall time in the ledger's common zone; never reinterpret via the host timezone.
export const minute = z.string().regex(/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/)
	.refine(value => month.safeParse(value.slice(0,7)).success && z.iso.date().safeParse(value.slice(0,10)).success)
export const now = () => new Date(Date.now() + 28800000).toISOString().slice(0,16)
export const category = z.strictObject({ name: label(6).min(1), icon: label(8).min(1), quick: z.boolean() })
export const item = z.strictObject({ name: label(60).min(1), category: label(6).min(1), amountCents: cents })
export const refund = z.strictObject({ amountCents: cents.positive(), spentAt: minute, note: label(100) })
export type Item = z.infer<typeof item>
export type Category = z.infer<typeof category>
export type Refund = z.infer<typeof refund> & { id: string; authorId: string }
export const initialCategories: Category[] = [
	['餐饮','🍲'],['买菜','🥬'],['饮品','☕'],['交通','🚕'],['购物','🛍️'],
	['娱乐','🎟️'],['居家','🏠'],['礼物','🎁'],['约会','💐'],['旅行','🚄'],
	['水电','💡'],['医疗','💊'],['宠物','🐱'],['学习','📘'],['其他','📦']
].map(([name,icon], index) => ({ name,icon,quick: index < 5 }))

export function total(items: { amountCents: number }[]) {
	return items.reduce((sum, item) => sum + item.amountCents, 0)
}

export function net(bill: { amountCents: number; refunds: Refund[] }) {
	const amount = bill.amountCents - total(bill.refunds)
	if (amount < 0) throw new BusinessError(409, 'refund_exceeds_amount')
	return amount
}

// Allocate the order-level discount and refunds by cumulative weight, rounding only at row boundaries.
export function shares(bill: { amountCents: number; category: string; refunds: Refund[]; items: Item[] }) {
	const amount = net(bill)
	const gross = total(bill.items)
	if (!gross) return [{ category: bill.category, amountCents: amount }]
	let weight = 0
	let used = 0
	return bill.items.map(row => {
		weight += row.amountCents
		const end = Math.round(weight / gross * amount)
		const amountCents = end - used
		used = end
		return { category: row.category, amountCents }
	})
}

const receipt = z.object({
	merchant: label(80),
	spentAt: minute.nullable(),
	paidCents: cents.positive().nullable(),
	grossCents: cents.nullable(),
	discountCents: cents,
	candidates: z.array(cents.positive()).max(8),
	category: label(6),
	certain: z.boolean(),
	items: z.array(item.extend({ category: label(40) })).max(100)
})

// Only suggest a category for an unambiguous product name. Never override a custom category.
const productHints: [RegExp,string][] = [
	[/^(?:美式咖啡|拿铁(?:咖啡)?|咖啡|奶茶|可乐|矿泉水|气泡水|橙汁)$/, '饮品'],
	[/^(?:西红柿|番茄|黄瓜|土豆|青菜|白菜|鲜鸡蛋|鸡蛋|猪肉|牛肉|鸡翅|五花肉|大米)$/, '买菜'],
	[/^(?:洗衣液|洗洁精|抽纸|卷纸|垃圾袋|保鲜膜)$/, '居家'],
	[/^(?:猫粮|狗粮|猫砂|猫罐头|犬粮)$/, '宠物']
]

// Stored in ledger_bills.reason so a retry keeps the original review requirement.
// The display candidates alone also include the pre-discount total, which is not an ambiguity.
export const reviewReasons = {
	ambiguous: '有多个可能的实付金额',
	category: '请核对商品分类',
	amountChanged: '两次识别的实付金额不同',
	itemsChanged: '两次识别的商品明细不同'
}

export function reconcile(raw: unknown, categories: Category[]) {
	const result = receipt.safeParse(raw)
	if (!result.success) return null
	const r = result.data
	const known = (name: string) => categories.some(c => c.name === name)
	const sum = total(r.items)
	// Payment-success screenshots often state only the paid amount, with no line items or subtotal.
	const gross = r.grossCents ?? (r.items.length ? sum : r.paidCents)
	const balanced = Boolean(r.paidCents && gross && gross - r.discountCents === r.paidCents &&
		(!r.items.length || sum === gross))
	const candidates = [...new Set([r.paidCents,r.grossCents,...r.candidates].filter((n): n is number => !!n))]
	let checkCategory = !known(r.category)
	const items = r.items.map(line => {
		const name = line.name.normalize('NFKC').replace(/\s+/g,'').replace(/\d+(?:\.\d+)?(?:ml|kg|g|l|克|千克|毫升|升|斤|个|包|瓶)$/i,'')
		const hint = productHints.find(([pattern]) => pattern.test(name))?.[1]
		const valid = known(line.category)
		if (!valid || (hint && known(hint) && hint !== line.category && initialCategories.some(c => c.name === line.category))) {
			checkCategory = true
			return { ...line, category: hint && known(hint) ? hint : '其他' }
		}
		return line
	})
	const ambiguous = new Set([r.paidCents,...r.candidates].filter(Boolean)).size > 1
	const reliable = r.certain && !!r.spentAt && r.spentAt <= now() && !!r.merchant && balanced && !checkCategory && !ambiguous
	return {
		merchant: r.merchant, spentAt: r.spentAt ?? now(), amountCents: r.paidCents ?? 0,
		category: known(r.category) ? r.category : '其他', candidates, reliable, items,
		reason: reliable ? '' : ambiguous ? reviewReasons.ambiguous : checkCategory ? reviewReasons.category :
			!r.paidCents ? '未看清实付金额' : !balanced ? '明细与实付待核对' : '请确认金额、分类和时间'
	}
}

export function fromOcr(text: string) {
	const amounts = new Set<number>()
	const paid = new Set<number>()
	const pattern = /(实际支付|实付(?:金额)?|实收(?:金额)?|支付金额|应付(?:金额)?|合计|总计|^\s*¥)\s*:?\s*¥?\s*((?:\d{1,3}(?:,\d{3}){1,2}|\d{1,7})(?:\.\d{1,2})?)(?![\d.]|,\d)/gm
	for (const [,label,value] of text.normalize('NFKC').matchAll(pattern)) {
		const amount = Math.round(Number(value.replaceAll(',','')) * 100)
		if (!amount || amount > 999999999) continue
		amounts.add(amount)
		if (/^(?:实|支付金额)/.test(label)) paid.add(amount)
	}
	const candidates = (amounts.size > 8 ? [...new Set([...paid,...amounts])] : [...amounts]).slice(0,8)
	if (!candidates.length) return null
	return {
		merchant: '', spentAt: now(), amountCents: paid.size === 1 ? [...paid][0] : 0, category: '其他', candidates, reliable: false,
		items: [], reason: paid.size > 1 ? reviewReasons.ambiguous : '文字识别结果，请核对金额、分类和时间'
	}
}
