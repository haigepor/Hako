import type { Day, Reminder } from '@/api/dates'
import { ApiError } from '@/api/request'
import { message } from '@/api/validation'

export const names = { anniversary: '纪念日', birthday: '生日', countdown: '倒数日' }
export const repeats = { once: '不重复', monthly: '每月', yearly: '每年' }
export const art = { calendar: '台历', cake: '蛋糕', house: '小屋', hearts: '爱心', case: '旅行箱', map: '地图', gift: '礼物' }
export function format(day: string, year = true) {
	const [y, m, d] = day.split('-')
	return (year ? y + '年' : '') + Number(m) + '月' + Number(d) + '日'
}
export function weekday(day: string) {
	return '周' + '日一二三四五六'[new Date(day).getUTCDay()]
}
export function dateError(error: unknown) {
	const errors: Record<string, string> = {
		date_not_found: '日子已删除', date_version_conflict: '对方已修改，请刷新后再试', trip_not_found: '行程已移除，请重新选择',
		date_reminder_past: '提醒时间已过，请重新选择', wechat_not_bound: '请先在账号设置绑定微信',
		reminder_not_configured: '微信提醒服务尚未配置', invalid_request: '请检查日期、名称或地点'
	}
	return error instanceof ApiError && errors[error.code] || message(error)
}
export function photoPath(id: string | null) {
	return id ? '/api/images/' + id + '/content/thumbnail' : ''
}
export function settings(day: Day): Reminder {
	if (!day.dueAt) return { advance: null, time: '09:00' }
	const local = new Date(Date.parse(day.dueAt) + 8 * 3600000).toISOString()
	return { advance: (Date.parse(day.eventDate) - Date.parse(local.slice(0,10))) / 86400000, time: local.slice(11,16) }
}
export function describe({ advance }: Reminder) {
	if (advance === null) return '不提醒'
	return advance ? '提前 ' + advance + ' 天' : '当天'
}
