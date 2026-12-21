<template>
	<view class="life travel" :class="{ explorer: exploring }" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view v-if="!exploring || !atlas || !summary" class="travel-header"><hako-header :title="heading" :raised="scrolled" intercept @back="goBack" /></view>
		<view :class="{ locked: !agreed, viewport: exploring }" :aria-hidden="!agreed">
			<journey v-if="trip" :key="journeyKey" :space-id="spaceId" :trip="trip" :board="board"
				:wishes="wishes" :first="day" @wish="wish"
				@saved="updated" @reload="reload" @removed="removed" @share-trip="showShare" @browse="browseMaps" />
			<template v-else-if="exploring">
				<city-atlas v-if="atlas && summary" :summary="summary" :key="spaceId+mapId" :atlas="atlas" :initial="entry" :spot-id="spotId" :board="board"
					:busy="busy" :failed="failed" :scrolled="scrolled" @back="goBack" @wish="wish" @plan="planAtlas" @refresh="reload" />
				<view v-else class="map-status center"><button hover-class="none" v-if="mapError" class="pill soft" @click="loadAtlas">地图加载失败，重新加载</button><text v-else>正在加载地图…</text></view>
			</template>
			<view v-else class="body">
				<view v-if="tab !== 'trips'" class="row search">
					<button hover-class="none" v-if="!personal" class="row strong touch city" @click="sheet = 'city'">
						<text class="ellipsis">{{ findingCity ? '定位中' : destination.name }}</text><hako-icon name="down" :size="14" />
					</button>
					<view class="row grow query">
						<hako-icon name="search" :size="17" color="#687381" />
						<input class="grow" v-model="search" maxlength="40" confirm-type="search" :placeholder="personal ? '搜索我们想去的地点' : tab === 'map' ? '搜索地图、地点或路线' : '美食、景点、攻略'" />
						<button hover-class="none" v-if="search" class="center clear" aria-label="清空搜索" @click="search = ''"><hako-icon name="x" :size="16" /></button>
					</view>
					<button hover-class="none" v-if="tab === 'discover' && !search" class="center touch saved-notes" aria-label="我的收藏" @click="openCollections">
						<hako-icon name="bookmark" :color="theme.accent" :size="18" /><text>我的收藏</text>
					</button>
				</view>
				<button hover-class="none" v-if="failed" class="field" @click="reload">同步失败，点此重试</button>
				<template v-if="tab === 'discover' && latest && !search.trim()">
					<button hover-class="none" class="banner" @click="openTrip(latest)">
						<image :src="artwork + 'travel/walk.jpg'" mode="aspectFill" />
						<view class="shade between">
							<view class="grow">
								<view class="headline ellipsis">{{ latest.title }}</view>
								<view class="row banner-info">
									<hako-icon name="calendar" :size="15" color="#fff" />
									{{ bannerDate }}
								</view>
							</view>
							<view class="row glass">继续规划 <hako-icon name="next" :size="13" /></view>
						</view>
					</button>
				</template>
				<template v-if="tab === 'map'">
					<view class="map-switch" :class="{ personal }">
						<view class="map-slider" />
						<button hover-class="none" class="grow center" :aria-selected="!personal" :class="{ active: !personal }" @click="personal = false; search = ''">
							<hako-icon name="map" :size="16" :color="personal ? '#52525b' : theme.accent" />精选地图
						</button>
						<button hover-class="none" class="grow center" :aria-selected="personal" :class="{ active: personal }" @click="personal = true; search = ''">
							<hako-icon name="heart" :size="16" :color="personal ? theme.accent : '#52525b'" />想去地图
							<text v-if="wishes.length" class="switch-count">{{ wishes.length }}</text>
						</button>
					</view>
					<template v-if="personal">
						<travel-map :days="[wishDay]" independent picking :fallback-center="cityPoint" :draft-pin="sheet === 'place' && custom && point ? point : null" @select="details" @pick="pin" />
						<!-- #ifndef H5 -->
						<view class="between pick-bar">
							<view class="row pick-tip grow">
								<hako-icon name="pin" :size="16" :color="theme.accent" />
								<text class="hint ellipsis">轻点地图任意位置标点，或直接搜索</text>
							</view>
							<button hover-class="none" class="chip blue pick-btn" @click="choose(picked, wishFocus || cityPoint)">微信选点</button>
						</view>
						<!-- #endif -->
						<button v-if="!spaceId && !space.demo" hover-class="none" class="between pair-tip" @click="account(auth.signedIn ? 'space' : 'login')">
							<view class="grow">
								<view class="strong">{{ auth.signedIn ? '配对双人空间，共享想去清单' : '登录并配对，同步双人想去地图' }}</view>
								<view class="hint">两人标记的地点会实时呈现在同一张地图上</view>
							</view>
							<text class="accent">{{ auth.signedIn ? '去配对' : '去登录' }} ›</text>
						</button>
						<view class="section between">想去清单<button hover-class="none" class="chip blue" @click="both = !both">{{ both ? '显示全部' : '两人都想去' }}</button></view>
						<travel-prompt v-if="!wishDay.stops.length && !syncing && !failed" :image="both ? 'hearts' : 'folded-map'"
							:title="search ? '没有找到这个地点' : both ? '还没有共同想去的地方' : '第一站想去哪儿？'"
							:action="both || search ? '查看全部想去地点' : '去精选地图挑一站'" @press="browseWishes" />
						<view v-for="(s,i) in wishDay.stops" :key="placeKey(s.place)" class="row wish-card">
							<view class="center wish-num" :style="{ backgroundColor: theme.accent + '14', color: theme.accent }">{{ i+1 }}</view>
							<button hover-class="none" class="grow wish-copy" @click="details(s.place)">
								<view class="strong ellipsis">{{ s.place.name }}</view>
								<view class="hint">{{ intent(s.place) }}</view>
							</button>
							<button hover-class="none" class="chip blue wish-add" @click="insert(s)">加入行程</button>
						</view>
						<spot-notes v-if="wishFocus" :near="wishFocus" topic="攻略" />
					</template>
				</template>
				<hako-skeleton v-if="findingCity" layout="grid" label="正在匹配附近城市" />
				<city-feed ref="cityFeed" v-else-if="agreed && !personal && tab !== 'trips'" :key="destination.id + tab"
					:city="destination" :maps="tab === 'map'" :search="search.trim()"
					:bottom="bottom" :has-trip="!!latest" @browse="browseSearch" @reset="search = ''" @cities="sheet = 'city'" />
				<template v-if="tab === 'trips'">
					<view v-if="trips.length" class="between trip-heading">
						<view class="row"><text class="headline">全部行程</text><button hover-class="none" class="center touch refresh" aria-label="刷新行程" :disabled="syncing" @click="refreshTrips"><hako-icon name="retry" :size="17" color="#71717a" /></button></view>
						<button hover-class="none" class="pill create" @click="apply()"><hako-icon name="add" color="#fff" :size="17" />新建行程</button>
					</view>
					<button v-for="item in tripCards" :key="item.trip.id" class="trip" hover-class="none" @click="openTrip(item.trip)">
						<view class="row trip-lead">
							<image class="thumb" :src="art('suitcase')" mode="aspectFill" />
							<view class="grow">
								<view class="row"><text class="strong grow ellipsis">{{ item.trip.title }}</text>
									<view class="row audience" :class="{ paired:item.trip.spaceId }">
										<hako-icon :name="item.trip.spaceId ? 'users' : 'lock'" :size="13" :color="item.trip.spaceId ? theme.accent : '#71717a'" />
										{{ item.trip.spaceId ? '双人' : '个人' }}
									</view>
								</view>
								<view class="row hint"><hako-icon name="calendar" :size="14" color="#71717a" />{{ item.dates }}</view>
							</view>
							<hako-icon name="next" :size="17" color="#90909b" />
						</view>
						<view class="row itinerary-summary">
							<text class="accent">{{ item.trip.days.length }} 天 · {{ item.count }} 站</text>
							<text class="grow ellipsis">{{ item.preview || '添加第一站' }}</text>
						</view>
					</button>
					<button hover-class="none" v-if="space.failed" class="field" @click="space.refresh()">双人空间加载失败，点此重试</button>
					<hako-skeleton v-if="!trips.length && (auth.busy || syncing)" layout="dish" label="正在同步行程" />
					<view v-else-if="!trips.length && !failed" class="first-trip">
						<view class="trip-scene">
							<image :src="art('sun')" aria-hidden="true" mode="aspectFill" />
							<view class="headline">下一次，去哪里？</view>
						</view>
						<view class="hint">{{ spaceId ? '先自己规划，或和另一半一起编辑双人行程。' : '个人行程仅自己可见，配对后可以选择分享。' }}</view>
						<button class="pill" hover-class="none" @click="apply()"><hako-icon name="add" color="#fff" :size="19" />{{ auth.signedIn ? '新建行程' : '登录后新建行程' }}</button>
					</view>
					<view class="trip-links">
						<button hover-class="none" class="row" @click="change('map')">
							<view class="center thumb" :style="{backgroundColor:theme.accent+'13'}"><hako-icon name="map" :color="theme.accent" :size="23" /></view>
							<view class="grow"><view class="strong">浏览精选地图</view><view class="hint">从城市地图里挑选地点</view></view>
							<hako-icon name="next" :size="17" color="#748298" />
						</button>
						<button hover-class="none" v-if="spaceId" class="row" @click="change('map'); personal = true">
							<view class="center thumb wishes"><hako-icon name="heart" color="#df4872" :size="23" /></view>
							<view class="grow"><view class="strong">双人想去清单</view><view class="hint">{{ wishes.length ? '已收藏 ' + wishes.length + ' 个地点' : '没定日期，也可以先收藏' }}</view></view>
							<hako-icon name="next" :size="17" color="#748298" />
						</button>
						<button hover-class="none" v-else-if="auth.signedIn" class="row" @click="account('space')">
							<view class="center thumb wishes"><hako-icon name="users" color="#df4872" :size="23" /></view>
							<view class="grow"><view class="strong">关联双人空间</view><view class="hint">不会自动分享个人行程</view></view>
							<hako-icon name="next" :size="17" color="#748298" />
						</button>
					</view>
				</template>
				<button hover-class="none" class="hint touch notice" @click="sheet = 'terms'">使用说明与隐私提示</button>
			</view>
			<hako-journey-nav v-if="!exploring && !trip && !sheet" :active="tab" @change="change" />
		</view>

		<destination-sheet v-if="sheet === 'city'" :current="destination.id" :locating="locating" :denied="denied"
			:location-hint="locationHint" @locate="locate(true)" @close="close" @select="selectCity" />
		<hako-sheet v-if="!agreed || sheet === 'terms'" title="旅行使用说明" @close="agreed ? close() : back()">
			<view class="terms">
				<!-- #ifdef MP-WEIXIN -->
				<view class="row"><hako-icon name="pin" :color="theme.accent" /><text class="grow">允许模糊定位后，在本机匹配附近城市。也可以拒绝定位，点左上角手动选城市。</text></view>
				<!-- #endif -->
				<view class="row"><hako-icon name="map" :color="theme.accent" /><text class="grow">城市地图和旅行笔记来自第三方。地图连线不能替代导航。开放时间、票务、交通和安全提示以官方信息及现场为准。</text></view>
				<view class="row"><hako-icon name="lock" :color="theme.accent" /><text class="grow">公开评论对所有人可见。个人行程、地图草稿和备注仅自己可见，游客的草稿和备注仅存本机。双人想去清单、双人行程和带入其中的备注与另一半共享。确认查询驾车路线后，途经点坐标会发给腾讯位置服务。</text></view>
				<view class="row"><hako-icon name="star" :color="theme.accent" /><text class="grow">选择 AI 推荐时，模型只会收到站点间距离和顺序约束。结果可能有误，请核对后采用。</text></view>
			</view>
			<button hover-class="none" v-if="agreed" class="pill" @click="close">知道了</button>
			<button hover-class="none" v-else class="pill" @click="acceptTravelNotice">同意并继续</button>
			<button hover-class="none" v-if="!agreed" class="full center touch hint" @click="back">不同意，返回</button>
		</hako-sheet>
		<hako-sheet v-if="sheet === 'place' && point" :title="custom ? '标记新地点' : '地点详情'" @close="close">
			<view class="place-sheet">
				<view class="row field place-input-row">
					<hako-icon name="pin" :size="18" :color="theme.accent" />
					<input class="grow" v-model="point.name" maxlength="80" placeholder="给这个地点起个名字" :disabled="!custom" />
				</view>
				<view class="between place-meta">
					<text class="hint grow ellipsis">{{ point.address && point.address !== '地图选点' ? point.address : '坐标 ' + point.latitude.toFixed(4) + ', ' + point.longitude.toFixed(4) }}</text>
					<button hover-class="none" class="row touch small accent" @click="openLocation(point)">
						<hako-icon name="map" :size="15" :color="theme.accent" />查看位置
					</button>
				</view>
				<view class="place-status">{{ intent(point) }}</view>
				<view class="row place-actions">
					<button hover-class="none" class="pill soft grow" :disabled="busy || !point.name.trim()" @click="wish(point)">{{ hasWish(point) ? '取消想去' : '我想去' }}</button>
					<button hover-class="none" class="pill grow" :disabled="busy || !point.name.trim()" @click="insert(stop(point))">加入行程</button>
				</view>
			</view>
		</hako-sheet>
		<hako-sheet v-if="sheet === 'share-trip' && trip && spaceId" title="分享给另一半" @close="close">
			<view class="row share-summary">
				<view class="center thumb" :style="{ backgroundColor:theme.accent+'15' }"><hako-icon name="case" :color="theme.accent" /></view>
				<view class="grow"><view class="strong">{{ trip.title }}</view><view class="hint">{{ period(trip.startDate,trip.days.length) }}</view></view>
			</view>
			<view class="prose">将日期、起点、站点、预约和备注分享给{{ space.pair?.settings.partnerAlias || space.pair?.partner.nickname || '另一半' }}。你们都能编辑或删除双人副本。</view>
			<view class="row hint"><hako-icon name="lock" :size="16" />个人原件仍仅自己可见，两份行程独立修改。</view>
			<button hover-class="none" class="pill submit-trip confirm-share" :disabled="busy" @click="copyTrip"><hako-icon name="users" color="#fff" />创建双人副本</button>
		</hako-sheet>
		<hako-sheet v-if="sheet === 'apply'" :title="pending.length ? '加入行程' : '新建行程'" @close="close">
			<template v-if="pending.length && trips.length">
				<picker :range="targets" :value="target" @change="target = Number($event.detail.value); startDay = 0">
					<view class="field"><text class="grow ellipsis">{{ targets[target] }}</text><hako-icon name="down" :size="16" /></view>
				</picker>
				<picker v-if="existing" :range="dayNames" :value="startDay" @change="startDay = Number($event.detail.value)">
					<view class="field">从第 {{ startDay+1 }} 天追加<hako-icon name="down" :size="16" /></view>
				</picker>
			</template>
			<template v-if="!existing">
				<view v-if="spaceId" class="row segment audience-picker">
					<button hover-class="none" class="center grow" :aria-pressed="!createShared" :class="{raised:!createShared}" @click="createShared=false"><hako-icon name="lock" :size="16" :color="!createShared ? theme.accent : '#71717a'" />个人行程</button>
					<button hover-class="none" class="center grow" :aria-pressed="createShared" :class="{raised:createShared}" @click="createShared=true"><hako-icon name="users" :size="16" :color="createShared ? theme.accent : '#71717a'" />双人行程</button>
				</view>
				<view class="row field"><hako-icon name="edit" :size="18" color="#71717a" /><input class="grow trip-name" v-model="title" maxlength="48" placeholder="行程名称" /></view>
				<view class="row schedule">
					<picker class="grow" mode="date" :value="startDate" @change="startDate = String($event.detail.value)">
						<view class="row field"><hako-icon name="calendar" :size="18" :color="theme.accent" /><view class="grow"><view class="hint">出发日期</view>{{ startDate }}</view><hako-icon name="down" :size="14" /></view>
					</picker>
					<view class="field length">
						<text class="hint">天数</text>
						<view class="row day-stepper">
							<button hover-class="none" class="center step-btn" aria-label="减少一天" :disabled="Number(count) <= Math.max(1, pending.length)" @click="stepCount(-1)"><hako-icon name="minus" :size="14" :color="theme.accent" /></button>
							<input class="days" type="number" maxlength="2" v-model="count" />
							<button hover-class="none" class="center step-btn" aria-label="增加一天" :disabled="Number(count) >= 30" @click="stepCount(1)"><hako-icon name="add" :size="14" :color="theme.accent" /></button>
						</view>
					</view>
				</view>
			</template>
			<scroll-view v-if="pending.length" scroll-y class="preview">
				<view v-for="(names,i) in previewDays" :key="i" class="row preview-day">
					<text class="accent strong">第 {{ startDay+i+1 }} 天</text><text class="grow">{{ names }}</text>
				</view>
			</scroll-view>
			<view class="row hint shared-notice">
				<hako-icon :name="toSpace ? 'users' : 'lock'" :size="16" color="#71717a" />
				<text class="grow">{{ toSpace ? (includesNotes ? '站点备注和预约也会与另一半共享' : '你和另一半都能查看和编辑') : '仅自己可见，配对后也不会自动分享' }}</text>
			</view>
			<view v-if="existing" class="hint">保留已有地点，按需延长行程。{{ toSpace ? '保存后需重新设置提醒。' : '' }}</view>
			<button hover-class="none" class="pill submit-trip" :disabled="busy" @click="submit">{{ existing ? '确认追加' : toSpace ? '创建双人行程' : '创建个人行程' }}</button>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import { computed, ref, watch } from 'vue'
	import { onLoad, onShow, onHide, onUnload, onReachBottom, onPageScroll } from '@dcloudio/uni-app'
	import HakoJourneyNav from '@/components/hako-journey-nav/hako-journey-nav.vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { useSpace } from '@/stores/space'
	import { useAuthStore } from '@/stores/auth'
	import { useTheme } from '@/composables/useTheme'
	import { account, back } from '@/utils/navigation'
	import { ApiError } from '@/api/request'
	import { travel, personalTrips, shareTrip, type Board, type Day, type Place, type Point, type Stop, type Trip } from './api'
	import { art, emptyDay, period, placeKey, stop, today } from './guide'
	import { choose, confirm, failure, openLocation, toast } from './actions'
	import { defaultCity, useAtlas } from './map-directory'
	import { acceptTravelNotice, travelNoticeAccepted as agreed } from './notice'
	import { cityCenter, nearbyCity, type Destination } from './discover'
	import CityFeed from './city-feed.vue'
	import DestinationSheet from './destination-sheet.vue'
	import CityAtlas from './city-atlas.vue'
	import Journey from './journey.vue'
	import SpotNotes from './spot-notes.vue'
	import TravelMap from './travel-map.vue'
	import TravelPrompt from './travel-prompt.vue'

	type Tab = 'discover' | 'map' | 'trips'
	const space = useSpace()
	const auth = useAuthStore()
	const { theme } = useTheme()
	const scrolled = ref(false)
	onPageScroll(({ scrollTop }) => { scrolled.value = scrollTop > 0 })
	const spaceId = computed(() => space.demo ? '' : space.pair?.id || '')
	const tab = ref<Tab>('discover')
	const sheet = ref('')
	const trip = ref<Trip>()
	const day = ref(0)
	const journeyKey = ref(0)
	const trips = ref<Trip[]>([])
	const tripCards = computed(()=>trips.value.map(trip=>{
		const stops = trip.days.flatMap(day=>day.stops)
		return {
			trip, count:stops.length, dates:period(trip.startDate,trip.days.length),
			preview:stops.slice(0,3).map(s=>s.place.name).join(' → ')
		}
	}))
	const latest = computed(() => trips.value[0])
	const bannerDate = computed(() => latest.value && period(latest.value.startDate,latest.value.days.length)
		.replace(/\d{4}-/g,'').replace(/-/g,'.'))
	const board = ref<Board>({ marks: [], comments: [], roadEnabled: false })
	const failed = ref(false)
	const cityFeed = ref<InstanceType<typeof CityFeed>>()
	const syncing = ref(false)
	const busy = ref(false)
	const point = ref<Place>()
	const custom = ref(false)
	const search = ref('')
	const entry = ref('')
	const spotId = ref(0)
	const exploring = computed(() => !!entry.value && !trip.value)
	const destination = ref<Destination>(defaultCity)
	const cityPoint = ref<Point>()
	watch(() => destination.value.id, async id => {
		const center = await cityCenter(id)
		if (destination.value.id === id) cityPoint.value = center
	}, { immediate: true })
	const locating = ref(false)
	const findingCity = computed(() => locating.value && !search.value && !personal.value && tab.value === 'discover')
	const denied = ref(false)
	const locationHint = ref('')
	let locationTicket = 0
	let attempted = false
	// #ifdef MP-WEIXIN
	declare const wx: {
		getFuzzyLocation(options: UniNamespace.GetFuzzyLocationOption): void
	}
	// #endif
	async function locate(manual: boolean) {
		// #ifdef MP-WEIXIN
		if (locating.value || !agreed.value) return
		attempted = true
		const ticket = ++locationTicket
		locating.value = true
		try {
			if (!wx.getFuzzyLocation) {
				locationHint.value = '当前微信版本不支持定位，请手选'
				return
			}
			if (manual && denied.value) {
				const setting = await uni.openSetting()
				if (ticket !== locationTicket || sheet.value !== 'city') return
				if ('scope.userFuzzyLocation' in setting.authSetting && setting.authSetting['scope.userFuzzyLocation'] === false) return
				denied.value = false
			}
			const point = await new Promise<{latitude: number; longitude: number}>((resolve, reject) => {
				const timer = setTimeout(() => reject(new Error('定位超时')), 12000)
				wx.getFuzzyLocation({ type: 'gcj02', success: resolve, fail: reject, complete: () => clearTimeout(timer) })
			})
			if (ticket !== locationTicket) return
			const city = await nearbyCity(point)
			if (ticket !== locationTicket) return
			locationHint.value = city ? '附近城市 · ' + city.name : '未匹配到附近城市，请手选'
			if (!city) return
			if (manual && sheet.value === 'city') selectCity(city)
			else if (!manual && !sheet.value && !search.value && tab.value === 'discover' && !personal.value && !trip.value) destination.value = city
		} catch (error) {
			if (ticket !== locationTicket) return
			const message = error && typeof error === 'object' && 'errMsg' in error ? String(error.errMsg) : ''
			denied.value = /auth deny|auth denied|authorize:fail|permission denied|user deny|user denied/i.test(message)
			locationHint.value = denied.value ? '未授权模糊定位' : '定位失败，可手选城市'
		} finally {
			if (ticket === locationTicket) locating.value = false
		}
		// #endif
	}
	const bottom = ref(0)
	const mapId = ref('')
	const mapCityId = ref(defaultCity.id)
	const { summary, atlas, mapTitle, mapError, loadAtlas } =
		useAtlas(computed(() => agreed.value && !!entry.value), mapCityId, mapId)
	onReachBottom(() => { bottom.value++ })
	const personal = ref(false), both = ref(false)
	const heading = computed(() => exploring.value ? mapTitle.value : trip.value ? '行程详情' :
		tab.value === 'discover' ? '旅行' : tab.value === 'map' ? '懒人地图' : '我的行程')
	const wishes = computed(() => {
		const items = new Map<string,Place>()
		for (const m of board.value.marks) if (m.place) items.set(m.target,m.place)
		return [...items.values()]
	})
	const wishDay = computed(() => ({
		...emptyDay(), stops: wishes.value.filter(p => p.name.includes(search.value.trim()) &&
			(!both.value || (hasWish(p) && hasWish(p,false)))).map(p => stop(p))
	}))
	const wishFocus = computed(()=>wishDay.value.stops.find(s=>point.value && placeKey(s.place)===placeKey(point.value))?.place || wishDay.value.stops[0]?.place)
	const requested = ref('')
	const directTrip = ref(false)
	let sequence = 0
	onLoad(q => {
		requested.value = q?.tripId || ''
		directTrip.value = !!requested.value
		if (requested.value) change('trips')
		else if (q?.tab === 'map' || q?.tab === 'trips') change(q.tab)
		if (q?.atlas) {
			entry.value = q.atlas
			mapId.value = q.mapId || '105'
			mapCityId.value = q.cityId || (mapId.value === '105' ? defaultCity.id : '')
			spotId.value = Number(q.spot) || 0
		}
	})
	function autoLocate() {
		if (attempted || !agreed.value || tab.value !== 'discover' || exploring.value || personal.value || trip.value) return
		void locate(false)
	}
	watch([agreed, tab, exploring, personal, trip], autoLocate, { flush: 'pre' })
	let refreshTimer: ReturnType<typeof setInterval> | undefined
	function stopRefresh() {
		clearInterval(refreshTimer)
		refreshTimer = undefined
	}
	onShow(() => {
		autoLocate()
		if (!sheet.value) void refreshTrips()
		stopRefresh()
		refreshTimer = setInterval(async () => {
			const id = spaceId.value
			if (!id || !agreed.value || (!exploring.value && !personal.value) || trip.value || sheet.value || busy.value || syncing.value) return
			const ticket = ++sequence
			try {
				const state = await travel(id).board()
				if (ticket === sequence) board.value = state
			} catch (error) {
				if (ticket === sequence && error instanceof ApiError && error.status === 404) space.update(null)
			}
		},15000)
	})
	onHide(stopRefresh)
	onUnload(() => { locationTicket++; stopRefresh() })
	const userId = computed(() => auth.user?.userId)
	watch([spaceId,userId,agreed], ([id,user],[previous,oldUser]) => {
		if (id !== previous || user !== oldUser) {
			if (user !== oldUser || trip.value?.spaceId) trip.value = undefined
			if (trip.value) trip.value.sharedId = null
			trips.value = user !== oldUser ? [] : trips.value.filter(t=>!t.spaceId).map(t=>({...t,sharedId:null}))
			board.value = { marks: [], comments: [], roadEnabled: false }
			sheet.value = ''
		}
		void reload()
	}, { flush:'sync' })
	async function refreshTrips() {
		const ticket = sequence
		await space.refresh()
		if (ticket === sequence && !trip.value && !sheet.value) await reload()
	}
	async function reload() {
		const ticket = ++sequence
		const id = spaceId.value
		syncing.value = auth.signedIn && agreed.value
		if (!syncing.value) { failed.value = false; return }
		try {
			const [mine,pair] = await Promise.allSettled([
				personalTrips(),
				id ? Promise.all([travel(id).trips(),travel(id).board()]) : Promise.resolve(null)
			])
			if (ticket !== sequence) return
			if (pair.status === 'rejected' && pair.reason instanceof ApiError && pair.reason.code === 'couple_not_found') {
				space.update(null)
				return
			}
			failed.value = mine.status === 'rejected' || pair.status === 'rejected'
			const own = mine.status === 'fulfilled' ? mine.value.items : trips.value.filter(t=>!t.spaceId)
			const shared = pair.status === 'fulfilled' ? pair.value?.[0] || [] : trips.value.filter(t=>t.spaceId)
			const items = [...own,...shared].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))
			trips.value = items
			if (pair.status === 'fulfilled' && pair.value) board.value = pair.value[1]
			else if (mine.status === 'fulfilled') board.value.roadEnabled = mine.value.roadEnabled
			if (mine.status === 'rejected') failure(mine.reason)
			else if (pair.status === 'rejected') failure(pair.reason)
			const key = requested.value || trip.value?.id
			if (key) {
				const current = items.find(t => t.id === key)
				if (!current && (failed.value || space.pair === undefined || space.failed)) return
				requested.value = ''
				trip.value = current
				day.value = current ? Math.min(day.value,current.days.length-1) : 0
				journeyKey.value++
				if (!trip.value) toast('行程已不存在')
			}
		} finally {
			if (ticket === sequence) syncing.value = false
		}
	}
	function close() { sheet.value = '' }
	function top() { uni.pageScrollTo({ scrollTop: 0, duration: 0 }) }
	function change(next: Tab) {
		tab.value = next
		search.value = ''
		personal.value = false
		top()
	}
	function selectCity(item: Destination) {
		attempted = true
		locationTicket++
		locating.value = false
		destination.value = item
		change(tab.value)
		close()
	}
	function browseSearch() {
		const term = search.value
		change('map')
		search.value = term
	}
	function browseWishes() {
		if (!both.value && !search.value) return change('map')
		search.value = ''
		both.value = false
	}
	function browseMaps() {
		trip.value = undefined
		directTrip.value = false
		entry.value = ''
		change('map')
	}
	function goBack() {
		if (sheet.value) close()
		else if (trip.value) {
			if (directTrip.value) return back()
			trip.value = undefined
		} else if (search.value.trim()) search.value = ''
		else return back()
		top()
	}
	function openCollections() {
		const url = '/subpackages/travel/collections'
		if (getCurrentPages().length >= 9) uni.redirectTo({ url })
		else uni.navigateTo({ url })
	}
	function openTrip(t: Trip, first = 0) {
		trip.value = t
		day.value = first
		close()
		journeyKey.value++
		top()
	}
	function updated(t: Trip) {
		const previous = trips.value.find(item => item.id === t.id)
		const saved = { ...t,sharedId:previous?.sharedId ?? t.sharedId }
		trips.value = [saved,...trips.value.filter(item => item.id !== t.id)]
		trip.value = saved
		return saved
	}
	function removed() {
		const id = trip.value?.id
		trips.value = trips.value.filter(t => t.id !== id)
		for (const t of trips.value) if (t.sharedId === id) t.sharedId = null
		trip.value = undefined
		change('trips')
	}
	function showShare(source:Trip) {
		const copy = trips.value.find(t=>t.id === source.sharedId && t.spaceId === spaceId.value)
		if (copy) return openTrip(copy)
		sheet.value = 'share-trip'
	}
	function copyTrip() {
		const source = trip.value, id = spaceId.value
		if (!id || !source || source.spaceId) return
		write(async () => {
			const copy = await shareTrip(id,source)
			if (id !== spaceId.value || trip.value?.id !== source.id) return
			source.sharedId = copy.id
			openTrip(updated(copy))
		})
	}
	function connected() {
		if (spaceId.value) return true
		if (space.demo) toast('预览模式不保存，登录配对后使用')
		else account(space.signedIn ? 'space' : 'login')
		return false
	}
	async function write(action: (api: ReturnType<typeof travel>) => Promise<void>, scope:string|null = spaceId.value) {
		if (busy.value || (scope === null ? !auth.signedIn : !connected())) return
		busy.value = true
		sequence++
		syncing.value = false
		try { await action(travel(scope)) }
		catch (e) {
			if (e instanceof ApiError && e.code === 'couple_not_found' && scope === spaceId.value) space.update(null)
			if (e instanceof ApiError && e.code === 'trip_changed') {
				if (await confirm('行程有变化','先刷新核对，再继续操作。','刷新')) { close(); await reload() }
			} else failure(e)
		} finally { busy.value = false }
	}
	function hasWish(place: Place, mine = true) {
		const key = placeKey(place)
		return board.value.marks.some(m => m.mine === mine && m.kind === 'wish' && m.target === key)
	}
	function intent(p: Place) {
		const mine = hasWish(p), other = hasWish(p,false)
		return other ? mine ? '两人都想去' : '另一半想去' : mine ? '我想去' : '还未加入想去清单'
	}
	function details(p: Place) {
		point.value = { ...p }
		custom.value = false
		sheet.value = 'place'
	}
	function picked(p: Place) {
		point.value = { ...p }
		custom.value = true
		sheet.value = 'place'
	}
	function pin(p: Point & { name?: string }) {
		details({ latitude: p.latitude, longitude: p.longitude, name: p.name?.trim() || '', address: p.name ? '' : '地图选点' })
		custom.value = true
	}
	function wish(p: Place) {
		if (!p.name.trim()) return toast('请填写地点名称')
		const place = { ...p, name:p.name.trim() }
		const id = spaceId.value
		const active = !hasWish(place)
		write(async api => {
			await api.mark({ kind:'wish', place }, active)
			const state = await api.board()
			if (spaceId.value !== id) return
			board.value = state
			close()
			toast(active ? '已加入想去清单' : '已取消想去')
		})
	}

	const pending = ref<Day[]>([])
	const count = ref('1'), title = ref(''), startDate = ref(today())
	const startDay = ref(0), target = ref(0)
	const createShared = ref(false)
	const targets = computed(() => ['新建行程',...trips.value.map(t => (t.spaceId ? '双人 · ' : '个人 · ') + t.title + ' · ' + t.startDate)])
	const existing = computed(() => trips.value[target.value - 1])
	const toSpace = computed(() => {
		if (existing.value) return existing.value.spaceId
		return createShared.value && spaceId.value ? spaceId.value : null
	})
	const dayNames = computed(() => existing.value?.days.map((_,i) => '第 ' + (i+1) + ' 天') || [])
	const includesNotes = computed(() => pending.value.some(d=>d.stops.some(s=>s.note || s.at)))
	const previewDays = computed(() => pending.value.map(d=>d.stops.map(s=>s.place.name).join(' → ') || '待安排'))
	function insert(s: Stop) {
		const name = s.place.name.trim()
		if (!name) return toast('请填写地点名称')
		apply([{ ...emptyDay(), stops: [{ ...s, place: { ...s.place, name } }] }])
	}
	function apply(plan: Day[] = []) {
		if (space.demo) return toast('预览模式不保存，登录后使用')
		if (!auth.signedIn) return account('login','resume=1')
		pending.value = plan
		createShared.value = !!spaceId.value
		target.value = 0
		startDay.value = 0
		count.value = String(plan.length || 1)
		const first = plan[0]?.stops[0]
		title.value = first ? first.place.name + '之旅' : ''
		startDate.value = today()
		sheet.value = 'apply'
	}
	function planAtlas(plan:Day[], name:string) {
		apply(plan)
		if (sheet.value === 'apply') title.value = name
	}
	function stepCount(delta: number) {
		const min = Math.max(1, pending.value.length)
		const current = Number.isFinite(Number(count.value)) ? Math.trunc(Number(count.value)) : min
		count.value = String(Math.max(min, Math.min(30, current + delta)))
	}
	function submit() {
		const t = existing.value
		const n = t ? Math.max(t.days.length,startDay.value + pending.value.length) : Number(count.value)
		if (!t && !title.value.trim()) return toast('请填写行程名称')
		if (!Number.isInteger(n) || n < 1 || n > 30 || n < pending.value.length) return toast('请选择能容纳路线的天数，最多 30 天')
		let added = 0
		let skipped = 0
		const days = Array.from({ length:n }, (_,i) => {
			const base = t?.days[i] || emptyDay()
			const incoming = pending.value[i-startDay.value]?.stops || []
			if (!incoming.length) return base
			const seen = new Set(base.stops.map(s => placeKey(s.place)))
			const unique: Stop[] = []
			for (const s of incoming) {
				const key = placeKey(s.place)
				if (seen.has(key)) { skipped++; continue }
				seen.add(key)
				unique.push(s)
				added++
			}
			return { ...base, stops: [...base.stops, ...unique] }
		})
		if (t && pending.value.length && !added) return toast('这些地点已在该天行程中')
		if (days.some(d => d.stops.length > 20)) return toast('每天最多 20 站，请换一天')
		const scope = toSpace.value, user = userId.value
		write(async api => {
			const saved = await api.save({ title:t?.title || title.value.trim(), startDate:t?.startDate || startDate.value, days },t)
			if (user !== userId.value || (scope && scope !== spaceId.value)) return
			change('trips')
			openTrip(updated(saved),startDay.value)
			if (skipped) toast(`已加入 ${added} 站，跳过 ${skipped} 个重复地点`)
		},scope)
	}

	usePullRefresh(async () => {
		if (!sheet.value && !trip.value && !exploring.value) await Promise.all([refreshTrips(), cityFeed.value?.refresh()])
	})
