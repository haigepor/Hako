import { ApiError, isRecord } from './request'

export function invalid(): never {
	throw new ApiError(200,'INVALID_RESPONSE','服务返回格式异常')
}
export function object(v: unknown) {
	return isRecord(v) ? v : invalid()
}
export function str(v: unknown) {
	return typeof v === 'string' ? v : invalid()
}
export function num(v: unknown) {
	return typeof v === 'number' && Number.isFinite(v) ? v : invalid()
}
export function bool(v: unknown) {
	return typeof v === 'boolean' ? v : invalid()
}
export function list<T>(v: unknown, parse: (value: unknown) => T): T[] {
	return Array.isArray(v) ? v.map(parse) : invalid()
}

export function message(error: unknown) {
	if (error instanceof ApiError) {
		const errors: Record<string,string> = {
			images_not_configured: '当前服务尚未开启照片和视频上传', upload_unavailable: '上传服务暂不可用，请稍后重试',
			dish_name_taken: '厨房已有同名菜品',
			category_changed: '分类或菜品已更新，请重新确认', category_not_found: '分类已移除，请重新选择',
			category_in_use: '分类中还有菜品，请先迁移', last_category: '至少保留一个分类',
			category_name_taken: '已有同名分类', category_limit: '最多创建 50 个分类',
			dish_not_found: '菜品已移除，请刷新后再试',
			dish_version_conflict: '菜品已被修改，请保留草稿并重新打开',
			meal_version_conflict: '菜单已更新，请核对后重试', couple_not_found: '空间已失效，请重新配对',
			menu_closed: '菜单已归入历史，请切换到今天', menu_full: '这份菜单已有 30 道菜',
			ingredient_limit: '手动添加的食材已达上限', ingredient_not_found: '食材已被移除，请刷新清单',
			selection_not_found: '菜单里已没有这道菜', selection_required: '先点「我也想吃」再改口味',
			image_busy: '图片正在处理，请稍后重试', confirm_ingredient_merge: '食材已存在，请确认是否合并'
		}
		if (errors[error.code]) return errors[error.code]
	}
	return error instanceof Error ? error.message : '操作失败，请重试'
}
export function showError(error: unknown) {
	uni.showToast({ title: message(error), icon: 'none' })
}
