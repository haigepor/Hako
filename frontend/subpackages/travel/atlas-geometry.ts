import type { Spot } from './atlas'
import type { Place, Point } from './api'


export const maxZoom = 20
type Size = { width: number; height: number }
type XY = { x: number; y: number }
export type Frame = XY & Size & { zoom: number }

// 投影仅用于量取屏幕距离。微信地图使用目录里的腾讯坐标，不重复转换。
function project(point: Point): XY {
	const lat = point.latitude * Math.PI / 180
	return {
		x: 256 * (point.longitude / 360 + .5),
		y: 128 * (1 - Math.asinh(Math.tan(lat)) / Math.PI)
	}
}

function geo(x: number, y: number): Point {
	return {
		longitude: (x / 256 - .5) * 360,
		latitude: Math.atan(Math.sinh(Math.PI * (1 - y / 128))) * 180 / Math.PI
	}
}

export function centered(size: Size, point: Point, zoom = 12): Frame {
	return { width: size.width, height: size.height, ...project(point), zoom }
}

export function fit(size: Size, spots: Spot[], center:Point): Frame {
	if (!spots.length) return centered(size,center)
	if (spots.length === 1) return centered(size,spots[0].place,16)
	const points = spots.map(item => project(item.place))
	const xs = points.map(p => p.x)
	const ys = points.map(p => p.y)
	const left = Math.min(...xs), right = Math.max(...xs)
	const top = Math.min(...ys), bottom = Math.max(...ys)
	const scale = Math.min(size.width * .72 / (right-left),size.height * .65 / (bottom-top))
	return {
		width: size.width, height: size.height, x: (left+right)/2, y: (top+bottom)/2,
		zoom: Math.max(5, Math.min(maxZoom,Math.log2(scale)))
	}
}

// 园区图常混入全城的餐馆和远郊景点。以目录中心附近的站点密度决定初始缩放，保留全览操作。
export function districtView(size:Size, spots:Spot[], center:Point) {
	if (spots.length < 10) return
	const origin = centered(size,center)
	const distances = spots.map(({place})=>{
		const p = project(place)
		return Math.hypot(p.x-origin.x,p.y-origin.y)
	}).sort((a,b)=>a-b)
	const radius = distances[Math.min(18,distances.length-1)]
	const zoom = Math.log2(Math.min(size.width,size.height)*.43/radius)
	if (zoom >= 14) return centered(size,center,Math.min(16,zoom))
}

// includePoints 的两个对角点各自对应一条限制边，以较小的缩放比例完整容纳两点。
export function frameForBounds(size:Size, ne:Point, sw:Point):Frame {
	const a = project(ne), b = project(sw)
	const scale = Math.min(size.width/(a.x-b.x),size.height/(b.y-a.y))
	return { ...size, x:(a.x+b.x)/2, y:(a.y+b.y)/2, zoom:Math.min(maxZoom,Math.log2(scale)) }
}

export function corners(frame: Frame) {
	const dx = frame.width / 2 / 2 ** frame.zoom
	const dy = frame.height / 2 / 2 ** frame.zoom
	return [geo(frame.x-dx,frame.y+dy),geo(frame.x+dx,frame.y-dy)]
}

export function fromRegion(size: Size, southwest: Point, northeast: Point): Frame | null {
	const sw = project(southwest), ne = project(northeast)
	if (!(ne.x > sw.x && sw.y > ne.y)) return null
	return {
		width: size.width, height: size.height, x: (ne.x+sw.x)/2, y: (ne.y+sw.y)/2,
		zoom: Math.log2(size.width / (ne.x-sw.x))
	}
}

export function screenPoint(frame: Frame, point: Point): XY {
	const p = project(point)
	return {
		x: frame.width/2 + (p.x-frame.x) * 2 ** frame.zoom,
		y: frame.height/2 + (p.y-frame.y) * 2 ** frame.zoom
	}
}

type StopPoint = { id:number; place:Place }
type Member<T> = { spot:T; number:number }
type Group<T> = XY & { members: Member<T>[]; active: boolean }

