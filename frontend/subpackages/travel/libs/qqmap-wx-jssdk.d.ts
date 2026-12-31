export interface QQMapLatLng {
	lat: number
	lng: number
}

export interface QQMapLocation {
	latitude: number
	longitude: number
}

export interface QQMapCallbacks<TData = unknown, TExtra = unknown> {
	success?: (res: TData, extra?: TExtra) => void
	fail?: (error: { status?: number; message?: string; errMsg?: string }) => void
	complete?: (res: unknown) => void
}

export interface QQMapPoiItem {
	id?: string
	title: string
	address?: string
	category?: string
	tel?: string
	_distance?: number
	location?: QQMapLatLng
	ad_info?: {
		adcode?: number | string
		province?: string
		city?: string
		district?: string
	}
	city?: string
	district?: string
	province?: string
}

export interface QQMapSearchOptions extends QQMapCallbacks<{ status: number; message: string; count?: number; data?: QQMapPoiItem[] }> {
	keyword: string
	location: QQMapLocation | string
	region?: string
	rectangle?: string
	distance?: string | number
	auto_extend?: 0 | 1
	orderby?: string
	page_size?: number
	page_index?: number
	address_format?: 'short'
	filter?: string
	sig?: string
}

export interface QQMapSuggestionOptions extends QQMapCallbacks<{ status: number; message: string; count?: number; data?: QQMapPoiItem[] }> {
	keyword: string
	region?: string
	region_fix?: 0 | 1
	location?: QQMapLocation | string
	policy?: 0 | 1 | 10 | 11
	page_size?: number
	page_index?: number
	get_subpois?: 0 | 1
	address_format?: 'short'
	filter?: string
	sig?: string
}

export interface QQMapReverseGeocodeResult {
	address: string
	location?: QQMapLatLng
	formatted_addresses?: {
		recommend?: string
		rough?: string
	}
	address_component?: {
		nation?: string
		province?: string
		city?: string
		district?: string
		street?: string
		street_number?: string
	}
	ad_info?: {
		adcode?: string | number
		city?: string
		district?: string
		province?: string
	}
	pois?: QQMapPoiItem[]
}

export interface QQMapReverseGeocodeOptions extends QQMapCallbacks<{ status: number; message: string; result?: QQMapReverseGeocodeResult }> {
	location: QQMapLocation | string
	coord_type?: number
	get_poi?: 0 | 1
	poi_options?: string
	sig?: string
}

export interface QQMapTransitStep {
	mode?: 'WALKING' | 'TRANSIT' | string
	distance?: number
	duration?: number
	polyline?: number[]
	lines?: Array<{
		title?: string
		vehicle?: string
		polyline?: number[]
		geton?: { title?: string }
		getoff?: { title?: string }
	}>
}

export interface QQMapDirectionRoute {
	mode?: string
	distance: number
	duration: number
	polyline?: number[]
	steps?: QQMapTransitStep[]
}

export interface QQMapDirectionOptions extends QQMapCallbacks<{
	status: number
	message: string
	result?: { routes?: QQMapDirectionRoute[] }
}> {
	mode?: 'driving' | 'walking' | 'bicycling' | 'transit'
	from: QQMapLocation | string
	to: QQMapLocation | string
	waypoints?: string
	policy?: string
	departure_time?: number
	sig?: string
}

export interface QQMapDistanceOptions extends QQMapCallbacks<{
	status: number
	message: string
	result?: { elements?: Array<{ distance: number; duration?: number }> }
}> {
	mode?: 'driving' | 'walking' | 'straight'
	from: QQMapLocation | string
	to: QQMapLocation[] | string
	sig?: string
}

declare class QQMapWX {
	key: string
	constructor(options: { key: string })
	search(options: QQMapSearchOptions): void
	getSuggestion(options: QQMapSuggestionOptions): void
	reverseGeocoder(options: QQMapReverseGeocodeOptions): void
	geocoder(options: QQMapCallbacks & { address: string; region?: string; sig?: string }): void
	getCityList(options: QQMapCallbacks & { sig?: string }): void
	getDistrictByCityId(options: QQMapCallbacks & { id: string; sig?: string }): void
	calculateDistance(options: QQMapDistanceOptions): void
	direction(options: QQMapDirectionOptions): void
}

export default QQMapWX
