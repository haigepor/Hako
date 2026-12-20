import { invalidateReads } from '@/api/read-cache'
import { shallowRef } from 'vue'

const key = __HAKO_LOCAL_API__ ? 'hako:test:' + __HAKO_LOCAL_API__ : 'hako:token'
const saved: unknown = uni.getStorageSync(key)
const token = shallowRef(typeof saved === 'string' ? saved : '')

export function getToken() {
	return token.value
}

export function saveToken(value: string) {
	if (value !== token.value) invalidateReads()
	uni.setStorageSync(key, value)
	token.value = value
}

export function clearToken() {
	invalidateReads()
	token.value = ''
	uni.removeStorageSync(key)
}
