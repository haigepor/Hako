import * as tcb from '@cloudbase/node-sdk'

type Question = {
	ticket:string
	model:'hy4-flash' | 'hy4'
	prompt:string
	image?:string
	ocr?:boolean
}
type Answer = { text:string; stop:boolean; fallback?:boolean }
type Step = Question | { result:unknown; switched?:boolean } | { error:string }

// 微信开发者工具新建函数默认 Node 16.13，尚无 AbortSignal.timeout。
function timeout(ms:number) {
	const controller = new AbortController()
	setTimeout(() => controller.abort(),ms).unref()
	return controller.signal
}

async function next(key:string,ticket:string,answer?:Answer):Promise<Step> {
	const response = await fetch('https://api.haioup.top/api/ai/next', {
		method:'POST',redirect:'error',signal:timeout(answer?.fallback ? 26000 : 12000),
		headers:{ 'content-type':'application/json', authorization:'Bearer ' + key },
		body:JSON.stringify({ ticket,answer })
	})
	const data = await response.json()
	if (!response.ok) return { error:typeof data.error === 'string' ? data.error : 'ai_unavailable' }
	return data
}

async function generate(app:ReturnType<typeof tcb.init>,q:Question,ms:number):Promise<Answer> {
	const instruction = q.ocr ? '仅返回转写文本' : '仅返回所要求的 JSON 对象'
	const content = q.image ? [
		{ type:'image_url',image_url:{ url:q.image } },
		{ type:'text',text:instruction }
	] : instruction
	try {
		const response = await app.ai().createModel('cloudbase').generateText({
			model:q.model,thinking:{type:'disabled'},abortSignal:timeout(ms),
			messages:[{ role:'system',content:q.prompt },{ role:'user',content }]
		})
		if (response.error) throw response.error
		const text = typeof response.text === 'string' ? response.text.trim() : ''
		if (!text || text.length > 64000) return { text:'',stop:false }
		return { text:text.replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi,''),stop:false }
	} catch (error) {
		// Never route a safety or authentication rejection to another provider.
		const detail = error as { message?:string; code?:string; status?:number }
		const reason = [detail?.code,detail?.status,detail?.message].join(' ')
		const blocked = /401|auth|safety|policy|content.?filter|违规|鉴权|审核|敏感/i.test(reason)
		const exhausted = /429|quota|balance|rate.?limit|额度|余额|限流|资源包|欠费|套餐/i.test(reason)
		const transient = /timeout|timed out|aborted|ECONNRESET|fetch failed|\b50[0234]\b|超时|服务不可用/i.test(reason)
		if (!blocked && (exhausted || transient)) return { text:'',stop:exhausted,fallback:true }
		return { text:'',stop:true }
	}
}

export async function main(event:{ ticket?:unknown },context:tcb.IContextParam) {
	try {
		const key = process.env.HAKO_AI_BRIDGE_KEY
		const { WX_APPID,WX_OPENID } = tcb.getCloudbaseContext(context)
		if (WX_APPID !== 'wx353638c04f6581c9' || !WX_OPENID) return { ok:false,code:'wechat_required' }
		if (!key || key.length < 32) return { ok:false,code:'ai_not_configured' }
		if (typeof event.ticket !== 'string' || !/^[a-f0-9-]{36}$/.test(event.ticket)) return { ok:false,code:'invalid_request' }

		const app = tcb.init({ env:tcb.SYMBOL_CURRENT_ENV,user:{ event,context } })
		// Reserve time to commit the result before the function's 60-second limit.
		const started = Date.now()
		const deadline = started + 48000
		let step = await next(key,event.ticket)
		let scanStopped = false
		for (let pass = 0; pass < 3 && 'ticket' in step; pass++) {
			if (step.model !== 'hy4-flash' && step.model !== 'hy4') return { ok:false,code:'invalid_model' }
			const remaining = deadline - Date.now()
			const answer = remaining >= 2000
				? await generate(app,step,Math.min(remaining,20000))
				: { text:'',stop:true }
			if (answer.fallback && Date.now()-started > 30000) delete answer.fallback
			if (step.image && answer.stop) scanStopped = true
			step = await next(key,step.ticket,answer)
		}
		if ('result' in step) {
			// A terminal failure also stops the remaining photos. Never forward provider error details.
			const result = scanStopped && !step.switched && step.result && typeof step.result === 'object'
				? { ...step.result, scanStopped:true } : step.result
			return { ok:true,result }
		}
		return { ok:false,code:'error' in step ? step.error : 'ai_unavailable' }
	} catch {
		return { ok:false,code:'ai_unavailable' }
	}
}
