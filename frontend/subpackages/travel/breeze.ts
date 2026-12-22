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

type Picture = 'villa' | 'bay' | 'erhai' | 'gate' | 'plaza' | 'cafe' | 'fields' | 'wheel' | 'art'
	| 'flowers' | 'tower' | 'beach' | 'oldtown' | 'pier' | 'pottery' | 'harbor' | 'village' | 'inn'

function picture(name: Picture) {
	return scenic + name + '.webp'
}

// 设计稿里的地点配图与地图主题插画仅用于展示，不作为实拍照片预览。
function subject(name: string): Picture | undefined {
	if (/深圳湾公园|人才公园|海滨长廊/.test(name)) return 'bay'
	if (/欢乐港湾|摩天轮/.test(name)) return 'wheel'
	if (/南头古城|古镇|古村/.test(name)) return 'gate'
	if (/古城|老街/.test(name)) return 'oldtown'
	if (/海上世界|博物馆|艺术|展览|天文台/.test(name)) return 'art'
	if (/K11|万象|商场|步行街|购物/i.test(name)) return 'plaza'
	if (/陶瓷|手作|陶艺/.test(name)) return 'pottery'
	if (/咖啡|餐厅|小吃|美食|茶馆/.test(name)) return 'cafe'
	if (/酒店|住宿|客栈|民宿/.test(name)) return 'villa'
	if (/三塔|寺|古塔/.test(name)) return 'tower'
	if (/洱海|双廊/.test(name)) return 'erhai'
	if (/喜洲|田园|农场|露营/.test(name)) return 'fields'
	if (/码头|栈桥|湿地|生态廊道/.test(name)) return 'pier'
	if (/花园|花海|植物园/.test(name)) return 'flowers'
	if (/海滩|沙滩|海岸|大梅沙|小梅沙|桔钓沙|海岛/.test(name)) return 'beach'
}

export function placeArt(name: string, wide = false) {
	const scene = subject(name)
	if (scene) {
		if (wide && scene === 'bay') return picture('harbor')
		if (wide && scene === 'villa') return picture('inn')
		if (wide && scene === 'erhai') return picture('village')
		return picture(scene)
	}
	if (/^(深圳|广州|澳门|汕头|厦门|香港)$/.test(name)) return breeze('sunset')
	if (/^(阳江|三亚|大鹏)$/.test(name)) return picture('beach')
	if (/^(珠海|北海|汕尾)$/.test(name)) return picture('pier')
	if (/^(中山|清远|惠州|韶关|江门|福州|漳州)$/.test(name)) return breeze('lake')
	if (/^(东莞|佛山|茂名|潮州|泉州|揭阳)$/.test(name)) return breeze('postcard')
	if (/岛$|湾$|^湛江$/.test(name)) return breeze('coast')
	return ''
}

export function mapArt(title: string, featured = false) {
	if (featured) {
		if (/湖|洱海|大理|山林|田园/.test(title)) return breeze('lake')
		if (/海滩|岛|沿海|大鹏/.test(title)) return breeze('coast')
		return breeze('sunset')
	}
	if (/周边|省内/.test(title)) return breeze('postcard')
	if (/攻略|行程|路线|日游|美食|小吃|探店/.test(title)) return picture('cafe')
	if (/酒店|住宿|客栈/.test(title)) return picture('villa')
	if (/南山|宝安|乐园|世界之窗/.test(title)) return picture('wheel')
	if (/徒步|登山|骑行|公园/.test(title)) return picture('fields')
	if (/都市|福田|市区/.test(title)) return picture('plaza')
	if (/海湾|深圳湾|日落|夜景|拍照/.test(title)) return picture('bay')
	if (/海|岛|大鹏|沙滩/.test(title) && !subject(title)) return picture('beach')
	return placeArt(title)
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
	return photos.get(placeKey(place)) || placeArt(place.name)
}
