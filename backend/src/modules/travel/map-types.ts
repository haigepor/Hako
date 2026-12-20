export type MapPoint = { latitude: number; longitude: number }
export type AtlasSpot = {
	id: number
	place: { name: string; latitude: number; longitude: number; address: string }
	layers: string[]
	tips: string[]
	tag?: string
	heat?: number
	hasPhoto?: boolean
}
export type Atlas = {
	layers: { id: string; name: string }[]
	spots: AtlasSpot[]
	days: number[][]
	route: number[]
}
export type MapStats = { views: number; likes: number; collects: number }
export type MapKind = 'playMap' | 'myPlayMap'
export type MapOrigin = 'official' | 'user'
export type MapCatalogSummary = {
	id: string
	cityId: string
	city: string
	title: string
	center: MapPoint
	count: number
	coverUrl: string
	summary: string
	category: string
	tags: string[]
	kind: MapKind
	origin: MapOrigin
	layerCount: number
	durationDays: number
	featured: boolean
	stats: MapStats
	updatedAt: string
}
export type OfficialMapSummary = MapCatalogSummary & { kind: 'playMap'; origin: 'official' }
