<template>
	<view class="life travel" :class="{ explorer: exploring }" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view v-if="!exploring || !atlas || !summary" class="travel-header" :class="{ raised: scrolled, overlay: !!trip || !exploring }">
			<view class="top-bar">
				<hako-header :title="(exploring && !trip) || (scrolled && (trip || tab === 'trips')) ? heading : ''" glass intercept @back="goBack" />
				<button v-if="!trip && !exploring && tab !== 'trips'" hover-class="none" class="row city" @click="sheet = 'city'">
					<text class="ellipsis">{{ findingCity ? '定位中' : destination.name }}</text><hako-icon name="down" :size="15" />
				</button>
			</view>
		</view>
		<view :class="{ locked: !agreed, viewport: exploring }" :aria-hidden="!agreed">
			<journey v-if="trip" :key="journeyKey" :space-id="spaceId" :trip="trip" :board="board"
				:wishes="wishes" :first="day" @wish="wish"
				@saved="updated" @reload="reload" @removed="removed" @share-trip="showShare" @browse="browseMaps" />
			<template v-else-if="exploring">
				<city-atlas v-if="atlas && summary" :summary="summary" :key="spaceId+mapId" :atlas="atlas" :initial="entry" :spot-id="spotId" :board="board"
					:busy="busy" :failed="failed" :scrolled="scrolled" @back="goBack" @wish="wish" @plan="planAtlas" @refresh="reload" />
				<view v-else class="map-status center"><button hover-class="none" v-if="mapError" class="pill soft" @click="loadAtlas">地图加载失败，重新加载</button><text v-else>正在加载地图…</text></view>
			</template>
			<view v-else>
				<travel-mast :compact="!!search.trim()" :scene="tab === 'discover' ? 'discover' : tab === 'map' ? 'atlas' : 'trips'"
					:title="tab === 'discover' ? '一起去旅行' : tab === 'map' ? '城市图鉴' : '我的行程'"
					:subtitle="tab === 'trips' && trips.length ? tripCaption : ''" />
				<view class="body" :class="{ personal, archive: tab === 'trips' }">
					<view v-if="tab !== 'trips'" class="row search">
						<view class="row grow query">
							<hako-icon name="search" :size="17" color="#687381" />
							<input class="grow" v-model="search" maxlength="40" confirm-type="search" :placeholder="personal ? '搜索我们想去的地点' : tab === 'map' ? '搜索地图、地点或路线' : '搜索美食、景点、攻略'" />
							<button hover-class="none" v-if="search" class="center clear" aria-label="清空搜索" @click="search = ''"><hako-icon name="x" :size="16" /></button>
						</view>
						<button hover-class="none" v-if="tab === 'discover' && !search" class="center touch saved-notes" aria-label="我的收藏" @click="openCollections">
							<hako-icon name="bookmark" :color="theme.accent" :size="18" /><text>收藏</text>
						</button>
					</view>
					<button hover-class="none" v-if="failed" class="field" @click="reload">同步失败，点此重试</button>
					<template v-if="tab === 'discover' && latest && !search.trim()">
						<button hover-class="none" class="row banner" @click="openTrip(latest)">
							<image class="thumb" :src="tripScene(latest)" mode="aspectFill" />
							<view class="grow">
								<view class="strong ellipsis">{{ latest.title }}</view>
								<view class="row banner-info"><hako-icon name="calendar" :size="15" color="#627389" />{{ bannerDate }} · {{ tripCards[0].count }} 站</view>
							</view>
							<view class="center resume accent">继续规划<hako-icon name="next" :size="15" :color="theme.accent" /></view>
						</button>
					</template>
					<template v-if="tab === 'map'">
						<view class="map-switch">
							<button hover-class="none" class="grow center" :aria-selected="!personal" :class="{ active: !personal }" @click="personal = false; search = ''">
								精选图鉴
							</button>
							<button hover-class="none" class="grow center" :aria-selected="personal" :class="{ active: personal }" @click="personal = true; search = ''">
								想去地图
								<text v-if="wishes.length" class="switch-count">{{ wishes.length }}</text>
							</button>
						</view>
						<template v-if="personal">
							<travel-map :days="[wishDay]" independent picking :fallback-center="cityPoint" :draft-pin="sheet === 'place' && custom && point ? point : null" @select="details" @pick="pin" />
							<!-- #ifndef H5 -->
							<view class="between pick-bar">
								<view class="row pick-tip grow">
									<hako-icon name="pin" :size="16" :color="theme.accent" />
									<text class="hint ellipsis">轻点地图标点</text>
								</view>
								<button hover-class="none" class="chip blue pick-btn" @click="choose(picked, wishFocus || cityPoint)"><hako-icon name="pin" :size="15" :color="theme.accent" />微信选点</button>
							</view>
							<!-- #endif -->
							<button v-if="!spaceId && !space.demo" hover-class="none" class="between pair-tip" @click="account(auth.signedIn ? 'space' : 'login')">
								<view class="grow">
									<view class="strong">{{ auth.signedIn ? '配对双人空间，共享想去清单' : '登录并配对，同步双人想去地图' }}</view>
									<view class="hint">两人标记的地点会实时呈现在同一张地图上</view>
								</view>
								<text class="accent">{{ auth.signedIn ? '去配对' : '去登录' }} ›</text>
							</button>
							<view class="section row">
								<text class="grow">想去清单</text>
								<button hover-class="none" class="chip" :class="{ blue: !both }" @click="both = false">全部</button>
								<button hover-class="none" class="chip" :class="{ blue: both }" @click="both = !both"><hako-icon name="heart" :size="15" color="#ef5771" />两人都想去</button>
							</view>
							<travel-prompt v-if="!wishDay.stops.length && !syncing && !failed" :image="both ? 'hearts' : 'folded-map'"
								:title="search ? '没有找到这个地点' : both ? '还没有共同想去的地方' : '第一站想去哪儿？'"
								:action="both || search ? '查看全部想去地点' : '去精选地图挑一站'" @press="browseWishes" />
							<view v-for="(s,i) in wishDay.stops" :key="placeKey(s.place)" class="row wish-card">
								<image v-if="placeCover(s.place)" class="wish-num" mode="aspectFill" :src="placeCover(s.place)" @error="forgetCover(s.place)" />
								<view v-else class="center wish-num accent">{{ i < 9 ? '0' : '' }}{{ i+1 }}</view>
								<button hover-class="none" class="grow wish-copy" @click="details(s.place)">
									<view class="strong ellipsis">{{ s.place.name }}</view>
									<view class="hint">{{ intent(s.place) }}{{ s.place.address ? ' · ' + s.place.address : '' }}</view>
								</button>
								<button hover-class="none" class="chip blue wish-add" @click="insert(s)"><hako-icon name="add" :size="14" :color="theme.accent" />行程</button>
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
						<button v-for="(item,i) in tripCards" :key="item.trip.id" class="trip" :class="{ featured: i === 0 }" hover-class="none" @click="openTrip(item.trip)">
							<image class="trip-cover" :src="tripScene(item.trip)" mode="aspectFill" />
							<view class="grow">
								<view class="row audience">
									<hako-icon :name="item.trip.spaceId ? 'users' : 'lock'" :size="14" color="#526b87" />
									{{ item.trip.spaceId ? '双人' : '个人' }}行程<template v-if="!i"> · {{ item.trip.days.length }} 天 {{ item.count }} 站</template>
								</view>
								<view class="trip-meta">
									<text class="strong ellipsis">{{ item.trip.title }}</text>
									<text class="hint">{{ item.dates }}<template v-if="i"> · {{ item.trip.days.length }} 天 {{ item.count }} 站</template></text>
								</view>
								<view v-if="!i" class="row perforation">
									<text class="grow ellipsis hint">{{ item.preview || '添加第一站' }}</text>
									<hako-icon name="next" :size="16" color="#8398af" />
								</view>
							</view>
							<hako-icon v-if="i" name="next" :size="16" color="#8398af" />
						</button>
						<button hover-class="none" v-if="space.failed" class="field" @click="space.refresh()">双人空间加载失败，点此重试</button>
						<hako-skeleton v-if="!trips.length && (auth.busy || syncing)" layout="dish" label="正在同步行程" />
						<view v-else-if="!trips.length && !failed" class="first-trip">
							<view class="trip-scene">
								<image :src="breeze('coast')" aria-hidden="true" mode="aspectFill" />
								<view class="headline">下一次，去哪里？</view>
							</view>
							<view class="hint">{{ spaceId ? '先自己规划，或和另一半一起编辑双人行程。' : '个人行程仅自己可见，配对后可以选择分享。' }}</view>
							<button class="pill" hover-class="none" @click="apply()"><hako-icon name="add" color="#fff" :size="19" />{{ auth.signedIn ? '新建行程' : '登录后新建行程' }}</button>
						</view>
						<view class="trip-links">
							<button hover-class="none" class="row" @click="change('map')">
								<hako-icon name="map" :color="theme.accent" :size="17" />精选城市图鉴
								<hako-icon name="next" :size="17" color="#748298" />
							</button>
							<button hover-class="none" v-if="spaceId" class="row" @click="change('map'); personal = true">
								<hako-icon name="heart" color="#ef5771" :size="17" />双人想去 · {{ wishes.length }} 处
								<hako-icon name="next" :size="17" color="#748298" />
							</button>
							<button hover-class="none" v-else-if="auth.signedIn" class="row" @click="account('space')">
								<hako-icon name="users" :color="theme.accent" :size="17" />关联双人空间
								<hako-icon name="next" :size="17" color="#748298" />
							</button>
						</view>
					</template>
					<button hover-class="none" class="hint touch notice" @click="sheet = 'terms'">使用说明与隐私提示</button>
				</view>
			</view>
			<hako-journey-nav v-if="agreed && !exploring && !trip && !sheet" :active="tab" @change="change" />
		</view>

		<destination-sheet v-if="sheet === 'city'" :current="destination.id" :locating="locating" :denied="denied"
			:location-hint="locationHint" @locate="locate(true)" @close="close" @select="selectCity" />
		<hako-sheet travel v-if="!agreed || sheet === 'terms'" title="旅行使用说明" :title-image="breeze('notice')" @close="agreed ? close() : back()">
			<view class="terms">
				<!-- #ifdef MP-WEIXIN -->
				<view class="row">
					<view class="center notice-icon"><hako-icon name="pin" :size="19" :color="theme.accent" /></view>
					<view class="grow"><view class="strong">选择城市</view>允许模糊定位后，设备会在本机匹配附近城市。拒绝定位也可以点左上角手动选城。</view>
				</view>
				<!-- #endif -->
				<view class="row">
					<view class="center notice-icon"><hako-icon name="map" :size="19" :color="theme.accent" /></view>
					<view class="grow"><view class="strong">地图与导航</view>地图和笔记来自第三方，连线不能替代导航。开放时间、票务、交通和安全提示以官方及现场为准。确认查询驾车路线后，途经点坐标会发给腾讯位置服务。</view>
				</view>
				<view class="row">
					<view class="center notice-icon"><hako-icon name="lock" :size="19" :color="theme.accent" /></view>
					<view class="grow"><view class="strong">谁能看到我的记录？</view>个人行程、地图草稿和备注仅自己可见，游客的草稿和备注仅存本机。双人想去清单、双人行程及带入的备注会与另一半共享。公开评论对所有人可见。</view>
				</view>
				<view class="row">
					<view class="center notice-icon"><hako-icon name="glints" :size="19" :color="theme.accent" /></view>
					<view class="grow"><view class="strong">AI 推荐</view>仅发送站点编号、距离和时间或顺序约束。建议可能有误，请核对后采用。</view>
				</view>
			</view>
			<button hover-class="none" v-if="agreed" class="pill" @click="close">知道了</button>
			<button hover-class="none" v-else class="pill" @click="acceptTravelNotice">同意并继续</button>
			<button hover-class="none" v-if="!agreed" class="full center touch hint" @click="back">不同意，返回</button>
		</hako-sheet>
		<hako-sheet travel v-if="sheet === 'place' && point" :title="custom ? '标记新地点' : '地点详情'" @close="close">
			<view class="place-sheet">
				<image v-if="!custom" class="trip-cover" mode="aspectFill" :src="placeCover(point) || breeze('postcard')" @error="forgetCover(point)" />
				<view v-if="custom" class="row field place-input-row">
					<hako-icon name="pin" :size="18" :color="theme.accent" />
					<input class="grow" v-model="point.name" maxlength="80" placeholder="给这个地点起个名字" />
					<hako-icon name="edit" :size="17" color="#72869a" />
				</view>
				<view v-else class="headline">{{ point.name }}</view>
				<view class="between place-meta">
					<text class="hint grow">{{ point.address && point.address !== '地图选点' ? point.address : '坐标 ' + point.latitude.toFixed(4) + ', ' + point.longitude.toFixed(4) }}</text>
					<button hover-class="none" class="row touch small accent" @click="openLocation(point)">
						<hako-icon name="map" :size="15" :color="theme.accent" />查看位置
					</button>
				</view>
				<view class="row place-status"><hako-icon :name="hasWish(point) ? 'heartOn' : 'heart'" :size="16" color="#ee6a80" />{{ intent(point) }}</view>
				<view class="row place-actions">
					<button hover-class="none" class="pill soft grow" :disabled="busy || !point.name.trim()" @click="wish(point)"><hako-icon name="heart" :size="17" :color="theme.accent" />{{ hasWish(point) ? '取消想去' : '我想去' }}</button>
					<button hover-class="none" class="pill grow" :disabled="busy || !point.name.trim()" @click="insert(stop(point))"><hako-icon name="add" :size="17" color="#fff" />加入行程</button>
				</view>
			</view>
		</hako-sheet>
		<hako-sheet travel v-if="sheet === 'share-trip' && trip && spaceId" title="分享给另一半" :title-image="breeze('share')" @close="close">
			<view class="share-summary">
				<image class="trip-cover" mode="aspectFill" :src="tripScene(trip)" />
				<view class="trip-meta">
					<text class="strong">{{ trip.title }}</text>
					<text class="hint">{{ period(trip.startDate,trip.days.length) }} · {{ trip.days.length }} 天 {{ totalStops }} 站</text>
				</view>
				<view class="perforation hint">包含日期、起点、站点顺序、预约时间与地点备注</view>
			</view>
			<view class="row prose"><hako-icon name="users" :color="theme.accent" />你和{{ space.pair?.settings.partnerAlias || space.pair?.partner.nickname || '另一半' }}都能查看、编辑或删除双人副本。</view>
			<view class="row prose"><hako-icon name="lock" :color="theme.accent" />个人原件仅自己可见，两份行程独立修改。</view>
			<button hover-class="none" class="pill submit-trip confirm-share" :disabled="busy" @click="copyTrip"><hako-icon name="users" color="#fff" />创建双人副本</button>
		</hako-sheet>
		<hako-sheet travel v-if="sheet === 'apply'" :title="pending.length ? '加入行程' : '新建行程'" @close="close">
			<template v-if="pending.length && trips.length">
				<view class="small strong">选择行程</view>
				<picker :range="targets" :value="target" @change="target = Number($event.detail.value); startDay = 0">
					<view class="row field"><hako-icon name="calendar" :color="theme.accent" :size="18" /><text class="grow ellipsis">{{ targets[target] }}</text><hako-icon name="down" :size="16" /></view>
				</picker>
				<view v-if="existing" class="small strong">添加日期</view>
				<picker v-if="existing" :range="dayNames" :value="startDay" @change="startDay = Number($event.detail.value)">
					<view class="field">从第 {{ startDay+1 }} 天追加<hako-icon name="down" :size="16" /></view>
				</picker>
			</template>
			<template v-if="!existing">
				<view v-if="spaceId" class="row segment audience-picker">
					<button hover-class="none" class="center grow" :aria-pressed="!createShared" :class="{raised:!createShared}" @click="createShared=false"><hako-icon name="lock" :size="16" :color="!createShared ? theme.accent : '#71717a'" />个人行程</button>
					<button hover-class="none" class="center grow" :aria-pressed="createShared" :class="{raised:createShared}" @click="createShared=true"><hako-icon name="users" :size="16" :color="createShared ? theme.accent : '#71717a'" />双人行程</button>
				</view>
				<view class="small strong">行程名称</view>
				<view class="row field"><hako-icon name="edit" :size="18" color="#71717a" /><input class="grow trip-name" v-model="title" maxlength="48" placeholder="行程名称" /></view>
				<view class="row schedule">
					<picker class="grow" mode="date" :value="startDate" @change="startDate = String($event.detail.value)">
						<view class="row field"><hako-icon name="calendar" :size="18" :color="theme.accent" /><view class="grow"><view class="hint">出发日期</view><view class="strong">{{ startDate.split('-').join('.') }}</view></view><hako-icon name="down" :size="14" /></view>
					</picker>
					<view class="field length">
						<text class="hint">行程天数</text>
						<view class="row day-stepper">
							<button hover-class="none" class="center step-btn" aria-label="减少一天" :disabled="Number(count) <= Math.max(1, pending.length)" @click="stepCount(-1)"><hako-icon name="minus" :size="14" :color="theme.accent" /></button>
							<input class="days" type="number" maxlength="2" v-model="count" />
							<button hover-class="none" class="center step-btn" aria-label="增加一天" :disabled="Number(count) >= 30" @click="stepCount(1)"><hako-icon name="add" :size="14" :color="theme.accent" /></button>
						</view>
					</view>
				</view>
			</template>
			<scroll-view v-if="pending.length" scroll-y class="preview">
				<view v-for="(plan,i) in pending" :key="i" class="preview-day">
					<view class="strong">第 {{ startDay+i+1 }} 天 · {{ plan.stops.length ? '添加 ' + plan.stops.length + ' 站' : '待安排' }}</view>
					<scroll-view v-if="plan.stops.length" scroll-x class="preview-rail" :show-scrollbar="false">
						<view v-for="(s,j) in plan.stops" :key="j" class="preview-stop">
							<place-thumb :place="s.place" :size="61" />
							<view class="ellipsis">{{ s.place.name }}</view>
						</view>
					</scroll-view>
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
	import TravelMast from './travel-mast.vue'
	import PlaceThumb from './place-thumb.vue'
	import { breeze, forgetCover, loadTravelInk, placeCover, tripScene } from './breeze'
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
	import { emptyDay, period, placeKey, stop, today } from './guide'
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
			preview:stops.slice(0,4).map(s=>s.place.name).join(' → ')
		}
	}))
	const totalStops = computed(() => trip.value?.days.reduce((sum, d) => sum + d.stops.length, 0) ?? 0)
	const tripCaption = computed(() => trips.value.length + ' 份计划 · ' + trips.value.filter(t => t.spaceId).length + ' 份双人共享')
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
	const heading = computed(() => trip.value ? trip.value.title : exploring.value ? mapTitle.value :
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
	// 微信自定义字体作用于当前页面，只在首次查看地图或行程时请求。
	const stopInk = watch([exploring, trip], ([atlas, journey]) => {
		if (!atlas && !journey) return
		stopInk()
		loadTravelInk()
	})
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
		search.value = ''
		top()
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
	.travel-header.overlay { height: 0; background: transparent; }
	.top-bar { position: relative; }
	.raised .top-bar { background: #f5f8fcf5; box-shadow: 0 2px 8px #1843750a; }
	.travel .city { position: absolute; z-index: 3; left: 60px; bottom: 0; height: 44px; max-width: 42%; gap: 4px; font-size: 17px; font-weight: 650; }
	.city .ellipsis { min-width: 0; }
	.body { position: relative; margin-top: -20px; border-radius: 25px 25px 0 0; background: #f5f8fc; padding: 0 16px calc(106px + env(safe-area-inset-bottom)); }
	.body.personal { background:linear-gradient(#f5f8fc,white 330px); }
	.personal .map-switch { margin-bottom:6px; }
	.archive { padding-top: 15px; }
	.pick-bar { position: relative; z-index: 1; margin: -61px 10px 22px; padding: 6px 8px 6px 14px; background: #ffffffee; border-radius: 26px; box-shadow: 0 3px 16px #1237521a; }
	.pick-tip { gap: 6px; min-width: 0; }
	.pick-btn { flex: none; padding: 0 14px; }
	.pair-tip {
		width: 100%; text-align: left; margin-top: 10px; padding: 12px 14px; gap: 12px;
		background: #ffffff; border-radius: 16px;
		box-shadow: 0 2px 10px rgba(24, 39, 75, 0.05);
	}
	.pair-tip .hint { margin-top: 3px; }
	.place-sheet { display:flex; flex-direction:column; gap:10px; }
	.place-meta button { flex:none; }
	.travel .place-input-row { gap: 10px; margin: 0; }
	.place-sheet .trip-cover { border-radius: 17px; }
	.travel .place-actions .soft { border: 1px solid #dfebf7; background:white; color:#233a51; }
	.place-meta { gap: 8px; padding: 0 2px; }
	.place-status {
		display: inline-flex; align-self: flex-start;
		padding: 4px 10px; border-radius: 999px;
		background: #f4f6fa; color: #526078; font-size: 12px; font-weight: 500;
	}
	.place-actions { gap: 10px; margin-top: 4px; }
	.preview { max-height:21vh; margin-top:8px; }
	.preview-day { font-size:14px; line-height:22px; padding:6px 0; }
	.preview-rail { white-space:nowrap; margin-top:10px; }
	.preview-stop { display:inline-flex; vertical-align:top; align-items:center; flex-direction:column; width:89px; gap:5px; font-size:12px; }
	.preview-stop .ellipsis { max-width:85px; }
	.shared-notice { margin:8px 0; }
	.travel .audience-picker { background:#f1f2f5; margin:0 0 12px; }
	.audience-picker button { gap:6px; }
	.audience { flex:none; font-size:12px; color:#60616d; border-radius:16px; background:#f5f5f7; gap:3px; padding:4px 8px; }
	.audience.paired { background:var(--tint); color:var(--accent); }
	.share-summary { border-radius: 18px; overflow: hidden; background: #f1f7fe; }
	.prose { margin: 17px 0; font-size: 14px; line-height: 1.6; }
	.schedule { gap:10px; }
	.travel .schedule .field { height:66px; margin:0; gap:9px; font-variant-numeric:tabular-nums; }
	.travel .schedule .length { width:136px; flex-direction:column; align-items:stretch; justify-content:center; gap:2px; padding:8px 10px; }
	.day-stepper { justify-content:space-between; gap:2px; }
	.step-btn { width:28px; height:28px; border-radius:50%; background:var(--tint); flex:none; }
	.travel .schedule .days { flex:1; min-width:0; text-align:center; color:var(--accent); font-size:17px; font-weight:600; }
	.trip-name { font-size:16px; font-weight:550; }
	.travel .submit-trip { width:100%; margin-top:16px; }
	.terms { display: flex; flex-direction: column; gap: 14px; margin: 4px 0 22px; }
	.terms .row { align-items: flex-start; gap: 12px; font-size: 13px; line-height: 1.65; color: #586c80; }
	.terms .strong { color: #15263b; font-size: 16px; margin-bottom: 3px; }
	.notice-icon { width: 34px; height: 34px; flex: none; border-radius: 50%; background: var(--tint); }
	.search { position: relative; transform: translateY(-50%); padding: 0 16px; margin-bottom: -9px; height: 48px; background: #fff; border-radius: 30px; box-shadow: 0 5px 20px #2860aa17; }
	.search .query { padding: 0; }
	.search .saved-notes { flex: none; font-size: 14px; font-weight: 550; gap: 5px; padding-left: 14px; position: relative; }
	.saved-notes::before { content: ''; position: absolute; left: 0; height: 21px; border-left: 1px solid #dfe8f2; }
	.travel .banner { width: 100%; padding: 11px 0 11px 11px; gap: 12px; text-align: left; border-radius: 18px; background: #fff; box-shadow: 0 4px 14px #1c4c8f08; }
	.banner .thumb { width: 72px; height: 64px; }
	.banner .strong { font-size: 17px; }
	.banner-info { margin-top: 6px; font-size: 12px; color: #627389; gap: 4px; }
	.resume { width: 100px; border-left: 1px dashed #cddff4; min-height: 58px; font-weight: 600; font-size: 13px; gap: 3px; flex: none; }
	.section { font-size: 18px; font-weight: 650; margin: 10px 0 4px; min-height: 44px; }
	.travel .section button { font-weight: 450; font-size: 13px; gap: 4px; }
	.full { width: 100%; }
	.map-switch { display: flex; gap: 18px; margin: 0 2px 12px; }
	.map-switch button { position: relative; flex: none; height: 44px; font-size: 16px; color: #586c80; }
	.map-switch .active { color: #112940; font-size: 18px; font-weight: 650; }
	.map-switch .active::before { content: ''; position: absolute; bottom: 0; width: 35px; height: 5px; border-top: 3px solid var(--accent); border-radius: 60%; transform: rotate(-4deg); }
	.switch-count { min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px; background: var(--tint); color: var(--accent); font-size: 12px; font-weight: 600; line-height: 20px; box-sizing: border-box; }
	.wish-card { min-height: 75px; gap: 12px; border-bottom: 1px solid #edf2f8; }
	.wish-num { flex: none; width: 53px; height: 53px; border-radius: 13px; background: var(--tint); font-size: 17px; font-weight: 650; }
	.wish-copy { text-align: left; min-width: 0; min-height: 48px; }
	.wish-copy .strong { font-size: 16px; }
	.wish-copy .hint { margin-top: 4px; font-size: 12px; }
	.wish-add { flex: none; }
	.travel .chip.blue { gap: 4px; }
	.segment { padding: 4px; background: var(--tint); margin-bottom: 12px; border-radius: 26px; gap: 4px; }
	.segment button { height: 44px; border-radius: 22px; transition: background-color 180ms ease, color 180ms ease, box-shadow 180ms ease; }
	.segment .raised { background: white; color: var(--accent); font-weight: 600; box-shadow: 0 1px 4px #19376316; }
	.travel .entry { padding: 10px 0; gap: 12px; height: auto; margin: 0; }
	.trip-heading { padding-bottom: 12px; }
	.trip-heading .row { gap:0; }
	.trip-heading .refresh { width:44px; }
	.trip-heading .create { padding:0 16px; gap:4px; height:44px; font-size:14px; }
	.first-trip,.travel .trip { border-radius: 18px; background: #fff; box-shadow: 0 5px 18px #215b9209; }
	.travel .trip { display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; margin-bottom: 12px; padding: 10px; position: relative; overflow: hidden; }
	.trip .trip-cover { height: 66px; width: 66px; border-radius: 13px; flex: none; }
	.trip-meta { display: flex; flex-direction: column; gap: 4px; }
	.trip-meta .strong { font-size: 16px; }
	.trip-meta .hint { font-size: 12px; }
	.trip .audience { display: inline-flex; padding: 0; background: transparent; color: #627389; }
	.travel .featured { display: block; padding: 0; }
	.featured .trip-cover,.share-summary .trip-cover,.place-sheet .trip-cover { display:block; width:100%; height:min(40vw,186px); }
	.featured .trip-cover { border-radius:0; }
	.featured .trip-meta { flex-direction:row; align-items:center; justify-content:space-between; gap:10px; }
	.featured .trip-meta .hint { flex:none; }
	.featured .audience { position: absolute; top: 12px; left: 12px; padding: 5px 10px; background: #fffffff2; }
	.featured .trip-meta,.share-summary .trip-meta { padding: 13px 16px; }
	.featured .strong,.share-summary .strong { font-size: 18px; }
	.perforation { position: relative; padding: 12px 16px; border-top: 1px dashed #d2e0ef; }
	.perforation::before,.perforation::after { content: ''; position: absolute; top: -9px; left: -8px; width: 16px; height: 16px; border-radius: 50%; background: #f5f8fc; }
	.perforation::after { left: auto; right: -8px; }
	.share-summary .perforation::before,.share-summary .perforation::after { background: white; }
	.first-trip { padding:16px; margin-top: 4px; }
	.trip-scene { position:relative; border-radius:20px; overflow:hidden; height:min(24vh,192px); margin:-8px -8px 0; }
	.trip-scene image { width:100%; height:100%; }
	.trip-scene .headline { position:absolute; inset:0; display:flex; align-items:flex-end; padding:16px; color:white; font-size:23px; font-weight:700; background:linear-gradient(transparent 34%,#131b308a); }
	.first-trip .hint { font-size:14px; line-height:22px; margin:14px 4px; }
	.first-trip .pill { width:100%; }
	.syncing { padding: 24px; text-align: center; }
	.trip-links { display: flex; margin-top: 14px; }
	.trip-links button { flex: 1; gap: 6px; min-height: 48px; justify-content: center; font-size: 13px; }
	.trip-links button + button { border-left: 1px solid #dbe3ef; }
	.travel .notice { font-size: 13px; margin: 18px auto 0; }
	@media (max-width: 359px) {
		.search .saved-notes text { display: none; }
		.resume { width: 86px; }
		.banner .thumb { width: 56px; }
		.map-switch { gap:10px; }
		.map-switch button { font-size:14px; }
		.map-switch .active { font-size:16px; }
		.trip-links button { gap: 3px; font-size: 12px; }
	}
</style>
