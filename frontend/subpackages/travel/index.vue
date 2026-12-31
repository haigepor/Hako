<template>
	<view class="life travel" :style="{ '--accent': theme.accent, '--tint': theme.tint, '--header': headerHeight + 'px' }">
		<view class="travel-header" :class="{ raised: scrolled, overlay: exploring || (tab === 'discover' && !search.trim()) }">
			<view class="top-bar">
				<hako-header :title="scrolled && tab === 'trips' ? '我的行程' : ''" glass intercept @back="goBack" />
				<button v-if="tab !== 'trips'" hover-class="none" class="row city" @click="sheet = 'city'">
					<hako-icon name="pin" :size="14" :color="theme.accent" />
					<text class="ellipsis">{{ findingCity ? '定位中' : store.destination.name }}</text>
					<hako-icon name="down" :size="14" color="#52525b" />
				</button>
			</view>
		</view>

		<view :class="{ locked: !agreed }" :aria-hidden="!agreed">
			<travel-mast v-if="tab === 'discover'" scene="discover" title="一起去旅行" :compact="!!search.trim()" />
			<view v-if="tab === 'map' && !personal" class="between catalog-title">
				<text class="headline">城市图鉴</text>
				<button class="row touch accent small" @click="change('map')"><hako-icon name="map" :size="17" :color="theme.accent" />实景地图</button>
			</view>
			<view class="body" :class="{ personal: tab === 'map' && personal, archive: tab === 'trips', scenic: tab === 'discover' && !search.trim() }">
				<view v-if="tab !== 'trips' && !(tab === 'map' && personal)" class="row search">
					<view class="row grow query">
						<hako-icon name="search" :size="17" color="#71717a" />
						<input
							v-model="search"
							class="grow"
							maxlength="40"
							confirm-type="search"
							:placeholder="tab === 'map' ? '搜索城市图鉴、地点或路线' : '搜索美食、景点、攻略'"
						/>
						<button v-if="search" hover-class="none" class="center clear" aria-label="清空搜索" @click="search = ''">
							<hako-icon name="x" :size="16" />
						</button>
					</view>
					<button v-if="tab === 'discover' && !search" hover-class="none" class="center touch saved-notes" aria-label="我的收藏" @click="openCollections">
						<hako-icon name="bookmark" :color="theme.accent" :size="18" /><text>收藏</text>
					</button>
				</view>

				<button v-if="store.failed && !exploring" hover-class="none" class="field" @click="store.reload">同步失败，点此重试</button>

				<view v-if="tab === 'discover' && !search.trim()" class="row entries">
					<button class="entry" @click="change('map')">
						<image src="/subpackages/travel/static/card-minimap.jpg" mode="aspectFill" />
						<view class="entry-copy"><view class="strong">实景地图</view><view class="hint">探索附近</view></view>
					</button>
					<button class="entry" @click="browseSearch">
						<image src="/subpackages/travel/static/island.jpg" mode="aspectFill" />
						<view class="entry-copy"><view class="strong">城市图鉴</view><view class="hint">精选路线</view></view>
					</button>
				</view>

				<template v-if="tab === 'discover' && latest && !search.trim()">
					<button hover-class="none" class="row banner" @click="openTripPage(latest.trip)">
						<image class="thumb" :src="latest.cover" mode="aspectFill" />
						<view class="grow">
							<view class="banner-head">
								<text class="strong ellipsis">{{ latest.trip.title }}</text>
							</view>
							<view class="banner-info ellipsis">{{ bannerDate }} · {{ latest.count }} 站</view>
						</view>
						<view class="center resume accent">{{ latest.status.phase === 'ongoing' ? '继续旅行' : '继续规划' }}<hako-icon name="next" :size="15" :color="theme.accent" /></view>
					</button>
				</template>

				<template v-if="tab === 'map'">
					<template v-if="personal">
						<view class="explore-bar">
							<view class="row explore-search">
								<hako-icon name="search" :size="18" color="#71717a" />
								<input class="grow" v-model="poiQuery" maxlength="40" confirm-type="search"
									:placeholder="'在' + store.destination.name + '搜餐厅、酒店、景点'" @confirm="runPoiSearch(true)" />
								<button v-if="poiQuery" class="center touch" aria-label="清空搜索" @click="clearPoiSearch">
									<hako-icon name="x" :size="17" :color="theme.accent" />
								</button>
								<button v-else class="row touch accent" @click="browseSearch">
									<hako-icon name="layers" :size="17" :color="theme.accent" />图鉴
								</button>
							</view>
							<view v-if="tray !== 'high'" class="row poi-cat-row">
								<button v-for="cat in nearbyCategories" :key="cat.keyword" class="grow cat-pill" :aria-label="cat.label"
									:aria-pressed="activePoiCat === cat.keyword" :class="{ active: activePoiCat === cat.keyword }"
									@click="selectPoiCategory(cat.keyword)">{{ cat.short }}</button>
							</view>
						</view>

						<travel-map
							map-id="travel-explore"
							:days="nearby ? [] : [wishDay]"
							:pois="nearby ? poiResults : []"
							:active-poi-id="activePoiId"
							independent
							picking
							:tray-height="trayHeight"
							:top-inset="headerHeight + (tray === 'high' ? 48 : 96)"
							:fallback-center="searchCenter"
							:user-location="store.userPoint"
							:draft-pin="sheet === 'place' && custom && point ? point : null"
							@select="details"
							@select-poi="openPoiDetail"
							@pick="pin"
							@locate="locateMap"
							@expand="tray = tray === 'low' ? 'normal' : 'low'"
						/>

						<view class="explore-tray" :style="{ height: trayHeight + 'px' }">
							<view class="tray-head" @touchstart="dragStart = $event.touches[0].clientY"
								@touchend="dragTray($event.changedTouches[0].clientY)" @touchmove.stop.prevent>
								<button hover-class="none" aria-label="调整列表高度" class="center tray-handle" @click="tray = tray === 'high' ? 'normal' : 'high'"><view class="grip" /></button>
								<view class="row tray-tabs">
									<button class="touch" :class="{ current: nearby }" @click="showNearby(true)">{{ poiQuery && !activePoiCat ? '搜索结果' : '附近' }}</button>
									<button class="touch" :class="{ current: !nearby }" @click="showNearby(false)">想去 · {{ store.wishes.length }}</button>
									<view class="grow" />
									<button hover-class="none" class="center import-link" @click="sheet = 'import'">
										<hako-icon name="glints" :size="16" :color="theme.accent" />导入攻略
									</button>
								</view>
							</view>
							<scroll-view scroll-y v-show="tray !== 'low'" class="tray-body" :show-scrollbar="false">
								<view v-if="nearby">
									<view v-if="poiBusy" class="hint touch row">正在搜索附近地点…</view>
									<view v-else-if="poiError" class="row">
										<text class="grow hint">{{ poiError }}</text>
										<button class="touch accent" @click="runPoiSearch(true)">重试</button>
									</view>
									<view v-else-if="!poiResults.length" class="hint">搜索附近地点，或轻点地图标记位置。</view>
									<button v-for="poi in poiResults" :key="poi.id" class="row poi-card"
										:class="{ active: activePoiId === poi.id }" @click="openPoiDetail(poi)">
										<view class="center poi-icon"><hako-icon name="pin" color="#d66415" /></view>
										<view class="grow">
											<view class="strong ellipsis">{{ poi.name }}</view>
											<view class="hint ellipsis">{{ poiDistance(poi) }}　{{ poi.address || poi.district || store.destination.name }}</view>
										</view>
										<text class="accent small">详情 ›</text>
									</button>
									<!-- #ifndef H5 -->
									<button class="row touch accent" @click="choose(picked, store.cityPoint)">
										<hako-icon name="add" :size="18" :color="theme.accent" />微信选点
									</button>
									<!-- #endif -->
									<button class="row touch hint" @click="selectPoiCategory('地铁站')">搜索附近地铁站</button>
								</view>
								<view v-else>
									<button v-if="!store.spaceId && !space.demo" hover-class="none" class="between pair-tip" @click="account(auth.signedIn ? 'space' : 'login')">
										<view class="grow">
											<view class="strong">{{ auth.signedIn ? '配对双人空间，共享想去清单' : '登录并配对，共享想去清单' }}</view>
											<view class="hint">一起选地点，安排下一趟旅行</view>
										</view>
										<text class="accent">{{ auth.signedIn ? '去配对' : '去登录' }} ›</text>
									</button>

									<view v-if="store.wishes.length && (store.spaceId || wishPartition.remote.length)" class="section row">
										<text class="grow">{{ wishPartition.remote.length && !showAllCities ? store.destination.name + '想去' : '想去清单' }}</text>
										<button v-if="wishPartition.remote.length" hover-class="none" class="chip" :class="{ blue: showAllCities }" @click="showAllCities = !showAllCities">
											{{ showAllCities ? '仅看本城' : '全国 (' + store.wishes.length + ')' }}
										</button>
										<button hover-class="none" v-if="store.spaceId" class="chip" :class="{ blue: !both }" @click="both = false">全部</button>
										<button hover-class="none" v-if="store.spaceId" class="chip" :class="{ blue: both }" @click="both = !both">
											<hako-icon name="heart" :size="15" color="#ef5771" />都想去
										</button>
									</view>

									<travel-prompt
										v-if="!wishDay.stops.length && !store.syncing && !store.failed"
										:image="both ? 'hearts' : 'folded-map'"
										:title="both ? '还没有共同想去的地方' : wishPartition.remote.length && !showAllCities ? store.destination.name + '附近还没有想去地点' : '第一站想去哪儿？'"
										:action="both ? '查看全部想去地点' : wishPartition.remote.length && !showAllCities ? '查看其他城市想去' : '去精选图鉴挑一站'"
										@press="browseWishes"
									/>

									<view v-for="s in wishDay.stops" :key="placeKey(s.place)" class="row wish-card">
										<place-thumb :place="s.place" :size="53" />
										<button hover-class="none" class="grow wish-copy" @click="details(s.place)">
											<view class="strong ellipsis">{{ s.place.name }}</view>
											<view class="hint">{{ store.intent(s.place) }}{{ s.place.address ? ' · ' + s.place.address : '' }}</view>
										</button>
										<button hover-class="none" class="chip blue wish-add" @click="insert(s)">
											<hako-icon name="add" :size="14" :color="theme.accent" />行程
										</button>
									</view>

									<spot-notes v-if="wishFocus" :near="wishFocus" :places="store.wishes" topic="攻略" />
								</view>
								<button v-if="store.failed" class="touch accent" @click="store.reload">同步失败，点此重试</button>
								<button class="hint touch notice" @click="sheet = 'terms'">使用说明与隐私提示</button>
								<view class="tray-spacer" />
							</scroll-view>
						</view>
					</template>
				</template>

				<hako-skeleton v-if="findingCity" layout="grid" label="正在匹配附近城市" />
				<city-feed
					ref="cityFeed"
					v-else-if="agreed && !(tab === 'map' && personal) && tab !== 'trips'"
					:key="store.destination.id + tab"
					:city="store.destination"
					:maps="tab === 'map'"
					:search="search.trim()"
					:bottom="bottom"
					@browse="browseSearch"
					@reset="search = ''"
					@cities="sheet = 'city'"
				/>

				<template v-if="tab === 'trips'">
					<view class="between trip-heading">
						<view class="row">
							<text class="headline">我的行程</text>
							<button hover-class="none" class="center touch refresh" aria-label="刷新行程" :disabled="store.syncing" @click="store.refreshTrips">
								<hako-icon name="retry" :size="17" color="#71717a" />
							</button>
						</view>
						<button hover-class="none" v-if="store.trips.length" class="pill create" @click="openApply()">
							<hako-icon name="add" color="#fff" :size="17" />新建行程
						</button>
					</view>

					<view v-for="(item, i) in tripCards" :key="item.trip.id">
						<view v-if="i && (i === 1 || item.status.phase !== tripCards[i - 1].status.phase)" class="group-label">{{ item.status.phase === 'upcoming' ? '即将出发' : item.status.phase === 'completed' ? '已完成' : '进行中' }}</view>
						<button
							class="trip"
							:class="{ featured: i === 0, completed: item.status.phase === 'completed' }"
							hover-class="none"
							@click="openTripPage(item.trip)"
						>
							<image class="trip-cover" :src="item.cover" mode="aspectFill" />
							<view class="grow">
								<view class="row trip-badges">
									<text class="phase-tag" :class="item.status.phase">{{ item.status.label }}</text>
									<view class="row audience">
										<hako-icon :name="item.trip.spaceId ? 'users' : 'lock'" :size="13" color="#526b87" />
										{{ item.trip.spaceId ? '双人' : '个人' }}<template v-if="!i"> · {{ item.trip.days.length }} 天 {{ item.count }} 站</template>
									</view>
								</view>
								<view class="trip-meta">
									<text class="strong ellipsis">{{ item.trip.title }}</text>
									<text class="hint">{{ item.dates }}<template v-if="i"> · {{ item.trip.days.length }} 天 {{ item.count }} 站</template></text>
								</view>
								<view v-if="!i" class="row perforation">
									<text class="grow ellipsis strong">{{ item.preview || '添加第一站' }}</text>
									<text class="small accent continue-link">{{ item.status.phase === 'ongoing' ? '继续行程' : '查看行程' }}</text>
									<hako-icon name="next" :size="16" color="#8398af" />
								</view>
							</view>
							<hako-icon v-if="i" name="next" :size="16" color="#8398af" />
						</button>
						<view v-if="!i" class="row shortcuts">
							<button hover-class="none" class="pill soft grow" @click="sheet = 'import'"><hako-icon name="glints" :size="17" :color="theme.accent" />导入攻略</button>
							<button hover-class="none" class="center touch grow foot-link" @click="openFootprints"><hako-icon name="map" :size="17" />旅行足迹</button>
						</view>
					</view>
					<button v-if="space.failed" hover-class="none" class="field" @click="space.refresh()">双人空间加载失败，点此重试</button>
					<hako-skeleton v-if="!store.trips.length && (auth.busy || store.syncing)" layout="dish" label="正在同步行程" />
					<view v-else-if="!store.trips.length && !store.failed" class="first-trip">
						<image class="first-illus" src="/subpackages/travel/static/illus-footprints.jpg" aria-hidden="true" mode="aspectFit" />
						<view class="headline">从一份攻略出发</view>
						<view class="hint">粘贴攻略分天整理，或从空白行程开始。</view>
						<button class="pill" hover-class="none" @click="sheet = 'import'"><hako-icon name="glints" color="#fff" :size="18" />导入攻略</button>
						<button class="center accent touch blank-trip" hover-class="none" @click="openApply()">新建空白行程</button>

					</view>

					<view class="trip-links">
						<button hover-class="none" v-if="!store.trips.length" class="between link-row" @click="openFootprints">
							<view class="row grow link-main">
								<view class="center link-icon" :style="{ backgroundColor: theme.tint }">
									<hako-icon name="globe" :color="theme.accent" :size="16" />
								</view>
								<view class="grow link-copy">
									<view class="link-title">旅行足迹</view>
									<view class="link-sub">按城市回看个人与双人行程</view>
								</view>
							</view>
							<hako-icon name="next" :size="16" color="#a1a1aa" />
						</button>
						<button hover-class="none" class="between link-row" @click="change('map'); personal = true">
							<view class="row grow link-main">
								<view class="center link-icon" style="background: #fff1f2;">
									<hako-icon name="heart" color="#f43f5e" :size="16" />
								</view>
								<view class="grow link-copy">
									<view class="link-title">实景地图与想去</view>
									<view class="link-sub">已标记 {{ store.wishes.length }} 处想去地点</view>
								</view>
							</view>
							<hako-icon name="next" :size="16" color="#a1a1aa" />
						</button>
						<button hover-class="none" class="between link-row" @click="change('map'); personal = false">
							<view class="row grow link-main">
								<view class="center link-icon" :style="{ backgroundColor: theme.tint }">
									<hako-icon name="map" :color="theme.accent" :size="16" />
								</view>
								<view class="grow link-copy">
									<view class="link-title">精选城市图鉴</view>
									<view class="link-sub">按城市图层挑景点，一键带入行程</view>
								</view>
							</view>
							<hako-icon name="next" :size="16" color="#a1a1aa" />
						</button>
						<button v-if="store.spaceId" hover-class="none" class="between link-row" @click="openLedger">
							<view class="row grow link-main">
								<view class="center link-icon" style="background: #ecfdf5;">
									<hako-icon name="wallet" color="#059669" :size="16" />
								</view>
								<view class="grow link-copy">
									<view class="link-title">双人账本</view>
									<view class="link-sub">记录旅行开销，按行程自动归集</view>
								</view>
							</view>
							<hako-icon name="next" :size="16" color="#a1a1aa" />
						</button>
						<button v-if="!store.spaceId && auth.signedIn" hover-class="none" class="between link-row" @click="account('space')">
							<view class="row grow link-main">
								<view class="center link-icon" style="background: #f5f3ff;">
									<hako-icon name="users" color="#7c3aed" :size="16" />
								</view>
								<view class="grow link-copy">
									<view class="link-title">关联双人空间</view>
									<view class="link-sub">共享想去清单、行程规划与行前清单</view>
								</view>
							</view>
							<hako-icon name="next" :size="16" color="#a1a1aa" />
						</button>
					</view>
				</template>

				<button v-if="!exploring" hover-class="none" class="hint touch notice" @click="sheet = 'terms'">使用说明与隐私提示</button>
			</view>

			<hako-journey-nav v-if="agreed && !sheet" :active="tab" @change="change" />
		</view>

		<destination-sheet
			v-if="sheet === 'city'"
			:current="store.destination.id"
			:locating="store.locating"
			:denied="store.denied"
			:location-hint="store.locationHint"
			@locate="manualLocate"
			@close="close"
			@select="selectCity"
		/>

		<hako-sheet travel v-if="!agreed || sheet === 'terms'" title="旅行使用说明" @close="agreed ? close() : back()">
			<view class="terms">
				<!-- #ifdef MP-WEIXIN -->
				<view class="row">
					<view class="center notice-icon"><hako-icon name="pin" :size="19" :color="theme.accent" /></view>
					<view class="grow"><view class="strong">选择城市与定位</view>允许模糊定位后，腾讯位置服务会识别城市、推荐周边地点。也可拒绝定位，手动选城。</view>
				</view>
				<!-- #endif -->
				<view class="row">
					<view class="center notice-icon"><hako-icon name="map" :size="19" :color="theme.accent" /></view>
					<view class="grow"><view class="strong">腾讯地图与路线规划</view>地点搜索、地址识别及路线由腾讯位置服务提供，仅供参考。导航、票务和交通请以实际为准。</view>
				</view>
				<view class="row">
					<view class="center notice-icon"><hako-icon name="lock" :size="19" :color="theme.accent" /></view>
					<view class="grow"><view class="strong">谁能看到我的记录？</view>个人行程、地图草稿和备注仅自己可见，游客的草稿和备注仅存本机。双人想去清单、双人行程及带入的备注会与另一半共享。公开评论对所有人可见。</view>
				</view>
				<view class="row">
					<view class="center notice-icon"><hako-icon name="glints" :size="19" :color="theme.accent" /></view>
					<view class="grow"><view class="strong">AI 推荐与攻略导入</view>优化顺序仅发送编号、距离和时间约束。登录后导入会提交攻略文字和城市，并向腾讯查询地点。请先移除个人信息。</view>
				</view>
			</view>
			<button v-if="agreed" hover-class="none" class="pill" @click="close">知道了</button>
			<button v-else hover-class="none" class="pill" @click="agreeAndContinue">同意并继续</button>
			<button v-if="!agreed" hover-class="none" class="full center touch hint" @click="back">不同意，返回</button>
		</hako-sheet>

		<hako-sheet travel v-if="sheet === 'place' && point" :title="custom ? '标记新地点' : '地点详情'" @close="close">
			<view class="place-sheet">
				<image v-if="!custom && placeCover(point)" class="trip-cover" mode="aspectFill" :src="placeCover(point)" @error="forgetCover(point)" />
				<view v-if="custom" class="row field place-input-row">
					<hako-icon name="pin" :size="18" :color="theme.accent" />
					<input class="grow" v-model="point.name" maxlength="80" :placeholder="resolvingPin ? '正在识别位置名称…' : '给这个地点起个名字'" />
					<hako-icon name="edit" :size="17" color="#71717a" />
				</view>
				<view v-else class="headline">{{ point.name }}</view>
				<view class="between place-meta">
					<text class="hint grow">
						{{ resolvingPin ? '正在通过腾讯位置服务解析地址…' : (point.address && point.address !== '地图选点' ? point.address : '坐标 ' + point.latitude.toFixed(4) + ', ' + point.longitude.toFixed(4)) }}
					</text>
					<button hover-class="none" class="row touch small accent" @click="openLocation(point)">
						<hako-icon name="plane" :size="14" :color="theme.accent" />导航
					</button>
				</view>
				<view v-if="custom && pinError" class="row">
					<text class="grow hint">{{ pinError }}，可手动填写名称。</text>
					<button class="touch accent" @click="pin(point)">重试</button>
				</view>
				<view v-if="custom && nearbySuggestions.length" class="nearby-picks">
					<view class="hint nearby-label">附近地点</view>
					<scroll-view scroll-x :show-scrollbar="false" class="nearby-rail">
						<view class="row nearby-row">
							<button
								v-for="poi in nearbySuggestions"
								:key="poi.id"
								hover-class="none"
								class="nearby-chip"
								@click="applyNearbyPoi(poi)"
							>
								{{ poi.name }}
							</button>
						</view>
					</scroll-view>
				</view>
				<view class="row place-status">
					<hako-icon :name="store.hasWish(point) ? 'heartOn' : 'heart'" :size="16" color="#ee6a80" />{{ store.intent(point) }}
				</view>
				<view class="row place-actions">
					<button hover-class="none" class="pill soft grow" :disabled="store.busy || !point.name.trim()" @click="wish(point)">
						<hako-icon name="heart" :size="17" :color="theme.accent" />{{ store.hasWish(point) ? '取消想去' : '我想去' }}
					</button>
					<button hover-class="none" class="pill grow" :disabled="store.busy || !point.name.trim()" @click="insert(stop(point))">
						<hako-icon name="add" :size="17" color="#fff" />加入行程
					</button>
				</view>
			</view>
		</hako-sheet>

		<apply-trip-sheet
			v-if="sheet === 'apply'"
			:pending="pending"
			:default-title="applyTitle"
			@close="close"
			@saved="onTripSaved"
		/>

		<text-import-sheet
			v-if="sheet === 'import'"
			:region="store.destination.name"
			:center="wishFocus || store.cityPoint || store.userPoint"
			confirm-text="下一步"
			@close="close"
			@import="importToTrip"
		/>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, watch } from 'vue'
	import { onHide, onLoad, onPageScroll, onReachBottom, onShow, onUnload } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoJourneyNav from '@/components/hako-journey-nav/hako-journey-nav.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { useTheme } from '@/composables/useTheme'
	import { useAuthStore } from '@/stores/auth'
	import { useSpace } from '@/stores/space'
	import { account, back } from '@/utils/navigation'
	import type { Day, Place, Point, Stop, Trip } from './api'
	import { choose, openLocation, toast } from './actions'
	import { loadVisitedKeys, visitSet, visitKey } from './trip-local'
	import { forgetCover, placeCover, tripScene } from './breeze'
	import type { Destination } from './discover'
	import { emptyDay, partitionWishes, period, placeKey, stop, tripLifecycle } from './guide'
	import { defaultCity, openTripPage } from './map-directory'
	import { acceptTravelNotice, travelNoticeAccepted as agreed } from './notice'
	import { useTravelStore } from './store'
	import {
		formatDistance,
		formatQQMapError,
		isQQMapSupported,
		mapUnavailableReason,
		reverseGeocode,
		searchNearby,
		straightMeters,
		suggestPlaces,
		type PoiPlace
	} from './qqmap'
	import ApplyTripSheet from './apply-trip-sheet.vue'
	import CityFeed from './city-feed.vue'
	import DestinationSheet from './destination-sheet.vue'
	import PlaceThumb from './place-thumb.vue'
	import SpotNotes from './spot-notes.vue'
	import TravelMap from './travel-map.vue'
	import TravelMast from './travel-mast.vue'
	import TravelPrompt from './travel-prompt.vue'
	import TextImportSheet, { type ImportedStop } from './text-import-sheet.vue'

	type Tab = 'discover' | 'map' | 'trips'

	const space = useSpace()
	const auth = useAuthStore()
	const store = useTravelStore()
	const { theme } = useTheme()

	const scrolled = ref(false)
	onPageScroll(({ scrollTop }) => { scrolled.value = scrollTop > 0 })

	const tab = ref<Tab>('discover')
	const sheet = ref('')
	const search = ref('')
	const personal = ref(true)
	const both = ref(false)
	const showAllCities = ref(false)
	const bottom = ref(0)
	const cityFeed = ref<InstanceType<typeof CityFeed>>()
	onReachBottom(() => { bottom.value++ })

	const point = ref<Place>()
	const custom = ref(false)
	const resolvingPin = ref(false)
	const pinError = ref('')
	const nearbySuggestions = ref<PoiPlace[]>([])
	let pinTicket = 0

	const pending = ref<Day[]>([])
	const applyTitle = ref('')

	const nearbyCategories = [
		{ label: '附近美食', short: '美食', keyword: '美食' },
		{ label: '热门景点', short: '景点', keyword: '景点' },
		{ label: '酒店住宿', short: '酒店', keyword: '酒店' },
		{ label: '咖啡甜品', short: '咖啡', keyword: '咖啡甜品' }
	]
	const viewport = uni.getWindowInfo()
	let headerHeight = 88
	// #ifdef MP-WEIXIN
	const capsule = uni.getMenuButtonBoundingClientRect()
	headerHeight = Math.ceil(capsule.top + capsule.height / 2 + 28)
	// #endif
	const exploring = computed(() => tab.value === 'map' && personal.value)
	const nearby = ref(true)
	const tray = ref<'low' | 'normal' | 'high'>('normal')
	const trayHeight = computed(() => {
		const safe = viewport.safeAreaInsets?.bottom || 0
		const height = viewport.windowHeight
		if (tray.value === 'low') return 164 + safe
		if (tray.value === 'high') return Math.max(258, height - headerHeight - 175)
		return Math.max(270 + safe, Math.round(height * .44))
	})
	function showNearby(value: boolean) {
		nearby.value = value
		if (tray.value === 'low') tray.value = 'normal'
	}
	let dragStart = 0
	function dragTray(y: number) {
		if (Math.abs(y - dragStart) < 24) return
		tray.value = y < dragStart
			? (tray.value === 'low' ? 'normal' : 'high')
			: (tray.value === 'high' ? 'normal' : 'low')
	}
	async function locateMap() {
		const city = await store.locate(true)
		if (city && city.id !== store.destination.id) selectCity(city)
		if (!store.userPoint) toast(store.locationHint)
	}

	const poiQuery = ref('')
	const activePoiCat = ref('')
	const activePoiId = ref('')
	const poiResults = ref<PoiPlace[]>([])
	const poiBusy = ref(false)
	const poiError = ref('')
	const pendingRedirect = ref('')
	let poiTicket = 0
	let poiTimer: ReturnType<typeof setTimeout> | undefined

	const findingCity = computed(() => store.locating && !search.value && tab.value === 'discover')

	const tripCards = computed(() => store.trips
		.map(t => {
			const stops = t.days.flatMap(d => d.stops)
			const status = tripLifecycle(t.startDate, t.days.length)
			const today = status.activeDayIndex
			const visits = today === null ? null : visitSet(t.days, loadVisitedKeys(t.id))
			const next = today === null ? null : t.days[today].stops.find(s => !visits?.has(visitKey(today, s.place)))
			return {
				trip: t,
				cover: tripScene(t),
				status,
				count: stops.length,
				dates: period(t.startDate, t.days.length),
				preview: today !== null && t.days[today].stops.length ? (next ? '下一站 · ' + next.place.name : '今日已完成') : stops.slice(0, 4).map(s => s.place.name).join(' → ')
			}
		})
		.sort((a, b) => {
			if (a.status.rank !== b.status.rank) return a.status.rank - b.status.rank
			if (a.status.phase === 'upcoming') return a.status.daysUntil - b.status.daysUntil
			return b.trip.updatedAt.localeCompare(a.trip.updatedAt)
		}))
	const latest = computed(() => tripCards.value[0])
	const bannerDate = computed(() => latest.value && period(latest.value.trip.startDate, latest.value.trip.days.length)
		.replace(/\d{4}-/g, '').replace(/-/g, '.'))

	const wishFiltered = computed(() =>
		store.wishes.filter(p => !both.value || (store.hasWish(p) && store.hasWish(p, false)))
	)
	const wishPartition = computed(() => partitionWishes(wishFiltered.value, store.cityPoint))
	const displayedWishes = computed(() =>
		showAllCities.value || !wishPartition.value.remote.length
			? wishFiltered.value
			: wishPartition.value.local
	)
	const wishDay = computed(() => ({
		...emptyDay(),
		stops: displayedWishes.value.map(p => stop(p))
	}))
	const wishFocus = computed(() =>
		wishDay.value.stops.find(s => point.value && placeKey(s.place) === placeKey(point.value))?.place
		|| wishDay.value.stops[0]?.place
	)

	let refreshTimer: ReturnType<typeof setInterval> | undefined
	function stopRefresh() {
		clearInterval(refreshTimer)
		refreshTimer = undefined
	}

	onLoad(q => {
		// 兼容旧链接参数：已同意说明则直接中转，未同意则暂存并在同意后自动续跳
		if (q?.tripId) {
			const dayParam = Number(q.day) ? `&day=${Number(q.day)}` : ''
			const targetUrl = `/subpackages/travel/trip?tripId=${encodeURIComponent(q.tripId)}${dayParam}`
			if (agreed.value) {
				openTripPage(q.tripId, Number(q.day) || 0, true)
				return
			}
			pendingRedirect.value = targetUrl
		} else if (q?.atlas) {
			const mapId = q.mapId || '105'
			const cityId = q.cityId || (mapId === '105' ? defaultCity.id : '')
			const spot = Number(q.spot) || 0
			const targetUrl = `/subpackages/travel/atlas?atlas=${encodeURIComponent(q.atlas)}&cityId=${encodeURIComponent(cityId)}&mapId=${encodeURIComponent(mapId)}&spot=${spot}`
			if (agreed.value) {
				uni.redirectTo({ url: targetUrl })
				return
			}
			pendingRedirect.value = targetUrl
		}
		if (q?.tab === 'map' || q?.tab === 'trips') change(q.tab)
		if (q?.personal === '1') {
			tab.value = 'map'
			personal.value = true
		}
	})

	function agreeAndContinue() {
		acceptTravelNotice()
		if (pendingRedirect.value) {
			const target = pendingRedirect.value
			pendingRedirect.value = ''
			uni.redirectTo({ url: target })
		}
	}

	watch([agreed, tab], () => {
		if (agreed.value && tab.value === 'discover') {
			store.autoLocateOnce()
		}
	}, { flush: 'pre' })

	onShow(() => {
		if (agreed.value && tab.value === 'discover') store.autoLocateOnce()
		if (!sheet.value) void store.refreshTrips()
		stopRefresh()
		refreshTimer = setInterval(() => {
			if (!sheet.value && tab.value === 'map' && personal.value) {
				void store.refreshBoardSilently()
			}
		}, 15000)
	})
	onHide(stopRefresh)
	onUnload(() => {
		stopRefresh()
		poiTicket++
		pinTicket++
		clearTimeout(poiTimer)
	})

	function close() {
		pinTicket++
		pinError.value = ''
		sheet.value = ''
		nearbySuggestions.value = []
		resolvingPin.value = false
	}
	function top() { uni.pageScrollTo({ scrollTop: 0, duration: 0 }) }

	function change(next: Tab) {
		tab.value = next
		search.value = ''
		if (next === 'map') personal.value = true
		top()
	}

	function selectCity(item: Destination) {
		store.selectCity(item)
		search.value = ''
		showAllCities.value = false
		clearPoiSearch()
		top()
		close()
	}

	async function manualLocate() {
		const city = await store.locate(true)
		if (city && sheet.value === 'city') selectCity(city)
	}

	function browseSearch() {
		const term = search.value
		tab.value = 'map'
		personal.value = false
		search.value = term
		top()
	}

	function browseWishes() {
		if (both.value) {
			both.value = false
			return
		}
		if (wishPartition.value.remote.length && !showAllCities.value) {
			showAllCities.value = true
			return
		}
		personal.value = false
	}

	function importToTrip(_places: Place[], richStops: ImportedStop[]) {
		sheet.value = ''
		const maxDay = Math.min(29, Math.max(0, ...richStops.map(s => s.day)))
		const days: Day[] = Array.from({ length: maxDay + 1 }, () => emptyDay())
		for (const item of richStops) {
			const bucket = days[Math.min(maxDay, Math.max(0, item.day))]
			if (bucket.stops.length < 20) {
				bucket.stops.push({ place: item.place, minutes: item.minutes, at: item.at, note: item.note })
			}
		}
		openApply(days, store.destination.name + '旅行攻略')
	}

	function openFootprints() {
		const url = '/subpackages/travel/footprints'
		if (getCurrentPages().length >= 9) uni.redirectTo({ url })
		else uni.navigateTo({ url })
	}

	function openLedger() {
		uni.navigateTo({ url: '/subpackages/ledger/index' })
	}

	function goBack() {
		if (sheet.value) close()
		else if (exploring.value && poiQuery.value) clearPoiSearch()
		else if (tab.value === 'map' && !personal.value) change('map')
		else if (search.value.trim()) search.value = ''
		else return back()
		top()
	}

	function openCollections() {
		const url = '/subpackages/travel/collections'
		if (getCurrentPages().length >= 9) uni.redirectTo({ url })
		else uni.navigateTo({ url })
	}

	function clearPoiSearch() {
		poiQuery.value = ''
		activePoiCat.value = ''
		activePoiId.value = ''
		poiResults.value = []
		poiError.value = ''
		poiBusy.value = false
		poiTicket++
		clearTimeout(poiTimer)
	}

	function selectPoiCategory(cat: string) {
		if (activePoiCat.value === cat) {
			clearPoiSearch()
			return
		}
		activePoiCat.value = cat
		activePoiId.value = ''
		poiQuery.value = cat
		void runPoiSearch(true)
	}

	function runPoiSearch(immediate = false) {
		const q = poiQuery.value.trim()
		const ticket = ++poiTicket
		clearTimeout(poiTimer)
		activePoiId.value = ''
		poiResults.value = []
		poiError.value = ''
		poiBusy.value = false
		if (!q) return
		showNearby(true)
		if (!isQQMapSupported) {
			poiError.value = mapUnavailableReason
			return
		}
		poiBusy.value = true
		const exec = async () => {
			const center = searchCenter.value
			try {
				let items: PoiPlace[] = []
				if (activePoiCat.value === q) {
					if (!center) {
						poiError.value = '城市位置尚未就绪，请重新定位或切换城市'
						return
					}
					items = await searchNearby(q, center, {
						distance: 8000,
						pageSize: 12
					})
				} else {
					items = await suggestPlaces(q, {
						region: store.destination.name,
						location: center,
						pageSize: 12
					})
					if (ticket === poiTicket && !items.length && center) {
						items = await searchNearby(q, center, {
							region: store.destination.name,
							distance: 15000,
							pageSize: 12
						})
					}
				}
				if (ticket !== poiTicket) return
				poiResults.value = items
				if (!items.length) poiError.value = '未找到匹配地点，试试换个关键词'
			} catch (err) {
				if (ticket !== poiTicket) return
				poiResults.value = []
				poiError.value = formatQQMapError(err)
			} finally {
				if (ticket === poiTicket) poiBusy.value = false
			}
		}
		if (immediate) void exec()
		else poiTimer = setTimeout(() => void exec(), 320)
	}

	// 手动选城后，不能继续用异地的模糊定位或第一条想去记录检索。
	const searchCenter = computed(() => {
		const city = store.cityPoint
		const user = store.userPoint
		if (city && user && straightMeters(city, user) < 60_000) return user
		return city
	})

	watch(poiQuery, val => {
		if (val === activePoiCat.value) return
		activePoiCat.value = ''
		runPoiSearch()
	})

	function poiDistance(poi: PoiPlace) {
		if (typeof poi.distance === 'number') return formatDistance(poi.distance)
		const refPoint = searchCenter.value
		return refPoint ? formatDistance(straightMeters(refPoint, poi)) : ''
	}

	function openPoiDetail(poi: PoiPlace) {
		activePoiId.value = poi.id
		point.value = {
			name: poi.name,
			address: poi.address,
			latitude: poi.latitude,
			longitude: poi.longitude
		}
		custom.value = false
		nearbySuggestions.value = []
		resolvingPin.value = false
		sheet.value = 'place'
	}

	function details(p: Place) {
		point.value = { ...p }
		custom.value = false
		nearbySuggestions.value = []
		resolvingPin.value = false
		sheet.value = 'place'
	}

	function picked(p: Place) {
		point.value = { ...p }
		custom.value = true
		nearbySuggestions.value = []
		resolvingPin.value = false
		sheet.value = 'place'
	}

	async function pin(p: Point & { name?: string }) {
		pinError.value = ''
		const initialName = p.name?.trim() || ''
		point.value = {
			latitude: p.latitude,
			longitude: p.longitude,
			name: initialName,
			address: initialName ? '' : '地图选点'
		}
		custom.value = true
		nearbySuggestions.value = []
		sheet.value = 'place'

		if (!isQQMapSupported) return
		const ticket = ++pinTicket
		resolvingPin.value = true
		try {
			const info = await reverseGeocode(p, true)
			if (ticket !== pinTicket || !point.value || sheet.value !== 'place') return
			if (!point.value.name.trim()) point.value.name = info.name
			if (info.address) point.value.address = info.address
			nearbySuggestions.value = info.pois.slice(0, 6)
		} catch (error) {
			if (ticket === pinTicket) pinError.value = formatQQMapError(error)
		} finally {
			if (ticket === pinTicket) resolvingPin.value = false
		}
	}

	function applyNearbyPoi(poi: PoiPlace) {
		point.value = {
			name: poi.name,
			address: poi.address,
			latitude: poi.latitude,
			longitude: poi.longitude
		}
	}

	async function wish(p: Place) {
		if (await store.toggleWish(p)) close()
	}

	function insert(s: Stop) {
		const name = s.place.name.trim()
		if (!name) return toast('请填写地点名称')
		openApply([{ ...emptyDay(), stops: [{ ...s, place: { ...s.place, name } }] }], name + '之旅')
	}

	function openApply(plan: Day[] = [], name = '') {
		if (space.demo) return toast('预览模式不保存，登录后使用')
		if (!auth.signedIn) return account('login', 'resume=1')
		pending.value = plan
		applyTitle.value = name
		sheet.value = 'apply'
	}

	function onTripSaved(saved: Trip, startDay: number) {
		close()
		tab.value = 'trips'
		openTripPage(saved, startDay)
	}

	usePullRefresh(async () => {
		if (!sheet.value) await Promise.all([store.refreshTrips(), cityFeed.value?.refresh()])
	})
