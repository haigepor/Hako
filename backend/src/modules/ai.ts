import { config } from '../config.ts'
import { BusinessError } from '../errors.ts'
import { chatJson } from './ledger/vision.ts'

export async function suggestRoute(prompt: string) {
	if (!config.LEDGER_AI_URL || !config.LEDGER_AI_KEY) throw new BusinessError(503, 'ai_not_configured')
	for (const model of new Set([config.LEDGER_AI_MODEL, config.LEDGER_AI_FALLBACK])) {
		try {
			return await chatJson(model, prompt)
		} catch (err) {
			if (err instanceof Error && /_http_4(00|01|03|29)$/.test(err.message)) break
		}
	}
	throw new BusinessError(502, 'ai_unavailable')
}