// 聚合中心按成员数加权，避免跨网格边缘的相邻点互相遮挡。选中点不参与合并。
function groupPoints<T extends StopPoint>(frame: Frame, spots: T[], selected: number, gap:number) {
	const groups: Group<T>[] = []
	for (const [index,spot] of spots.entries()) {
		const { x,y } = screenPoint(frame,spot.place)
		// 原生地图拖动时，屏幕外的站点也要按当前比例尺聚合，不能突然切回单个序号。
		// #ifdef H5
		if (x < 0 || y < 0 || x > frame.width || y > frame.height) continue
		// #endif
		const member = { spot, number: index+1 }
		const active = spot.id === selected
		let distance = gap ** 2
		let nearest: Group<T> | undefined
		for (const group of groups) {
			if (active || group.active) continue
			const d = (group.x-x)**2 + (group.y-y)**2
			if (d < distance) {
				nearest = group
				distance = d
			}
		}
		if (nearest) {
			nearest.members.push(member)
			nearest.x += (x-nearest.x) / nearest.members.length
			nearest.y += (y-nearest.y) / nearest.members.length
		} else {
			groups.push({ x, y, members: [member], active })
		}
	}
	// 重心移动可能让原本分开的两个徽标重叠。只合并碰撞的徽标，不沿街道串成一个大组。
	for (let i = 0; i < groups.length; i++) {
		const a = groups[i]
		if (a.active) continue
		for (let j = i + 1; j < groups.length; j++) {
			const b = groups[j]
			if (b.active || (a.x-b.x)**2 + (a.y-b.y)**2 >= 38**2) continue
			a.members.push(...b.members)
			a.members.sort((l,r) => l.number-r.number)
			a.x += (b.x-a.x) * b.members.length / a.members.length
			a.y += (b.y-a.y) * b.members.length / a.members.length
			groups.splice(j,1)
			j--
		}
	}
	return groups
}

function badge(members: Member<StopPoint>[]) {
	const first = members[0].number
	if (members.length === 1) return String(first)
	const last = members[members.length-1].number
	return last-first+1 === members.length ? first + '–' + last : members.length + '处'
}

// 只有已排序的路线才需要序号。普通浏览使用真实坐标，不把多个地点移到重心。
export function routePins<T extends StopPoint>(frame:Frame, spots:T[], selected:number, gap=46) {
	return groupPoints(frame,spots,selected,gap).map(group => {
		const { members,x,y } = group
		const point = members.length === 1 ? members[0].spot.place
			: geo(frame.x+(x-frame.width/2)/2**frame.zoom,frame.y+(y-frame.height/2)/2**frame.zoom)
		return {
			...group, id: members[0].spot.id, point, text: badge(members),
			name: members.length === 1 ? members[0].spot.place.name : ''
		}
	})
}

function shorten(text: string, limit: number) {
	const chars = Array.from(text)
	return chars.length > limit ? chars.slice(0,limit-1).join('') + '…' : text
}

