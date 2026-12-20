import { ApiError, request } from './request'
import { bool, invalid, list, message, num, object, str } from './validation'

function amount(v: unknown) {
	const n = num(v)
	return Number.isSafeInteger(n) && n >= 0 ? n : invalid()
}
function category(v: unknown) {
	const c = object(v)
	return { name: str(c.name),icon: str(c.icon),quick: bool(c.quick) }
}
function share(v: unknown) {
	const s = object(v)
	return { category: str(s.category),amountCents: amount(s.amountCents) }
}
function bill(v: unknown) {
	const b = object(v)
	return {
		id: str(b.id), version: amount(b.version), status: str(b.status), authorId: str(b.authorId), payerId: str(b.payerId),
		clientId: str(b.clientId), batchId: b.batchId === null ? '' : str(b.batchId), keepPhoto: bool(b.keepPhoto),
		scanStopped: b.scanStopped === undefined ? false : bool(b.scanStopped),
		note: str(b.note),merchant: str(b.merchant),spentAt: str(b.spentAt),...share(b),
		reason: str(b.reason),duplicateId: b.duplicateId === null ? '' : str(b.duplicateId),
		candidates: list(b.candidates,amount),imageIds: list(b.imageIds,str),
		items: list(b.items,x => ({ ...share(x),name: str(object(x).name) })),
		refunds: list(b.refunds,x => {
			const r = object(x)
			return { id: str(r.id),note: str(r.note),spentAt: str(r.spentAt),amountCents: amount(r.amountCents) }
		})
	}
}
export type Bill = ReturnType<typeof bill>
export type Category = ReturnType<typeof category>
export type Month = Awaited<ReturnType<typeof ledgerMonth>>
export type Fields = Pick<Bill,'amountCents'|'spentAt'|'payerId'|'note'|'category'|'merchant'|'items'|'imageIds'>

export function ledgerMonth(space: string, month: string) {
	return request(`/couples/${space}/ledger?month=${month}`,v => {
		const row = object(v)
		return {
			userId: str(row.userId),partnerId: str(row.partnerId),month: str(row.month),
			bills: list(row.bills,bill),pending: list(row.pending,bill),categoryVersion: amount(row.categoryVersion),
			categories: list(row.categories,category),breakdown: list(row.breakdown,share),
			netCents: amount(row.netCents),budgetCents: amount(row.budgetCents),recognition: bool(row.recognition)
		}
	},{ cloud:true })
}

export function ledger(space: string) {
	const base = `/couples/${space}/ledger` as const
	function write(path: string,data: object) {
		return request(`${base}/${path}`,bill,{ method: 'POST',cloud: path === 'scan',data: { ...data },timeout: path === 'scan' ? 80000 : 20000 })
	}
	const identity = (b: Bill) => ({ id: b.id, version: b.version })
	return {
		get: (id: string) => request(`${base}/bills/${id}`,bill),
		messages: (id: string,data?: { clientId: string;content: string }) =>
			request(`${base}/bills/${id}/messages`,v => list(v,value => {
				const m = object(value)
				return { id: str(m.id),authorId: str(m.authorId),content: str(m.content),createdAt: str(m.createdAt) }
			}),data ? { method: 'POST',data } : {}),
		create: (clientId: string,data: Fields) => write('bills',{ ...data,clientId }),
		save: (b: Bill,data: Fields,force = false) => write('save',{ ...identity(b),...data,force }),
		remove: (b: Bill) => write('remove',identity(b)),
		restore: (b: Bill) => write('restore',identity(b)),
		refund: (b: Bill,data: Pick<Fields,'amountCents'|'spentAt'|'note'>) => write('refund',{ ...identity(b),...data }),
		undoRefund: (b: Bill,refundId: string) => write('undo-refund',{ ...identity(b),refundId }),
		scan: (data: Pick<Bill,'payerId'|'batchId'|'clientId'|'keepPhoto'> & { imageId: string; auto: boolean }, retry?: Bill) =>
			write('scan',retry ? { ...data,retry: identity(retry) } : data),
		undoBatch: (batchId: string,bills: Bill[]) => request(`${base}/undo-batch`,v => amount(object(v).count),
			{ method: 'POST',data: { batchId,bills: bills.map(identity) } }),
		budget: (month: string,cents: number) => request(`${base}/budget`,v => amount(object(v).cents),
			{ method: 'PUT',data: { month,cents } }),
		categories: (categories: Category[],version: number) => request(`${base}/categories`,v => amount(object(v).version),
			{ method: 'PUT',data: { categories,version } })
	}
}

export function ledgerError(err: unknown) {
	const codes: Record<string,string> = {
		refund_exceeds_amount: '退款不能超过原支出', bill_changed: '账单已变更，请重新核对',
		future_expense: '消费时间不能晚于现在',invalid_refund_time: '到账时间应在消费后且不晚于现在',
		bill_not_found: '账单已被删除', categories_changed: '分类已更新，请刷新后重试',
		invalid_category: '请检查分类名称和常用数量', invalid_receipt: '凭证不可用，请重新上传',
		restore_expired: '已过恢复期限', recognition_disabled: '暂未开启图片识别，可手动记账',
		recognition_busy: '识别繁忙，请稍后再试', receipt_unavailable: '凭证读取失败，请重试'
	}
	uni.showToast({ title: err instanceof ApiError && codes[err.code] || message(err), icon: 'none' })
}
