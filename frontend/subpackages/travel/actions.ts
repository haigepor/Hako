import { ApiError } from '@/api/request'
import { message } from '@/api/validation'
import type { Place } from '@/api/travel'

export function toast(title: string) { uni.showToast({ title, icon: 'none' }) }

export function failure(error: unknown) {
	const errors: Record<string,string> = {
		trip_changed: '行程已更新，请先刷新核对',
		wish_changed: '想去清单有变化，请重新打开行程',
		duplicate_stop: '已安排过这个地点，请换一站',
		itinerary_capacity: '请调整天数、节奏或地点数量',
		ai_not_configured: '尚未配置 AI，可用距离优化',
		ai_unavailable: 'AI 服务暂不可用',
		suggestion_invalid: '建议不符合行程约束，未采用',
		route_invalid: '路线数据异常，保留顺序示意',
		route_failed: '未获得驾车路线，请核实道路和轮渡',
		road_unavailable: '尚未开通驾车路线',
		travel_limit: '请求频繁，请稍后重试',
		invalid_request: '请核对名称、日期和地点信息'
	}
	toast(error instanceof ApiError && errors[error.code] || message(error))
}
export function confirm(title: string, content: string, confirmText = '确定') {
	return new Promise<boolean>(resolve => uni.showModal({
		title, content, confirmText, success: res => resolve(res.confirm), fail: () => resolve(false)
	}))
}
export function choose(done: (place: Place) => void, center?: Place) {
	uni.chooseLocation({
		latitude: center?.latitude, longitude: center?.longitude,
		success({ latitude, longitude, name, address }) {
			done({ latitude, longitude, name: name || '地图选点', address: address || '' })
		},
		fail(err) {
			if (!String(err?.errMsg).includes('cancel')) toast('选点不可用，可在双人地图点按添加')
		}
	})
}

export function chooseOverlapping(items:{id:number; name:string}[], select:(id:number)=>void) {
	const page = items.length > 6 ? items.slice(0,5) : items
	const itemList = page.map(s => s.name)
	if (page.length < items.length) itemList.push('更多地点')
	uni.showActionSheet({ itemList, success({ tapIndex }) {
		if (page[tapIndex]) select(page[tapIndex].id)
		else chooseOverlapping(items.slice(page.length),select)
	} })
}