// 区分全角汉字与半角英文/数字/空格，避免英文地名（如 K11 ECOAST）标签右侧大片留白。
function textWidth(text: string, size: number) {
	let units = 0
	for (const ch of Array.from(text)) {
		if (/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch)) units += 1.02
		else if (/[Iil1|.,:'"\s]/.test(ch)) units += 0.36
		else if (/[A-Z]/.test(ch)) units += 0.68
		else units += 0.56
	}
	return Math.ceil(units * size)
}

export function symbol(spot: Pick<Spot, 'tag' | 'place'>) {
	const tag = spot.tag + ' ' + spot.place.name
	if (/photo|拍照|机位|摄影/.test(tag)) return { icon: 'camera', color: '#8874da' } as const
	if (/food|餐|火锅|小吃|美食|饭店|咖啡|烤鸭|茶馆|甜品|夜市|点心|糖水|海鲜|糕点/.test(tag)) return { icon: 'pot', color: '#ec9725' } as const
	if (/hotel|住宿|酒店|民宿|客栈/.test(tag)) return { icon: 'home', color: '#4877c7' } as const
	if (/车站|机场|客运|码头|高铁/.test(tag)) return { icon: 'plane', color: '#50759d' } as const
	if (/博物馆|纪念馆|美术馆/.test(tag)) return { icon:'book', color:'#5473c7' } as const
	return { icon: 'photo', color: '#2aad83' } as const
}

type Box = XY & Size
function overlaps(a: Box, b: Box) {
	return a.x < b.x + b.width + 5 && b.x < a.x + a.width + 5 &&
		a.y < b.y + b.height + 5 && b.y < a.y + a.height + 5
}

type Segment = { start:XY; end:XY }

// 路线和矩形先按包围盒排除，再看矩形是否横跨线段所在的直线。
function crosses(rect:Box, {start,end}:Segment) {
	const {x,y,width,height} = rect
	if (Math.min(start.x,end.x)>x+width || Math.max(start.x,end.x)<x ||
		Math.min(start.y,end.y)>y+height || Math.max(start.y,end.y)<y) return false
	const dx = end.x-start.x, dy = end.y-start.y
	const offset = (x+width/2-start.x)*dy - (y+height/2-start.y)*dx
	return Math.abs(offset)*2 <= width*Math.abs(dy)+height*Math.abs(dx)
}

// 从点的两侧、上下方依次找空位，保留引线和点之间的可见距离。
function placeLabel(size: Size, pin: XY, width: number, height: number, occupied: Box[], gap = 14, segments:Segment[] = []) {
	const right = pin.x + gap
	const left = pin.x - width - gap
	const sides = pin.x < size.width/2 ? [right,left] : [left,right]
	const above = pin.y - height - gap
	const below = pin.y + gap
	const middle = pin.y - height/2
	const centered = Math.max(5, Math.min(size.width-width-5, pin.x-width/2))
	const horizontal = sides.map(x => ({ x, y:middle }))
	const vertical = [{ x:centered, y:above }, { x:centered, y:below }]
	const choices = [
		...(gap > 14 ? [...vertical,...horizontal] : [...horizontal,...vertical]),
		...sides.flatMap(x => [{ x, y:above }, { x, y:below }]),
		{ x:centered, y:above-26 }, { x:centered, y:below+26 }
	]
	let fallback
	for (const {x,y} of choices) {
		if (x < 4 || x+width > size.width-4 || y < 6 || y+height > size.height-10) continue
		const rect = { x,y,width,height }
		if (occupied.some(b => overlaps(b,rect))) continue
		const dx = Math.max(x+10,Math.min(pin.x,x+width-10))-pin.x
		const dy = Math.max(y+10,Math.min(pin.y,y+height-10))-pin.y
		const slot = { rect, length: Math.hypot(dx,dy), angle: Math.atan2(dy,dx) }
		if (!segments.some(line=>crosses(rect,line))) return slot
		fallback ??= slot
	}
	return fallback
}

function exclusions(frame:Frame, inset:number) {
	const occupied: Box[] = [
		{ x:0, y:0, width:frame.width, height:inset },
		{ x:0, y:frame.height-30, width:frame.width, height:30 }
	]
	const toolsHeight = frame.height - inset < 232 ? 130 : 232
	occupied.push({ x:frame.width-62, y:frame.height-toolsHeight, width:62, height:toolsHeight })
	return occupied
}

export function dayColor(accent:string, day:number) {
	const colors = ['#128370','#c35c32','#8156bf','#b63868']
	return day === 0 ? accent : colors[(day-1)%colors.length]
}

export type Station = XY & { id:number; name:string; color:string; photo:string; number:string }

// 先给所有序号留位置，再为首尾站及沿途站点分配名称。站名排不下时仍可点击序号。
export function stationLabels(frame:Frame, stops:Station[], paths:Point[][], inset?:number) {
	const segments = paths.flatMap(path=>{
		const points = path.map(p=>screenPoint(frame,p))
		return points.slice(1).map((end,i)=>({ start:points[i],end }))
	})
	const occupied = inset === undefined ? [
		{ x:frame.width-65, y:0, width:65, height:58 },
		{ x:0, y:0, width:136, height:54 },
		{ x:0, y:frame.height-32, width:frame.width, height:32 }
	] : exclusions(frame,inset)
	for (const p of stops) occupied.push({ x:p.x-19, y:p.y-17, width:38, height:34 })
	const order = stops.length > 2 ? [stops[0],stops[stops.length-1],...stops.slice(1,-1)] : stops
	const labels = []
	for (const p of order) {
		if (!p.name || p.x<0 || p.y<(inset || 0) || p.x>frame.width || p.y>frame.height) continue
		for (const rich of p.photo && p.number.length<=2 ? [true,false] : [false]) {
			const title = shorten(p.name,rich ? 8 : 9)
			const width = textWidth(title, 13.5) + (rich ? 64 : 52) + Math.max(0,p.number.length-2)*8
			const slot = placeLabel(frame,p,width,rich ? 48 : 34,occupied,22,segments)
			if (!slot) continue
			occupied.push(slot.rect)
			labels.push({ ...p,...slot,title,rich })
			break
		}
	}
	return labels
}

export type RouteLabel = ReturnType<typeof stationLabels>[number]

export function directionArrows(frame:Frame, lines:{points:Point[];color:string}[], labels:RouteLabel[]) {
	const arrows: (XY & { angle:number; color:string })[] = []
	for (const line of lines) {
		const points = line.points.map(p=>screenPoint(frame,p))
		for (let i=1;i<points.length;i++) {
			const start = points[i-1], end = points[i]
			const dx=end.x-start.x, dy=end.y-start.y
			if (Math.hypot(dx,dy)<74) continue
			const x=start.x+dx*.56, y=start.y+dy*.56
			if (x<14 || y<60 || x>frame.width-14 || y>frame.height-36) continue
			if (points.some(p=>Math.hypot(p.x-x,p.y-y)<26) || arrows.some(p=>Math.hypot(p.x-x,p.y-y)<36)) continue
			if (labels.some(l=>overlaps(l.rect,{x:x-7,y:y-7,width:14,height:14}))) continue
			arrows.push({ x,y,angle:Math.atan2(dy,dx),color:line.color })
		}
	}
	return arrows
}

function spacing(frame: Frame) {
	// 城市全览先留出道路和地名，放大到街区后再展开较近的点。
	return frame.zoom < 11 ? 34 : frame.zoom < 14 ? 26 : 19
}

function prioritized(frame: Frame, spots: Spot[], selected: number, inset: number, chosen: number[]) {
	const order = new Map(chosen.map((id,i) => [id,i+1]))
	return spots.map(spot => ({
		...screenPoint(frame, spot.place), spot, active: spot.id === selected, number: order.get(spot.id),
		priority: spot.heat + (spot.photo ? 90 : 0) + (spot.tag === 'red' ? 80 : 0)
	})).filter(p => p.active
		? p.x >= -8 && p.y >= Math.max(24, inset - 12) && p.x <= frame.width + 8 && p.y <= frame.height - 6
		: p.x >= 0 && p.y >= inset && p.x <= frame.width && p.y <= frame.height - 10)
		.sort((a,b) => Number(b.active)-Number(a.active) || Number(!!b.number)-Number(!!a.number) || b.priority-a.priority)
}

export function placePins(frame: Frame, spots: Spot[], selected: number, inset: number, chosen: number[]) {
	const points = prioritized(frame,spots,selected,inset,chosen)
	const occupied = exclusions(frame,inset)
	const dots: (XY & { id: number; active: boolean; color:string; number?:number })[] = []
	const names = new Set<string>()
	const labels = []
	const area = frame.width * Math.max(80, frame.height - inset)
	const limit = Math.max(3, Math.round(area / (frame.zoom < 12 ? 22500 : 15000)))
	const features = Math.max(1, Math.round(area/54000))
	let richCount = 0
	for (const p of points) {
		const { spot, x, y, active, number } = p
		const category = symbol(spot)
		const dot = { id: spot.id, x, y, active, number, color: category.color }
		if (!active && dots.some(d => Math.hypot(d.x-x,d.y-y) < (d.active ? 46 : number ? 24 : spacing(frame)))) continue
		if (!active && occupied.some(b => overlaps(b,{x:x-2,y:y-2,width:4,height:4}))) continue
		dots.push(dot)
		const radius = number ? 12 : active ? 9 : 3
		occupied.push({ x:x-radius, y:y-radius, width:radius*2, height:radius*2 })
		if (!active && (labels.length >= limit || names.has(spot.place.name))) continue
		const [subject, angle] = spot.place.name.split('·')
		const cameraTip = spot.tag === 'photo' && angle ? angle : ''
		const phrases = spot.tips[0]?.split('、') || []
		const tip = cameraTip || (phrases.slice(0,2).join(' · ').length <= 10
			? phrases.slice(0,2).join(' · ') : phrases[0])
		const feature = !active && richCount < features && !!tip && (!!cameraTip || !!spot.photo)
		for (const rich of feature ? [true,false] : [false]) {
			const title = shorten(rich && cameraTip ? subject : spot.place.name, active ? 13 : 10)
			const subtitle = rich && tip && tip !== title ? shorten(tip, 10) : ''
			const labelW = Math.max(
				textWidth(title, active ? 14 : rich ? 13.5 : 12.5),
				textWidth(subtitle, 11.5)
			)
			// 左右内边距、圆点、间距和描边计入避让矩形，给粗体字留出舍入余量。
			const width = Math.min(frame.width - 14, labelW + (active ? 52 : 49))
			const height = active ? 40 : subtitle ? 46 : 34
			let slot = placeLabel(frame, dot, width, height, occupied, active && number ? 22 : active || number ? 16 : 12)
			// 选中点在紧凑地图视口中决不丢弃：逐步收缩间距并允许紧贴目标点两侧/上方展示。
			if (!slot && active) {
				slot = placeLabel(frame, dot, width, height, [{ x: 0, y: 0, width: frame.width, height: inset }], 10)
				if (!slot) {
					const clampedX = Math.max(8, Math.min(frame.width - width - 8, x - width / 2))
					const aboveY = y - height - 10
					const belowY = y + 10
					const clampedY = aboveY >= inset + 4
						? aboveY
						: Math.max(inset + 4, Math.min(frame.height - height - 10, belowY))
					const rect = { x: clampedX, y: clampedY, width, height }
					slot = { rect, length: 0, angle: 0 }
				}
			}
			if (!slot) continue
			const offset = x - slot.rect.x
			const pointer = active && slot.rect.y + height < y && offset > 16 && offset < width - 16
			occupied.push(slot.rect)
			names.add(spot.place.name)
			if (rich) richCount++
			labels.push({
				...dot, ...slot, ...category, title, subtitle, rich, pointer, offset,
				highlight: spot.tag === 'red'
			})
			break
		}
	}
	return { labels, dots }
}

// 小程序只用屏幕距离做避让。圆点、序号和地名都由同一个原生 marker 定位。
type MapPin = {
	id: number; point: Point; name: string; color: string
	number?: string; group?: boolean; active?: boolean
	icon?: ReturnType<typeof symbol>['icon']
}

export function mapMarkers(frame: Frame, pins: MapPin[], inset?: number) {
	const occupied = inset === undefined ? [
		{ x:frame.width-65, y:0, width:65, height:58 },
		{ x:0, y:0, width:136, height:54 }
	] : exclusions(frame,inset)
	const positions = pins.map(pin => screenPoint(frame,pin.point))
	for (const [i,p] of positions.entries()) {
		if (!pins[i].number && !pins[i].active) continue
		const radius = pins[i].active ? 30 : 17
		occupied.push({ x:p.x-radius, y:p.y-radius, width:2*radius, height:2*radius })
	}
	const shownNames = new Set<string>()
	const labelLimit = Math.max(3, Math.round(frame.width * (frame.height - (inset ?? 0)) / (frame.zoom < 12 ? 22500 : 15000)))
	return pins.flatMap(({id,point,name,color,number,active,group,icon},i) => {
		const { x,y } = positions[i]
		const fixed = !!number || !!active
		const radius = (spacing(frame) - 5) / 2
		const dot = { x:x-radius, y:y-radius, width:radius*2, height:radius*2 }
		const badge = { x:x-14, y:y-14, width:28, height:28 }
		if (!fixed && occupied.some(box => overlaps(box,dot))) return []
		const title = shorten(name,active || frame.zoom >= 15 ? 14 : 10)
		const width = textWidth(title,active ? 14 : 13) + 24
		const rect = { x:x-width/2, y:y-58, width, height:35 }
		const show = !!title && (active || ((fixed || (!shownNames.has(title) && shownNames.size < labelLimit)) &&
			rect.x >= 3 && rect.x+width <= frame.width-3 &&
			rect.y >= 3 && rect.y+rect.height < frame.height &&
			!occupied.some(box => overlaps(box,rect) || (!fixed && overlaps(box,badge)))))
		if (!fixed) occupied.push(show ? badge : dot)
		if (show) {
			occupied.push(rect)
			shownNames.add(title)
		}

		// 原生 label 的行高因平台而异，只用它显示序号。普通点使用正方形图标，留透明点击边距。
		const size = number ? 36 : active ? 40 : show ? 32 : 20
		const image = number ? 'anchor' : show && icon ? 'pin-' + icon : 'pin-dot'
		return {
			id, latitude:point.latitude, longitude:point.longitude,
			iconPath:'/subpackages/travel/static/' + image + '.png', width:size, height:size,
			anchor:{ x:.5, y:.5 }, zIndex:active ? 100 : number ? 10 : show ? 5 : 1,
			...(number ? { label:{
				content:number, color:group ? color : '#ffffff',
				bgColor:group ? '#ffffff' : color, borderColor:group ? color : '#ffffff',
				borderRadius:18, borderWidth:2, padding:6,
				fontSize:14, anchorX:0, anchorY:-16, textAlign:'center'
			} } : {}),
			...(show ? { callout:{
				content:title, display:'ALWAYS', fontSize:active ? 14 : 13, padding:7, borderRadius:16,
				borderWidth:1, borderColor:active ? '#ffffff' : '#d9e2eb',
				bgColor:active ? color : '#ffffff', color:active ? '#ffffff' : '#14273f'
			} } : {})
		}
	})
}

export function placeMarkers(frame: Frame, spots: Spot[], selected: number, inset: number, chosen: number[], accent: string) {
	const pins = prioritized(frame,spots,selected,inset,chosen).map(({spot,number,active}) => ({
		id:spot.id, point:spot.place, name:spot.place.name, active,
		number:number?.toString(), color:accent, icon:symbol(spot).icon
	}))
	return mapMarkers(frame,pins,inset)
}
