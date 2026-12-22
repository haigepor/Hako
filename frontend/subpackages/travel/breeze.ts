import { shallowReactive } from 'vue'
import { artwork } from '@/utils/artwork'
import type { Place, Trip } from './api'
import { placeKey } from './guide'

type Scene = 'coast' | 'sunset' | 'lake' | 'postcard'
export type Mast = 'discover' | 'atlas' | 'saved' | 'trips'

export function breeze(name: Scene | Mast | 'notice' | 'share') {
	return artwork + 'travel/breeze-v1/' + name + '.webp'
}

const scenic = artwork + 'travel/breeze-v2/'
export function loadTravelInk() {
	uni.loadFontFace({ family: 'TravelInk', source: 'url("' + scenic + 'ink.woff")' })
}

export const fallbackCover = artwork + 'travel/breeze-v3/plane.webp'

// 根据触发错误的图片识别请求，避免切换地点后将新图标为失效。
export function failedPhotoUrl(event: Event) {
	const image = event.currentTarget as EventTarget & { dataset: { src: string } }
	return image.dataset.src
}

export function tripScene(trip: Trip) {
	const text = trip.title + ' ' + trip.days.map(day => day.stops[0]?.place.name).join(' ')
	if (/大理|洱海|古城|田园|湖|喜洲/.test(text)) return breeze('lake')
	if (/深圳|海|湾|岛|滩/.test(text)) return breeze('coast')
	return breeze(trip.spaceId ? 'sunset' : 'postcard')
}

// 收藏和行程只保存地点，不把图鉴照片写入用户记录。
const photos = shallowReactive(new Map<string, string>())
export function rememberCover(place: Place, url: string) {
	if (!url) return
	photos.set(placeKey(place), url)
	if (photos.size > 300) {
		const first = photos.keys().next().value
		if (first) photos.delete(first)
	}
}
export function forgetCover(place: Place) {
	photos.delete(placeKey(place))
}
export function placeCover(place: Place) {
	return photos.get(placeKey(place)) || ''
}
