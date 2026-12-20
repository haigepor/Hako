import { ApiError, request } from '@/api/request'
import { bool, invalid, list, message, num, object, str } from '@/api/validation'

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
		voice: b.voice === undefined ? false : bool(b.voice),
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
			voice: row.voice === undefined ? false : bool(row.voice),
			recording: row.recording === undefined ? false : bool(row.recording),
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
		transcribe: (audio:string,preview=false) => request(`${base}/transcribe`,v => str(object(v).text),
			{ method:'POST',data:{ audio,preview },cloud:true,timeout:30000 }),
		voice: (text:string,batchId:string,auto:boolean) => request(`${base}/voice`,v => list(v,bill),
			{ method:'POST',data:{ text,batchId,auto },cloud:true,timeout:80000 }),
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

export function ledgerMessage(err: unknown) {
	const codes: Record<string,string> = {
		refund_exceeds_amount: '退款不能超过原支出', bill_changed: '账单已变更，请重新核对',
		future_expense: '消费时间不能晚于现在',invalid_refund_time: '到账时间应在消费后且不晚于现在',
		bill_not_found: '账单已被删除', categories_changed: '分类已更新，请刷新后重试',
		invalid_category: '请检查分类名称和常用数量', invalid_receipt: '凭证不可用，请重新上传',
		restore_expired: '已过恢复期限', recognition_disabled: '暂未开启图片识别，可手动记账',
		recognition_busy: '识别繁忙，请稍后重试', receipt_unavailable: '无法读取凭证，请重新上传',
		ai_not_configured: '云端识别未配置，请先手动记账', wechat_required: '请在微信小程序内登录后再试',
		ai_job_expired: '识别超时，请先查看账本，再重试未完成的记录',
		voice_disabled: '暂未开启语音转写，可使用键盘输入', invalid_audio: '录音太短或格式有误，请重新录制',
		speech_empty: '没听清，请靠近麦克风再说一次', transcription_failed: '转写失败，请重试或直接输入',
		voice_incomplete: '暂时无法完整拆分，请分开描述，每次最多 9 笔', expense_missing: '没找到今天的消费，请说清用途和实付金额',
		ai_unavailable: '云端识别暂时不可用，请稍后重试', cloud_only: '云端连接异常，请稍后重试',
		UNAUTHORIZED: '登录已过期，请重新登录', NETWORK_ERROR: '网络中断，请联网后重试'
	}
	return err instanceof ApiError && codes[err.code] || message(err)
}

export function ledgerError(err: unknown) {
	uni.showToast({ title: ledgerMessage(err), icon: 'none' })
}