</script>

<style scoped>
	@import './travel.css';
	.ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.locked { height: 80vh; overflow: hidden; pointer-events: none; }
	.travel-header.overlay { height: 0; background: transparent; }
	.top-bar { position: relative; }
	.raised .top-bar { background: rgba(245, 245, 245, 0.94); backdrop-filter: blur(16px); box-shadow: 0 2px 10px rgba(15, 23, 42, 0.05); }
	.travel .city {
		position: absolute; z-index: 3; left: 56px; bottom: 0; height: 44px; max-width: 42%;
		padding: 0 10px 0 9px; gap: 4px; font-size: 14px; font-weight: 650; color: #18181b;
		background: rgba(255, 255, 255, 0.92); backdrop-filter: blur(12px);
		border: 1px solid rgba(255, 255, 255, 0.95);
		border-radius: 999px; box-shadow: 0 2px 10px rgba(24, 24, 27, 0.08);
	}
	.city .ellipsis { min-width: 0; }
	.body { position: relative; background: #f5f5f5; padding: 0 16px calc(120px + env(safe-area-inset-bottom)); }
	.body.personal { position: fixed; inset: 0; padding: 0; margin: auto; max-width: 480px; overflow: hidden; }
	.body.archive { margin: 0; padding-top: 12px; }
	.explore-bar { position: absolute; top: var(--header); left: 16px; right: 16px; z-index: 3; }
	.explore-search { height: 48px; padding: 0 12px 0 16px; border-radius: 999px; background: white; box-shadow: 0 3px 14px rgba(24,24,27,.08); }
	.explore-search input { height: 100%; font-size: 14px; }
	.explore-search .touch { font-size: 14px; font-weight: 600; }
	.travel .poi-cat-row { gap: 5px; margin-top: 4px; }
	.travel .cat-pill {
		height: 44px; line-height: 34px; padding: 0 4px; text-align: center; font-size: 13px; font-weight: 600;
		background: white; border-radius: 999px; border: 5px solid transparent; border-width: 5px 0; background-clip: padding-box;
	}
	.travel .cat-pill.active { background-color: var(--accent); color: white; }
	.travel .import-link { padding: 0 12px; height: 44px; border: 5px solid transparent; border-width: 5px 0; border-radius: 999px; font-size: 13px; color: var(--accent); background: var(--tint); background-clip: padding-box; font-weight: 600; }
	.tray-handle { width: 100%; height: 32px; }
	.tray-handle::before { position: absolute; content: ''; inset: -6px 0; }
	.explore-tray {
		position: absolute; bottom: 0; left: 0; right: 0; z-index: 4; display: flex; flex-direction: column;
		background: white; border-radius: 28px 28px 0 0; padding: 0 16px max(84px, calc(70px + env(safe-area-inset-bottom))); box-sizing: border-box;
		box-shadow: 0 -3px 14px rgba(24,24,27,.06);
	}
	.tray-head { flex: none; padding: 0 0 4px; touch-action: none; }
	.grip { width: 38px; height: 5px; margin: auto; border-radius: 6px; background: #d4d4d8; }
	.tray-tabs { margin-top: 4px; color: #71717a; }
	.tray-tabs .current { color: #18181b; font-size: 18px; font-weight: 700; }
	.tray-body { flex: 1; min-height: 0; height: 0; overflow: hidden; }
	.tray-spacer { height: 12px; }
	.travel .poi-card, .travel .pair-tip, .wish-card { width: 100%; padding: 12px 0; text-align: left; gap: 12px; border-bottom: 1px solid #f4f4f5; }
	.poi-icon { width: 44px; height: 44px; background: #fff1df; border-radius: 50%; flex: none; }
	.poi-card.active .strong { color: var(--accent); }
	.pair-tip .hint, .wish-copy .hint, .poi-card .hint { margin-top: 4px; }
	.wish-copy { text-align: left; }
	.wish-add { flex: none; }
	.place-sheet { display: flex; flex-direction: column; gap: 10px; }
	.place-meta button { flex: none; }
	.travel .place-input-row { gap: 10px; margin: 0; }
	.place-sheet .trip-cover { width: 100%; height: 140px; border-radius: 18px; }
	.travel .place-actions .soft { border: 1px solid #e4e4e7; background: white; color: #18181b; }
	.place-meta { gap: 8px; padding: 0 2px; }
	.nearby-picks { display: flex; flex-direction: column; gap: 6px; }
	.nearby-label { font-size: 12px; }
	.nearby-rail { white-space: nowrap; }
	.nearby-row { gap: 6px; }
	.nearby-chip {
		flex: none; min-height: 44px; padding: 0 12px; border-radius: 999px;
		background: #f4f4f5; border: 1px solid #e4e4e7; color: #27272a; font-size: 12.5px; font-weight: 500;
	}
	.place-status {
		display: inline-flex; align-self: flex-start;
		padding: 4px 10px; border-radius: 999px;
		background: #f4f4f5; color: #52525b; font-size: 12px; font-weight: 500;
	}
	.place-actions { gap: 10px; margin-top: 4px; }
	.terms { display: flex; flex-direction: column; gap: 14px; margin: 4px 0 22px; }
	.terms .row { align-items: flex-start; gap: 12px; font-size: 13px; line-height: 1.65; color: #52525b; }
	.terms .strong { color: #18181b; font-size: 15.5px; margin-bottom: 3px; }
	.notice-icon { width: 34px; height: 34px; flex: none; border-radius: 50%; background: var(--tint); }
	.scenic { margin-top: -7px; border-radius: 24px 24px 0 0; }
	.scenic .search { transform: translateY(-18px); margin-bottom: -4px; }
	.travel .entries { gap: 12px; }
	.travel .entry { flex: 1; min-width: 0; margin: 0; position: relative; height: 72px; background: white; border-radius: 20px; text-align: left; overflow: hidden; }
	.entry image { position: absolute; right: 0; top: 0; width: 60%; height: 100%; }
	.entry-copy { position: relative; padding: 0 14px; height: 100%; display: flex; flex-direction: column; justify-content: center; background: linear-gradient(90deg,#fff 40%,rgba(255,255,255,0) 90%); }
	.entry-copy .hint { font-size: 12px; margin-top: 4px; }
	.catalog-title { padding: 8px 16px 16px; }
	.catalog-title .headline, .trip-heading .headline { font-size: 26px; }
	.search {
		position: relative;
		padding: 0 16px;
		margin-bottom: 8px;
		height: 48px;
		background: #ffffff;
		border: 1px solid rgba(15, 23, 42, 0.04);
		border-radius: 999px;
		box-shadow: 0 3px 14px rgba(24,24,27,.06);
	}
	.search .query { padding: 0; }
	.search .saved-notes { flex: none; font-size: 14px; font-weight: 600; color: var(--accent); gap: 5px; padding-left: 14px; position: relative; }
	.saved-notes::before { content: ''; position: absolute; left: 0; height: 20px; border-left: 1px solid #e4e4e7; }
	.travel .banner {
		width: 100%; padding: 12px 0 12px 12px; gap: 12px; text-align: left;
		border-radius: 22px; background: #ffffff; border: 1px solid rgba(15, 23, 42, 0.04);
		box-shadow: 0 6px 20px rgba(15, 23, 42, 0.055); margin: 12px 0 0;
	}
	.banner .thumb { width: 52px; height: 52px; }
	.banner .strong { font-size: 16px; }
	.phase-tag {
		flex: none; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 650;
	}
	.phase-tag.ongoing { background: #dcfce7; color: #15803d; }
	.phase-tag.upcoming { background: #dbeafe; color: #1d4ed8; }
	.phase-tag.completed { background: #f4f4f5; color: #71717a; }
	.trip-badges { gap: 6px; margin-bottom: 6px; flex-wrap: wrap; }
	.trip.completed { opacity: .82; }
	.banner-info { margin-top: 6px; font-size: 12px; color: #71717a; gap: 4px; }
	.resume { width: 96px; border-left: 1px dashed #e4e4e7; min-height: 54px; font-weight: 650; font-size: 13px; gap: 3px; flex: none; }
	.section { font-size: 17px; font-weight: 700; color: #18181b; margin: 12px 0 6px; min-height: 44px; }
	.travel .section button { font-weight: 500; font-size: 13px; gap: 4px; }
	.full { width: 100%; }
	.trip-heading { margin-bottom: 12px; }
	.trip-heading .refresh { width: 44px; height: 44px; }
	.trip-heading .create { padding: 0 16px; height: 44px; font-size: 14px; }
	.trip {
		display: flex; align-items: center; gap: 12px; width: 100%; text-align: left;
		padding: 14px; margin-bottom: 10px; border-radius: 22px; background: #ffffff;
		border: 1px solid rgba(15, 23, 42, 0.04);
		box-shadow: 0 5px 20px rgba(15, 23, 42, 0.05); box-sizing: border-box;
	}
	.trip.featured { position: relative; gap: 0; flex-direction: column; align-items: stretch; padding: 0; overflow: hidden; }
	.trip-cover { width: 62px; height: 62px; border-radius: 16px; flex: none; background: #f4f4f5; }
	.trip.featured .trip-cover { width: 100%; height: clamp(112px, 33vw, 164px); border-radius: 0; }
	.trip.featured > .grow { position: static; padding: 14px 16px 12px; }
	.featured .phase-tag { position: absolute; top: 14px; left: 14px; padding: 5px 10px; background: rgba(255,255,255,.96); font-size: 12px; box-shadow: 0 2px 10px #0d20351a; }
	.featured .trip-meta .strong { font-size: 20px; line-height: 1.4; }
	.audience { display: inline-flex; font-size: 12px; color: #52525b; background: #f4f4f5; padding: 3px 8px; border-radius: 999px; }
	.trip-meta { display: flex; flex-direction: column; gap: 3px; }
	.trip-meta .strong { font-size: 16.5px; color: #18181b; }
	.perforation { margin-top: 12px; padding-top: 10px; border-top: 1px dashed #dce1e9; font-size: 14px; gap: 6px; }
	.first-trip {
		display: flex; flex-direction: column; align-items: center; text-align: center;
		padding: 22px 20px 24px; border-radius: 24px; background: #ffffff;
		border: 1px solid rgba(24, 24, 27, 0.045); box-shadow: 0 3px 16px rgba(24, 24, 27, 0.04);
	}
	.first-illus { width: 220px; height: 142px; margin-bottom: 8px; }
	.first-trip .headline { font-size: 18px; color: #18181b; }
	.first-trip .hint { margin: 6px 0 18px; font-size: 13px; }
	.first-trip .pill { width: 196px; margin: auto; }
	.trip-links {
		margin-top: 12px; background: #ffffff; border-radius: 22px; padding: 4px 14px;
		border: 1px solid rgba(24, 24, 27, 0.045); box-shadow: 0 3px 16px rgba(24, 24, 27, 0.04);
	}
	.link-row {
		width: 100%; padding: 12px 2px; gap: 10px; text-align: left;
		border-bottom: 1px solid #f4f4f5; box-sizing: border-box;
	}
	.link-row:last-child { border-bottom: none; }
	.link-main { gap: 12px; min-width: 0; }
	.link-icon { width: 42px; height: 42px; border-radius: 50%; flex: none; }
	.link-copy { min-width: 0; }
	.link-title { font-size: 14.5px; font-weight: 600; color: #18181b; line-height: 1.3; }
	.link-sub { font-size: 12px; color: #71717a; margin-top: 2px; line-height: 1.35; }
	.notice { display: block; width: 100%; text-align: center; margin-top: 16px; }
	.group-label { color: #52525b; font-size: 14px; font-weight: 600; margin: 18px 0 8px; }
	.shortcuts { margin: 12px 0 18px; }
	.shortcuts .foot-link { background: white; font-weight: 600; border-radius: 999px; }
	.blank-trip { width: 100%; margin: 8px auto 0; font-weight: 600; }
	.continue-link { flex: none; font-weight: 600; }
	.scenic .search { box-shadow: 0 4px 12px #18181b0a; }
	.travel .tray-tabs { gap: 12px; }
	.travel .tray-tabs .touch { min-width: 44px; text-align: left; }
	.travel .tray-body .poi-card { min-height: 66px; padding: 10px 0; }
</style>