</script>

<style scoped>
	@import './travel.css';
	.explorer { min-height: 100vh; }
	.viewport { flex: 1; min-height: 0; }
	.map-status { height: 60vh; }
	.map-status button { padding: 0 18px; }
	.locked { height: 80vh; overflow: hidden; pointer-events: none; }
	.body { padding: 4px 16px calc(96px + env(safe-area-inset-bottom)); }
	.pick-bar {
		margin-top: 10px; padding: 10px 12px; gap: 10px;
		background: #ffffff; border-radius: 16px;
		box-shadow: 0 2px 10px rgba(24, 39, 75, 0.05);
	}
	.pick-tip { gap: 6px; min-width: 0; }
	.pick-btn { flex: none; padding: 0 14px; }
	.pair-tip {
		width: 100%; text-align: left; margin-top: 10px; padding: 12px 14px; gap: 12px;
		background: #ffffff; border-radius: 16px;
		box-shadow: 0 2px 10px rgba(24, 39, 75, 0.05);
	}
	.pair-tip .hint { margin-top: 3px; }
	.place-sheet { display: flex; flex-direction: column; gap: 12px; }
	.place-input-row { gap: 10px; margin: 0; }
	.place-meta { gap: 8px; padding: 0 2px; }
	.place-status {
		display: inline-flex; align-self: flex-start;
		padding: 4px 10px; border-radius: 999px;
		background: #f4f6fa; color: #526078; font-size: 12px; font-weight: 500;
	}
	.place-actions { gap: 10px; margin-top: 4px; }
	.preview { max-height:21vh; margin-top:8px; }
	.preview-day { gap:14px; font-size:14px; line-height:22px; padding:6px 0; align-items:flex-start; }
	.shared-notice { margin:8px 0; }
	.travel .audience-picker { background:#f1f2f5; margin:0 0 12px; }
	.audience-picker button { gap:6px; }
	.audience { flex:none; font-size:12px; color:#60616d; border-radius:16px; background:#f5f5f7; gap:3px; padding:4px 8px; }
	.audience.paired { background:var(--tint); color:var(--accent); }
	.share-summary { padding:12px; border-radius:16px; background:#f5f5f7; gap:12px; }
	.share-summary .thumb { display:flex; width:46px; height:46px; border-radius:14px; }
	.share-summary .hint { margin-top:4px; }
	.schedule { gap:10px; }
	.travel .schedule .field { height:66px; margin:0; gap:9px; font-variant-numeric:tabular-nums; }
	.travel .schedule .length { width:136px; flex-direction:column; align-items:stretch; justify-content:center; gap:2px; padding:8px 10px; }
	.day-stepper { justify-content:space-between; gap:2px; }
	.step-btn { width:28px; height:28px; border-radius:50%; background:var(--tint); flex:none; }
	.travel .schedule .days { flex:1; min-width:0; text-align:center; color:var(--accent); font-size:17px; font-weight:600; }
	.trip-name { font-size:16px; font-weight:550; }
	.travel .submit-trip { width:100%; margin-top:16px; }
	.terms { display: flex; flex-direction: column; gap: 14px; margin: 4px 0 22px; }
	.terms .row { align-items: flex-start; gap: 11px; line-height: 1.65; color: #39465b; }
	.search .saved-notes { flex: none; font-size: 13px; font-weight: 550; gap: 4px; }
	.search .city { font-size: 16px; gap: 4px; max-width: 28%; font-weight: 650; }
	.city .ellipsis { min-width: 0; }
	.travel .banner { display: block; width: 100%; border-radius: 20px; position: relative; overflow: hidden; height: 88px; color: #fff; }
	.banner image,.shade { width: 100%; height: 100%; }
	.shade { position: absolute; inset: 0; padding: 16px; box-sizing: border-box; background: linear-gradient(85deg,#111c30bf,#1523416e 48%,#1b2d440d); }
	.banner .headline { font-size: 21px; font-weight: 650; text-shadow: 0 1px 3px #1828443d; }
	.banner-info { margin-top: 3px; font-size: 13px; gap: 4px; }
	.glass { flex-shrink: 0; background: #fffffff0; color: #191f2d; font-weight: 550; font-size: 13px; border-radius: 20px; padding: 7px 10px 7px 13px; gap: 3px; }
	.section { font-size: 19px; line-height: 28px; font-weight: 650; margin: 8px 0 4px; min-height: 44px; }
	.travel .section button { font-weight: 400; font-size: 13px; gap: 4px; }
	.full { width: 100%; }
	.map-switch { position: relative; display: flex; align-items: center; height: 40px; margin: 2px 0 12px; border-radius: 20px; background: var(--tint); }
	.map-switch button { position: relative; height: 44px; gap: 6px; font-size: 14px; transition: color 180ms ease; }
	.map-switch .active { color: var(--accent); font-weight: 600; }
	.map-slider {
		position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc(50% - 3px);
		background: white; border-radius: 18px; box-shadow: 0 1px 4px #19376316;
		transition: transform 300ms cubic-bezier(.22, 1, .36, 1);
	}
	.map-switch.personal .map-slider { transform: translateX(100%); }
	.switch-count {
		min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px;
		background: var(--accent); color: #ffffff;
		font-size: 11px; font-weight: 700; line-height: 18px; text-align: center; box-sizing: border-box;
	}
	.wish-card {
		background: #ffffff; border-radius: 18px; padding: 12px 13px; margin-bottom: 10px;
		gap: 11px; box-shadow: 0 2px 10px rgba(24, 24, 27, .04);
	}
	.wish-num { width: 28px; height: 28px; border-radius: 10px; font-size: 13px; font-weight: 700; flex: none; }
	.wish-copy { text-align: left; min-width: 0; }
	.wish-copy .strong { font-size: 15px; color: #18181b; }
	.wish-copy .hint { margin-top: 2px; font-size: 12px; }
	.wish-add { flex: none; min-height: 36px; padding: 0 12px; font-size: 13px; font-weight: 600; }
	@media (prefers-reduced-motion: reduce) {
		.map-slider, .map-switch button { transition: none; }
	}
	.segment { padding: 4px; background: var(--tint); margin-bottom: 12px; border-radius: 26px; gap: 4px; }
	.segment button { height: 44px; border-radius: 22px; transition: background-color 180ms ease, color 180ms ease, box-shadow 180ms ease; }
	.segment .raised { background: white; color: var(--accent); font-weight: 600; box-shadow: 0 1px 4px #19376316; }
	.travel .entry { padding: 10px 0; gap: 12px; height: auto; margin: 0; }
	.trip-heading { padding-bottom: 12px; }
	.trip-heading .row { gap:0; }
	.trip-heading .refresh { width:44px; }
	.trip-heading .create { padding:0 16px; gap:4px; height:44px; font-size:14px; }
	.first-trip,.trip-links,.travel .trip { border-radius:24px; background:white; box-shadow:0 3px 14px #233f630b; }
	.travel .trip { width:100%; text-align:left; margin-bottom:12px; padding:16px; }
	.trip-lead { gap:12px; }
	.trip-lead .strong { font-size:18px; font-weight:650; line-height:1.4; }
	.trip-lead .thumb { width:56px; height:56px; border-radius:16px; background:#f5f6f8; }
	.trip-lead .hint { margin-top:4px; gap:4px; }
	.itinerary-summary { background:#f5f5f7; border-radius:13px; gap:10px; margin-top:13px; padding:11px 12px; font-size:13px; color:#52525b; }
	.itinerary-summary .accent { flex-shrink: 0; white-space: nowrap; font-weight:600; border-right:1px solid #dedee4; padding-right:10px; }
	.first-trip { padding:16px; margin-top: 4px; }
	.trip-scene { position:relative; border-radius:20px; overflow:hidden; height:min(24vh,192px); margin:-8px -8px 0; }
	.trip-scene image { width:100%; height:100%; }
	.trip-scene .headline { position:absolute; inset:0; display:flex; align-items:flex-end; padding:16px; color:white; font-size:23px; font-weight:700; background:linear-gradient(transparent 34%,#131b308a); }
	.first-trip .hint { font-size:14px; line-height:22px; margin:14px 4px; }
	.first-trip .pill { width:100%; }
	.syncing { padding: 24px; text-align: center; }
	.trip-links { margin-top: 16px; padding: 0 16px; }
	.trip-links button { width:100%; gap:12px; min-height:80px; text-align:left; }
	.trip-links .thumb { width:46px; height:46px; border-radius:15px; display:flex; }
	.trip-links .wishes { background:#fff0f4; }
	.trip-links button + button { border-top: 1px solid #edf0f4; }
	.trip-links .strong { font-size: 16px; }
	.trip-links .hint { margin-top: 3px; }
	.travel .notice { font-size: 13px; margin: 18px auto 0; }
	@media (max-width:359px) {
		.saved-notes text { display: none; }
		.shade { padding: 12px; }
		.glass { padding: 6px 8px; }
		.banner .headline { font-size: 19px; }
		.travel .entry { gap: 8px; }
		.travel .footer { gap: 4px; padding-inline: 12px; }
	}
</style>
