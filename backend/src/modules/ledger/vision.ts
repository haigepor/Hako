import { z } from 'zod'
import { config } from '../../config.ts'

const completion = z.object({
	choices: z.array(z.object({ message: z.object({ content: z.string() }), finish_reason: z.literal('stop') })).min(1)
})

export async function post(url: string, key: string, body: object, timeout: number): Promise<unknown> {
	const response = await fetch(url, {
		method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeout),
		headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
		body: JSON.stringify(body)
	})
	if (!response.ok) throw new Error('recognition_http_' + response.status)
	return response.json()
}

export async function chatJson(model: string, prompt: string, imageDataUrl?: string): Promise<string> {
	const { LEDGER_AI_URL, LEDGER_AI_KEY } = config
	if (!LEDGER_AI_URL || !LEDGER_AI_KEY) throw new Error('ai_not_configured')
	const content = imageDataUrl
		? [{ type: 'image_url', image_url: { url: imageDataUrl, detail: 'high' } }]
		: '请按照要求生成 JSON'
	const response = await post(LEDGER_AI_URL, LEDGER_AI_KEY, {
		model, stream: false, response_format: { type: 'json_object' },
		messages: [{ role: 'system', content: prompt }, { role: 'user', content }]
	}, 22000)
	return completion.parse(response).choices[0].message.content
}
