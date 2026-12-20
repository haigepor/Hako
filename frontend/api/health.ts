import type { Health } from '@/types/health'
import { isRecord, request } from './request'

export function getHealth(origin?: string): Promise<Health> {
	return request('/health', data => {
		if (!isRecord(data) || data.status !== 'ok') throw new Error('健康检查返回格式错误')
		return { status: data.status }
	}, { auth: 'public', origin, timeout: 5000 })
}
