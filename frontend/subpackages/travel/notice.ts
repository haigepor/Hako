import { readonly, ref } from 'vue'

// 同一设备上的旅行、地图、笔记和收藏共用一次确认，保留已有的确认记录。
const key = 'hako:travel-notice:v1'
const accepted = ref(uni.getStorageSync(key) === true)
export const travelNoticeAccepted = readonly(accepted)

export function acceptTravelNotice() {
	uni.setStorageSync(key, true)
	accepted.value = true
}
