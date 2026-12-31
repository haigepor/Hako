<template>
	<view class="journey" :class="{ divided: splitMode, compact: !current || !current.stops.length }" :style="{ '--header': headerHeight + 'px', '--accent': theme.accent, '--tint': theme.tint, '--soft': theme.accent + '16' }">
		<view v-if="!splitMode" class="summary">
			<image class="summary-art" :src="cover" mode="aspectFill" aria-hidden="true" />
			<view class="summary-fade" />
			<view class="trip-info">
				<view class="headline ink">{{ trip.title }}</view>
				<view class="row trip-meta">
					<text>{{ period(trip.startDate, days.length).replace(/-/g, '.') }}</text>
					<view class="row audience">
						<hako-icon :name="trip.spaceId ? 'users' : 'lock'" :size="13" color="#52525b" />
						<text>{{ trip.spaceId ? '双人' : '个人' }}</text>
					</view>
				</view>
			</view>
			<button class="center edit-trip-btn" hover-class="none" aria-label="编辑行程" @click="editTitle">
				<hako-icon name="edit" :size="17" color="#18181b" />
			</button>
		</view>
		<view class="sheet">
			<scroll-view v-if="days.length > 1" class="day-tabs" scroll-x :show-scrollbar="false" :scroll-into-view="'day-' + (days.length > 3 && index > 0 ? index + 1 : 0)">
				<view class="day-rail">
					<button hover-class="none" id="day-0" class="center overview" :aria-selected="index === -1" :class="{ chosen: index === -1 }" @click="selectDay(-1)">
						<hako-icon name="map" :size="15" :color="index === -1 ? '#fff' : '#71717a'" />全览
					</button>
					<button hover-class="none" v-for="(day, i) in days" :key="i" :id="'day-' + (i + 1)" class="center day-tab" :class="{ chosen: index === i }"
						:aria-label="'第' + (i + 1) + '天，' + day.stops.length + '站'" :aria-selected="index === i" @click="selectDay(i)">
						<text>第 {{ i + 1 }} 天</text>
						<text class="tab-date">{{ nextDate(trip.startDate, i).slice(5).replace('-', '.') }}</text>
					</button>
				</view>
			</scroll-view>

			<view v-if="hasPlaces && showMap" class="map-card">
				<view class="map-section" :class="{ pinned: splitMode }">
					<view class="map-frame">
						<travel-map
							map-id="travel-journey"
							:days="shown"
							:day-index="index"
							:route="routePlan"
							:active-key="focusedKey"
							:user-location="store.userPoint"
							:split="splitMode"
							@select="onMapSelect"
							@locate="store.locate(false)"
						/>
					</view>
					<view v-if="hasLine && current" class="route-panel">
						<view class="row mode-bar">
							<button hover-class="none" class="center mode-chip" :class="{ active: !routeMode }" @click="selectRouteMode(null)">直线</button>
							<button
								v-for="m in TRAVEL_MODES"
								:key="m.id"
								hover-class="none"
								class="center mode-chip"
								:class="{ active: routeMode === m.id }"
								:disabled="routeLoading"
								@click="selectRouteMode(m.id)"
							>
								<text>{{ m.label }}</text>
							</button>
						</view>
						<view v-if="routeLoading" class="hint route-summary">正在通过腾讯位置服务规划{{ modeLabel(routeMode || 'driving') }}路线…</view>
						<view v-else-if="routePlan" class="row route-summary">
							<text class="strong accent">{{ modeLabel(routePlan.mode) }}约 {{ formatDuration(routePlan.minutes) }} · {{ formatDistance(routePlan.meters) }}</text>
							<text v-if="routePlan.transitSummary" class="hint ellipsis grow">{{ routePlan.transitSummary }}</text>
							<text v-else-if="routePlan.partialFallback" class="hint">部分路段按直线估算</text>
						</view>
						<view v-else-if="routeError" class="row route-summary">
							<text class="hint grow">{{ routeError }}</text>
							<button hover-class="none" class="accent small touch" @click="routeMode && selectRouteMode(routeMode)">重试</button>
						</view>
					</view>
				</view>
			</view>
			<view v-if="current && !splitMode" class="toolbox-grid">
				<button hover-class="none" class="tool-cell" @click="form = 'packing'">
					<view class="center tool-icon">
						<hako-icon name="case" :size="18" :color="theme.accent" />
					</view>
					<text class="tool-label">行李清单</text>
				</button>
				<button v-if="trip.spaceId" hover-class="none" class="tool-cell" @click="form = 'expenses'">
					<view class="center tool-icon">
						<hako-icon name="wallet" :size="18" :color="theme.accent" />
					</view>
					<text class="tool-label">账本花销</text>
				</button>
				<button v-else hover-class="none" class="tool-cell" @click="origin">
					<view class="center tool-icon">
						<hako-icon name="pin" :size="18" :color="theme.accent" />
					</view>
					<text class="tool-label">住宿起点</text>
				</button>
				<button hover-class="none" class="tool-cell" :disabled="!totalStops" @click="form = 'poster'">
					<view class="center tool-icon">
						<hako-icon name="share" :size="18" :color="theme.accent" />
					</view>
					<text class="tool-label">导出路书</text>
				</button>
				<button hover-class="none" class="tool-cell" @click="form = 'import'">
					<view class="center tool-icon">
						<hako-icon name="glints" :size="18" :color="theme.accent" />
					</view>
					<text class="tool-label">导入攻略</text>
				</button>
			</view>

			<view class="route-heading between">
				<view class="row">
					<text class="strong">{{ !current ? '每日安排' : lifecycle.activeDayIndex === index ? '今日路线' : '第 ' + (index + 1) + ' 天路线' }}</text>
					<text class="hint">{{ current ? (current.stops.length ? dayVisitedCount + ' / ' + current.stops.length + ' 已打卡' : '') : days.length + ' 天 · ' + totalStops + ' 站' }}</text>
				</view>
				<button v-if="current && hasPlaces" hover-class="none" class="center map-toggle" :aria-expanded="splitMode" @click="toggleMap">
					<hako-icon name="map" :size="16" :color="theme.accent" />{{ splitMode ? '收起地图' : '看地图' }}
				</button>
				<button v-else-if="!current" class="center map-toggle" hover-class="none" @click="add"><hako-icon name="add" :size="15" :color="theme.accent" />添加站点</button>
			</view>
			<day-itinerary-list v-if="!current" :items="overviewDays" :active-day="lifecycle.activeDayIndex" @select="selectDay" />
			<scroll-view v-else :scroll-y="splitMode" :scroll-into-view="splitMode && focusedStop ? 'station-' + focusedStop.index : ''" class="timeline-pane" :class="{ split: splitMode }">
				<button hover-class="none" v-if="current && current.origin" class="between origin-bar" @click="origin">
					<view class="row grow origin-copy">
						<hako-icon name="pin" :size="15" :color="theme.accent" />
						<text class="ellipsis">从 {{ current.origin.name }} 出发{{ current.loop ? ' · 结束后返回' : '' }}</text>
					</view>
					<text class="accent small origin-edit">修改 ›</text>
				</button>
				<view v-if="current && current.origin && current.stops.length" class="row origin-connector">
					<view class="row dist-chip" :class="{ real: hasOriginLeg }">
						<hako-icon name="down" :size="13" :color="hasOriginLeg ? theme.accent : '#a1a1aa'" />
						<text>出发至第 1 站 · {{ originLegCaption }}</text>
					</view>
				</view>

				<view v-for="(day, d) in shown" :key="d" class="day-list" :style="{ '--day': dayColor(theme.accent, index) }">
					<view v-if="!day.stops.length && current" class="unplanned">
						<image src="/subpackages/travel/static/illus-footprints.jpg" mode="aspectFit" aria-hidden="true" />
						<view class="strong">这一天还没安排地点</view>
						<view class="hint">{{ wishes.length ? '可直接搜真实地点、粘贴攻略批量识点，或从想去清单勾选。' : '搜索景点、餐厅或粘贴攻略文字，添加第一站开启规划。' }}</view>
						<view class="row empty-actions">
							<button class="pill soft" :disabled="busy" hover-class="none" @click="form = 'import'"><hako-icon name="glints" :size="17" :color="theme.accent" />导入攻略</button>
							<button class="pill" :disabled="busy" hover-class="none" @click="add"><hako-icon name="add" :size="18" color="#fff" />添加站点</button>
						</view>
					</view>
					<view v-for="(s, i) in day.stops" :key="i" :id="current ? 'station-' + i : 'station-' + d + '-' + i" class="station" :class="{ linked: i + 1 < day.stops.length, focused: focusedKey === placeKey(s.place), visited: isVisitedStop(s.place) }">
						<button hover-class="none" class="center num" :aria-label="'在地图定位：' + s.place.name" @click.stop="focusOnStop(s.place, d, i)">
							<text>{{ i + 1 }}</text>
						</button>
						<view class="stop-card">
							<button hover-class="none" class="stop-main" @click="inspect(s.place, d, i)">
								<view class="row spot-head">
									<text class="strong spot-title">{{ s.place.name }}</text>
									<text v-if="nextStopCard && nextStopCard.index === i" class="cat-badge">下一站</text>
								</view>
								<view class="timing ellipsis">
									<text v-if="s.at">{{ s.at }} · </text>{{ stay(s.minutes) }} · {{ stopCategory(s).label }}
								</view>
								<view v-if="s.note && !splitMode" class="memo-text">{{ s.note }}</view>
							</button>
							<view class="stop-foot">
								<button v-if="nextStopCard && nextStopCard.index === i && !reordering && !splitMode" hover-class="none" class="center nav-pill" @click.stop="openLocation(s.place)">
									<hako-icon name="plane" :size="15" color="#fff" />导航
								</button>
								<button v-if="!reordering" hover-class="none" class="center checkin-pill" :class="{ done: isVisitedStop(s.place) }" @click.stop="toggleVisitedStop(s.place)">
									<hako-icon v-if="isVisitedStop(s.place)" name="check" :size="12" color="#15803d" />
									<text>{{ isVisitedStop(s.place) ? '已打卡' : '打卡' }}</text>
								</button>
								<view v-if="reordering && current && !splitMode" class="row foot-right">
									<button class="center move-pill" hover-class="none" :disabled="busy || i === 0" aria-label="上移一站" @click="quickMove(i, -1)">
										<view class="up"><hako-icon name="down" :size="14" :color="i === 0 ? '#d4d4d8' : theme.accent" /></view>
										<text>上移</text>
									</button>
									<button class="center move-pill" hover-class="none" :disabled="busy || i === day.stops.length - 1" aria-label="下移一站" @click="quickMove(i, 1)">
										<hako-icon name="down" :size="14" :color="i === day.stops.length - 1 ? '#d4d4d8' : theme.accent" />
										<text>下移</text>
									</button>
								</view>
							</view>
						</view>
						<view v-if="day.stops[i + 1]" class="row connector">
							<view class="row dist-chip" :class="{ real: hasRealLeg(i) }">
								<hako-icon name="down" :size="12" :color="hasRealLeg(i) ? theme.accent : '#a1a1aa'" />
								<text>{{ legCaption(i, s.place, day.stops[i + 1].place) }}</text>
							</view>
						</view>
					</view>
					<template v-if="current && current.origin && current.loop && current.stops.length">
						<view class="row connector">
							<view class="row dist-chip" :class="{ real: hasReturnLeg }">
								<hako-icon name="down" :size="12" :color="hasReturnLeg ? theme.accent : '#a1a1aa'" />
								<text>返回起点 · {{ returnLegCaption }}</text>
							</view>
						</view>
						<button hover-class="none" class="between return-bar" @click="origin">
							<view class="row grow origin-copy">
								<view class="center return-badge">返</view>
								<text class="ellipsis">{{ current.origin.name }}</text>
							</view>
							<text class="hint small">已设往返</text>
						</button>
					</template>
				</view>

				<view v-if="current && !splitMode && (trip.spaceId || current.stops.length > 1 || undo)" class="row heading-tools">
					<button v-if="trip.spaceId" hover-class="none" class="center mini-action" @click="origin">起点</button>
					<button v-if="current.stops.length > 1" hover-class="none" class="center mini-action" :class="{ active: reordering }" @click="reordering = !reordering">
						{{ reordering ? '完成' : '调序' }}
					</button>
					<button v-if="current.stops.length > 1" hover-class="none" class="center mini-action" @click="suggest(false)">顺路排</button>
					<button v-if="undo" hover-class="none" class="center mini-action" @click="restore">撤销</button>
				</view>
				<hako-trip-reminder v-if="!splitMode && trip.spaceId" :space-id="trip.spaceId" :trip-id="trip.id" :version="trip.version" :title="trip.title" />
			</scroll-view>
		</view>

		<view v-if="!splitMode && !trip.spaceId && spaceId" class="between visibility">
			<view class="row hint"><hako-icon name="lock" :size="14" color="#71717a" />仅自己可见</view>
			<button hover-class="none" class="row accent touch share-trip" :disabled="busy" @click="emit('shareTrip', trip)">
				<hako-icon :name="trip.sharedId ? 'users' : 'plane'" :size="15" :color="theme.accent" />{{ trip.sharedId ? '查看双人副本' : '分享给另一半' }}
			</button>
		</view>
		<button v-if="!splitMode && trip.spaceId && blankDays && available.length" class="row planner" :disabled="busy" hover-class="none" @click="form = 'itinerary'">
			<hako-icon name="calendar" :size="20" :color="theme.accent" />
			<view class="grow"><view class="strong">从想去清单排行程</view><view class="hint">{{ available.length }} 个地点可选 · {{ blankDays }} 天待安排</view></view>
			<hako-icon name="next" :size="16" color="#71717a" />
		</button>

		<spot-notes v-if="current && !splitMode && relatedPlace" :near="relatedPlace" :places="shownPlaces" topic="攻略" />

		<view v-if="current && current.stops.length" class="row footer">
			<button hover-class="none" v-if="current && current.stops.length > 1" class="pill soft grow recommend" :disabled="busy" @click="form = 'consent'"><hako-icon name="glints" :size="17" :color="theme.accent" />优化顺序</button>
			<button hover-class="none" class="pill grow" :disabled="busy" @click="add"><hako-icon name="add" color="#fff" :size="18" />添加站点</button>
		</view>

		<itinerary-sheet v-if="form === 'itinerary' && trip.spaceId" :key="trip.version" :trip="trip" :space-id="trip.spaceId"
			:places="available" :saving="busy" @close="close" @reload="emit('reload')" @apply="applyPlan" />

		<hako-sheet travel v-if="form === 'stop' && selected" :title="selected.place.name" @close="close">
			<view class="between stop-meta-row">
				<place-thumb :place="selected.place" :size="44" />
				<view class="grow">
					<picker :disabled="busy || current.stops.length < 2" :range="stationNames" :value="position" @change="move(Number($event.detail.value) - position)">
						<view class="row stop-index">第 {{ index + 1 }} 天 · 第 {{ position + 1 }} 站<hako-icon v-if="current.stops.length > 1" name="down" :size="14" :color="theme.accent" /></view>
					</picker>
					<view v-if="selected.place.address" class="stop-addr">{{ selected.place.address }}</view>
				</view>
				<view class="row stop-head-actions">
					<button hover-class="none" class="center head-pill" :style="{ color: theme.accent }" @click="openLocation(selected.place)">
						<hako-icon name="plane" :size="13" :color="theme.accent" /><text>导航</text>
					</button>
					<button hover-class="none" v-if="spaceId" class="center head-pill" :class="{ marked: mine(selected.place) }" :style="mine(selected.place) ? { color: theme.accent, backgroundColor: theme.tint } : undefined" @click="emit('wish', selected.place)">
						<hako-icon :name="mine(selected.place) ? 'bookmarkOn' : 'bookmark'" :size="13" :color="mine(selected.place) ? theme.accent : '#52525b'" /><text>{{ mine(selected.place) ? '已想去' : '想去' }}</text>
					</button>
				</view>
			</view>
			<stop-fields :note="selected.note" :at="selected.at" :duration="duration" :signed-in="auth.signedIn" :shared="!!trip.spaceId"
				:previous="current.stops[position - 1]" :next="current.stops[position + 1]"
				@note="selected.note = $event" @at="selected.at = $event" @duration="duration = $event" />
			<view class="row order-row">
				<button hover-class="none" class="center order-btn" :disabled="busy || position <= 0" @click="move(-1)"><view class="up"><hako-icon name="down" :size="14" /></view>上移</button>
				<button hover-class="none" class="center order-btn" :disabled="busy || position >= current.stops.length - 1" @click="move(1)"><hako-icon name="down" :size="14" />下移</button>
				<picker v-if="days.length > 1" :range="dayLabels" :value="index" @change="moveDay(Number($event.detail.value))"><view class="center order-btn move-day"><hako-icon name="swap" :size="14" :color="theme.accent" />移到其他天</view></picker>
			</view>
			<view class="row sticky-sheet-actions">
				<button hover-class="none" class="center sheet-remove" @click="form = 'removeStop'">移除</button>
				<button hover-class="none" class="center grow sheet-save" :disabled="busy" @click="saveStop">保存安排</button>
			</view>
		</hako-sheet>

		<hako-sheet travel v-if="form === 'chooseDay'" title="添加到哪一天？" @close="close">
			<day-itinerary-list choosing :items="overviewDays" :active-day="lifecycle.activeDayIndex" @select="chooseDay" />
		</hako-sheet>

		<hako-sheet travel v-if="form === 'add'" title="添加站点" @close="close">
			<view class="between day-caption-row">
				<text class="hint">第 {{ index + 1 }} 天 · {{ nextDate(trip.startDate, index) }}</text>
				<button hover-class="none" class="row accent small touch" @click="form = 'import'">
					<hako-icon name="glints" :size="14" :color="theme.accent" />导入攻略 ›
				</button>
			</view>
			<place-picker
				:region="pickAnchor ? pickRegion : store.destination.name"
				:center="pickAnchor || store.cityPoint || store.userPoint"
				action-text="添加"
				list-height="26vh"
				@select="addPoint"
			/>
			<template v-if="wishes.length">
				<view class="between instruction">
					<text class="strong">{{ partitionedWishes.remote.length ? '同城 / 附近想去' : '从想去清单按顺序勾选' }}</text>
					<button v-if="partitionedWishes.remote.length" hover-class="none" class="accent small" @click="showRemoteWishes = !showRemoteWishes">
						{{ showRemoteWishes ? '收起其他城市' : '其他城市 (' + partitionedWishes.remote.length + ')' }}
					</button>
				</view>
				<scroll-view scroll-y class="pick-list">
					<button hover-class="none" v-for="p in displayAddWishes" :key="placeKey(p)" class="between field" :class="{ added: inCurrentDay(p) }" :disabled="inCurrentDay(p)" @click="toggle(p)">
						<place-thumb :place="p" />
						<view class="grow wish-pick-copy">
							<view class="ellipsis">{{ p.name }}</view>
							<view v-if="p.address" class="hint ellipsis">{{ p.address }}</view>
						</view>
						<text v-if="inCurrentDay(p)" class="hint">已在当天</text>
						<text v-else-if="pickNumbers[placeKey(p)]" class="center pick-badge">{{ pickNumbers[placeKey(p)] }}</text>
						<view v-else class="center pick-badge available"><hako-icon name="add" :size="16" :color="theme.accent" /></view>
					</button>
					<view v-if="!displayAddWishes.length" class="hint center remote-empty">
						附近暂无想去地点，可展开其他城市或上方搜索
					</view>
				</scroll-view>
				<button hover-class="none" v-if="picks.length" class="pill" :disabled="busy" @click="append(picks)">添加 {{ picks.length }} 站</button>
			</template>
		</hako-sheet>

		<packing-sheet
			v-if="form === 'packing'"
			:items="companion.packing.value"
			:is-shared="!!trip.spaceId"
			:partner-label="partnerLabel"
			:syncing="companion.syncing.value"
			:cloud-synced="companion.cloudSynced.value"
			@update="companion.setPacking"
			@close="close"
		/>

		<expenses-sheet
			v-if="form === 'expenses' && trip.spaceId"
			:space-id="trip.spaceId"
			:trip-id="trip.id"
			:budget-cents="companion.budgetCents.value"
			:partner-label="partnerLabel"
			@update-budget="companion.setBudget"
			@close="close"
		/>

		<poster-sheet
			v-if="form === 'poster'"
			:trip="trip"
			@close="close"
		/>

		<text-import-sheet
			v-if="form === 'import'"
			:shared="!!trip.spaceId"
			:region="pickAnchor ? pickRegion : store.destination.name"
			:center="pickAnchor || store.cityPoint || store.userPoint"
			:confirm-text="'从第 ' + (index + 1) + ' 天起导入'"
			@close="close"
			@import="importPlaces"
		/>

		<hako-sheet travel v-if="form === 'origin'" title="住宿与起点" @close="close">
			<view class="hint day-caption">第 {{ index + 1 }} 天 · {{ nextDate(trip.startDate, index) }}</view>
			<view v-if="home" class="between field current-origin">
				<view class="row grow origin-pick">
					<place-thumb :place="home" :size="48" />
					<view class="grow">
						<view class="strong ellipsis">{{ home.name }}</view>
						<view class="hint ellipsis">当前起点{{ home.address ? ' · ' + home.address : '' }}</view>
					</view>
				</view>
				<button hover-class="none" class="hint small clear-inline" @click="home = null; loop = false">清除</button>
			</view>
			<place-picker
				preset="hotel"
				:region="pickAnchor ? pickRegion : store.destination.name"
				:center="home || pickAnchor || store.cityPoint || store.userPoint"
				placeholder="搜索酒店、民宿、车站或出发地"
				action-text="设为起点"
				list-height="22vh"
				@select="setHome"
			/>
			<template v-if="otherOrigins.length">
				<view class="hint instruction">沿用本次行程的住宿 / 起点</view>
				<button hover-class="none" v-for="item in otherOrigins" :key="placeKey(item.place)" class="between field" @click="setHome(item.place)">
					<place-thumb :place="item.place" />
					<text class="grow ellipsis">{{ item.place.name }}</text>
					<text class="accent">第 {{ item.day + 1 }} 天 · 沿用</text>
				</button>
			</template>
			<template v-if="wishes.length">
				<view class="strong instruction">从想去清单选择起点</view>
				<scroll-view scroll-y class="origin-wishes">
					<button hover-class="none" v-for="p in wishes" :key="placeKey(p)" class="between field" @click="setHome(p)">
						<place-thumb :place="p" />
						<text class="grow ellipsis">{{ p.name }}</text><text class="chip blue">设为起点</text>
					</button>
				</scroll-view>
			</template>
			<view v-if="home" class="between field"><text>结束后返回起点</text><switch :checked="loop" :color="theme.accent" @change="onLoopChange" /></view>
			<button hover-class="none" v-if="home || current.origin" class="pill save-origin" :disabled="busy" @click="commit({ ...current, origin: home, loop })">保存起点</button>
		</hako-sheet>

		<hako-sheet travel v-if="form === 'consent'" title="AI 推荐顺序" @close="close">
			<view class="field comparison"><view class="strong">第 {{ index + 1 }} 天 · {{ current.stops.length }} 站</view><view class="hint">{{ names(current) }}</view></view>
			<view class="row advice"><hako-icon name="shield" :size="18" :color="theme.accent" /><text class="grow">只发送站点编号、距离和顺序约束，不发送地名、坐标和备注。</text></view>
			<view class="row advice"><hako-icon name="time" :size="18" :color="theme.accent" /><text class="grow">保留固定预约。AI 不可用时按直线距离比较。</text></view>
			<view class="row advice"><hako-icon name="glints" :size="18" :color="theme.accent" /><text class="grow">先查看建议，确认采用后才会更改行程。</text></view>
			<button hover-class="none" class="pill ask" :disabled="busy" @click="suggest(true)"><hako-icon name="glints" color="#fff" :size="18" />{{ busy ? '正在比较…' : '生成建议' }}</button>
		</hako-sheet>

		<hako-sheet travel v-if="form === 'compare' && proposal" title="比较路线" @close="close">
			<view class="hint">{{ byAi ? 'AI 建议' : '按直线距离优化' }} · 不移动固定预约，不含路况</view>
			<view v-if="proposal.before > proposal.after" class="gain">
				<view class="strong">少走 {{ distanceSaved(proposal.before - proposal.after) }}</view>
				<view class="hint">按直线距离估算</view>
			</view>
			<view class="field comparison"><view class="between strong">原顺序<text>{{ km(proposal.before) }}</text></view><view class="hint">{{ names(current) }}</view></view>
			<view class="field comparison suggested"><view class="between strong accent">建议顺序<text>{{ km(proposal.after) }}</text></view><view class="hint">{{ names(proposal.day) }}</view></view>
			<button hover-class="none" v-if="proposal.same" class="pill" @click="close">保留原顺序</button>
			<button hover-class="none" v-else class="pill" :disabled="busy" @click="commit(proposal.day, true)">采用建议</button>
		</hako-sheet>

		<hako-sheet travel v-if="form === 'title'" title="编辑行程" @close="close">
			<view class="strong small">行程名称</view>
			<view class="row field">
				<hako-icon name="edit" :size="17" :color="theme.accent" />
				<input class="grow" v-model="title" maxlength="48" placeholder="行程名称" />
			</view>
			<view class="strong small">出发日期</view>
			<picker mode="date" :value="start" @change="start = String($event.detail.value)">
				<view class="row field">
					<hako-icon name="calendar" :size="17" :color="theme.accent" />
					<text class="grow">{{ start }}</text><hako-icon name="down" :size="16" />
				</view>
			</picker>
			<view class="between field"><text>行程天数</text><view class="row"><input class="minutes" type="number" maxlength="2" v-model="duration" />天</view></view>
			<view v-if="trip.spaceId" class="hint">修改后需重新设置行程提醒。</view>
			<button hover-class="none" class="pill ask" :disabled="busy" @click="resize">保存</button>
			<button hover-class="none" class="center touch danger remove-trip" @click="form = 'removeTrip'">删除行程</button>
		</hako-sheet>
		<removal-sheet
			v-if="form === 'removeTrip'"
			title="删除这份行程？"
			:content="'「' + trip.title + '」' + (trip.spaceId ? '的所有站点和提醒将从两人的行程中删除，关联的纪念日会保留。' : '的所有站点和备注将被删除，已分享的双人副本不受影响。')"
			action="确认删除" keep="保留行程" :busy="busy"
			@cancel="form = 'title'" @confirm="removeTrip"
		/>
		<removal-sheet
			v-if="form === 'removeStop' && selected"
			title="移除这个站点？"
			:content="'第 ' + (index + 1) + ' 天的「' + selected.place.name + '」及其备注将被移除。' + (trip.spaceId ? '另一半也会看到这次修改。' : '')"
			action="确认移除" keep="保留站点" :busy="busy"
			@cancel="form = 'stop'" @confirm="removeStop"
		/>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, watch, type PropType } from 'vue'
	import RemovalSheet from './removal-sheet.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoTripReminder from '@/components/hako-trip-reminder/hako-trip-reminder.vue'
	import { useTheme } from '@/composables/useTheme'
	import { ApiError } from '@/api/request'
	import { travel, type Board, type Trip, type Place, type Stop, type Day, type Draft } from './api'
	import { nearbyCity } from './discover'
	import { path, emptyDay, period, placeKey, stop, stay, nextDate, separation, tripLifecycle, partitionWishes, inferStopCategory } from './guide'
	import { toast, confirm, failure, openLocation } from './actions'
	import StopFields from './stop-fields.vue'
	import { reordered } from './route-edit'
	import { useAuthStore } from '@/stores/auth'
	import { useSpace } from '@/stores/space'
	import SpotNotes from './spot-notes.vue'
	import { dayColor } from './atlas-geometry'
	import { tripScene } from './breeze'
	import DayItineraryList from './day-itinerary-list.vue'
	import PlaceThumb from './place-thumb.vue'
	import TravelMap from './travel-map.vue'
	import ItinerarySheet from './itinerary-sheet.vue'
	import PlacePicker from './place-picker.vue'
	import PackingSheet from './packing-sheet.vue'
	import ExpensesSheet from './expenses-sheet.vue'
	import PosterSheet from './poster-sheet.vue'
	import TextImportSheet, { type ImportedStop } from './text-import-sheet.vue'
	import { useTripCompanion, visitKey } from './trip-local'
	import { useTravelStore } from './store'
	import {
		formatDistance,
		formatDuration,
		formatQQMapError,
		planRoute,
		TRAVEL_MODES,
		type RoutePlan,
		type TravelMode
	} from './qqmap'

	const props = defineProps({
		trip: { type: Object as PropType<Trip>, required: true },
		spaceId: { type: String, required: true },
		board: { type: Object as PropType<Board>, required: true },
		first: { type: Number, required: true },
		wishes: { type: Array as PropType<Place[]>, required: true }
	})
	const emit = defineEmits<{
		wish: [p: Place]
		saved: [t: Trip]
		reload: []
		removed: []
		browse: []
		shareTrip: [trip: Trip]
	}>()

	const { theme } = useTheme()
	const store = useTravelStore()
	const auth = useAuthStore()
	const space = useSpace()

	const index = ref(props.first)
	let headerHeight = 83
	// #ifdef MP-WEIXIN
	const capsule = uni.getMenuButtonBoundingClientRect()
	headerHeight = Math.max(8, capsule.top + capsule.height / 2 - 22) + 44
	// #endif
	const showMap = ref(props.first === -1)
	const splitMode = ref(false)
	const reordering = ref(false)
	const showRemoteWishes = ref(false)
	const cover = computed(() => tripScene(props.trip))
	const tripIdRef = computed(() => props.trip.id)
	const tripScopeRef = computed(() => props.trip.spaceId)
	const days = computed(() => props.trip.days)
	const companion = useTripCompanion(tripIdRef, tripScopeRef, days)

	const lifecycle = computed(() => tripLifecycle(props.trip.startDate, props.trip.days.length))
	const partnerLabel = computed(() => space.pair?.settings.partnerAlias || space.pair?.partner.nickname || '另一半')
	const blankDays = computed(() => days.value.filter(day => !day.stops.length).length)
	const totalStops = computed(() => days.value.reduce((sum, day) => sum + day.stops.length, 0))
	const available = computed(() => {
		const used = new Set(days.value.flatMap(day => day.stops.map(s => placeKey(s.place))))
		return props.wishes.filter(p => !used.has(placeKey(p)))
	})
	const dayLabels = computed(() => days.value.map((_, i) => '第 ' + (i + 1) + ' 天'))
	const current = computed(() => days.value[index.value])
	const pickAnchor = computed(() => {
		const stops = current.value?.stops || []
		return stops[stops.length - 1]?.place || current.value?.origin || days.value.flatMap(d => d.stops)[0]?.place
	})
	const pickRegion = ref('')
	watch(pickAnchor, async (point, _, cleanup) => {
		let valid = true
		cleanup(() => { valid = false })
		pickRegion.value = ''
		if (!point) return
		const city = await nearbyCity(point).catch(() => undefined)
		if (valid) pickRegion.value = city?.name || ''
	}, { immediate: true })
	const currentKeys = computed(() => new Set((current.value?.stops || []).map(s => placeKey(s.place))))
	function inCurrentDay(place: Place) { return currentKeys.value.has(placeKey(place)) }

	const partitionedWishes = computed(() => partitionWishes(props.wishes, pickAnchor.value || store.cityPoint))
	const displayAddWishes = computed(() => showRemoteWishes.value
		? [...partitionedWishes.value.local, ...partitionedWishes.value.remote]
		: partitionedWishes.value.local)

	function isVisitedStop(place: Place) {
		return companion.isVisited(visitKey(index.value, place))
	}
	function toggleVisitedStop(place: Place) {
		const done = companion.toggleVisited(visitKey(index.value, place))
		toast(done ? '已打卡：' + place.name : '已取消打卡')
	}
	function stopCategory(s: Stop) {
		return inferStopCategory(s.place.name, s.note)
	}
	const dayVisitedCount = computed(() =>
		(current.value?.stops || []).filter(s => isVisitedStop(s.place)).length
	)
	const overviewDays = computed(() => days.value.map((day, d) => {
		const count = day.stops.length
		const done = day.stops.filter(s => companion.isVisited(visitKey(d, s.place))).length
		const minutes = day.stops.reduce((total, s) => total + s.minutes, 0)
		const duration = minutes > 60 && minutes % 60
			? Math.floor(minutes / 60) + ' 小时 ' + minutes % 60 + ' 分钟'
			: stay(minutes)
		return {
			count, done,
			color: dayColor(theme.value.accent, d),
			date: nextDate(props.trip.startDate, d).slice(5).replace('-', '.'),
			route: names(day),
			detail: count ? count + ' 站 · 停留 ' + duration : '还没安排站点'
		}
	}))
	const nextStopCard = computed(() => {
		if (!current.value || !current.value.stops.length) return undefined
		const nextIdx = current.value.stops.findIndex(s => !isVisitedStop(s.place))
		if (nextIdx < 0) return undefined
		return { index: nextIdx, stop: current.value.stops[nextIdx] }
	})
	function quickMove(pos: number, offset: number) {
		if (!current.value || busy.value) return
		const target = pos + offset
		if (target < 0 || target >= current.value.stops.length) return
		void commit({ ...current.value, stops: reordered(current.value.stops, pos, target) }, true)
	}
	function importPlaces(_places: Place[], richStops: ImportedStop[]) {
		if (!current.value) return
		const updated = days.value.map(day => ({ ...day, stops: [...day.stops] }))
		let added = 0
		for (const { day, place, minutes, at, note } of richStops) {
			const target = index.value + day
			if (target >= 30) return toast('导入后超过 30 天，请减少选择')
			while (updated.length <= target) updated.push(emptyDay())
			const stops = updated[target].stops
			if (stops.some(s => placeKey(s.place) === placeKey(place))) continue
			if (stops.length >= 20) return toast('第 ' + (target + 1) + ' 天超过 20 站')
			stops.push({ place, minutes, at, note })
			added++
		}
		if (!added) return toast('这些地点已在对应日期中')
		void save({ ...props.trip, days: updated })
	}

	const otherOrigins = computed(() => {
		const seen = new Set<string>()
		const list: { day: number; place: Place }[] = []
		const activeKey = home.value ? placeKey(home.value) : ''
		for (let i = 0; i < days.value.length; i++) {
			const origin = days.value[i].origin
			if (!origin || i === index.value) continue
			const key = placeKey(origin)
			if (key === activeKey || seen.has(key)) continue
			seen.add(key)
			list.push({ day: i, place: origin })
		}
		return list
	})

	const shown = computed(() => (current.value ? [current.value] : days.value))
	const inspected = ref<Place>()
	const focusedStop = ref<{ day: number; index: number; stop: Stop }>()
	const focusedKey = computed(() => focusedStop.value ? placeKey(focusedStop.value.stop.place) : '')

	const shownPlaces = computed(() => shown.value.flatMap(day => day.stops.map(stop => stop.place)))
	const relatedPlace = computed(() => {
		const stops = shown.value.flatMap(d => d.stops)
		const key = inspected.value && placeKey(inspected.value)
		return stops.find(s => placeKey(s.place) === key)?.place || stops[0]?.place
	})
	const hasPlaces = computed(() => shown.value.some(d => d.origin || d.stops.length))
	const hasLine = computed(() => shown.value.some(d => d.stops.length && path(d).length > 1))

	const busy = ref(false)
	const routeMode = ref<TravelMode | null>(null)
	const routePlan = ref<RoutePlan>()
	const routeLoading = ref(false)
	const routeError = ref('')
	let routeTicket = 0

	const form = ref('')
	const selected = ref<Stop>()
	const position = ref(0)
	const stationNames = computed(() => current.value?.stops.map((s, i) => '第 ' + (i + 1) + ' 站 · ' + s.place.name) ?? [])
	const picks = ref<Place[]>([])
	const pickNumbers = computed(() => Object.fromEntries(picks.value.map((place, i) => [placeKey(place), i + 1])))
	const title = ref('')
	const start = ref('')
	const duration = ref('')
	const home = ref<Place | null>(null)
	const loop = ref(false)
	const undo = ref<Day>()
	const byAi = ref(false)
	const proposal = ref<{ before: number; after: number; day: Day; same: boolean }>()

	const currentPathKey = computed(() => {
		if (!current.value) return ''
		return index.value + ':' + path(current.value).map(p => `${p.latitude},${p.longitude}`).join(';')
	})

	watch(currentPathKey, () => {
		routeTicket++
		routePlan.value = undefined
		routeError.value = ''
		if (routeMode.value && current.value && path(current.value).length >= 2) {
			void computeRoute(routeMode.value)
		} else {
			routeLoading.value = false
		}
	})

	function modeLabel(mode: TravelMode) {
		return TRAVEL_MODES.find(m => m.id === mode)?.label || '路线'
	}

	async function computeRoute(mode: TravelMode) {
		if (!current.value) return
		const pts = path(current.value)
		if (pts.length < 2) return
		const ticket = ++routeTicket
		routeLoading.value = true
		routeError.value = ''
		try {
			const result = await planRoute(pts, mode)
			if (ticket !== routeTicket) return
			routePlan.value = result
		} catch (error) {
			if (ticket !== routeTicket) return
			routePlan.value = undefined
			routeError.value = formatQQMapError(error)
		} finally {
			if (ticket === routeTicket) routeLoading.value = false
		}
	}

	function selectRouteMode(mode: TravelMode | null) {
		routeMode.value = mode
		routeTicket++
		routePlan.value = undefined
		routeError.value = ''
		if (!mode) {
			routeLoading.value = false
			return
		}
		void computeRoute(mode)
	}

	function legForStop(stopIndex: number) {
		if (!current.value || !routePlan.value) return undefined
		const offset = current.value.origin ? 1 : 0
		return routePlan.value.legs[stopIndex + offset]
	}

	function hasRealLeg(stopIndex: number) {
		const leg = legForStop(stopIndex)
		return Boolean(leg && !leg.fallback)
	}

	function legCaption(stopIndex: number, from: Place, to: Place) {
		const leg = legForStop(stopIndex)
		if (leg && !leg.fallback && routePlan.value) {
			return `${modeLabel(routePlan.value.mode)}约 ${formatDuration(leg.minutes)} · ${formatDistance(leg.meters)}`
		}
		return '直线约 ' + separation(from, to)
	}

	const hasOriginLeg = computed(() => {
		const leg = current.value?.origin ? routePlan.value?.legs[0] : undefined
		return Boolean(leg && !leg.fallback)
	})

	const originLegCaption = computed(() => {
		if (!current.value?.origin || !current.value.stops.length) return ''
		const leg = routePlan.value?.legs[0]
		if (leg && !leg.fallback && routePlan.value) {
			return `${modeLabel(routePlan.value.mode)}约 ${formatDuration(leg.minutes)} · ${formatDistance(leg.meters)}`
		}
		return '直线约 ' + separation(current.value.origin, current.value.stops[0].place)
	})

	const hasReturnLeg = computed(() => {
		if (!current.value?.origin || !current.value.loop || !current.value.stops.length) return false
		const leg = routePlan.value?.legs[routePlan.value.legs.length - 1]
		return Boolean(leg && !leg.fallback)
	})

	const returnLegCaption = computed(() => {
		if (!current.value?.origin || !current.value.loop || !current.value.stops.length) return ''
		const lastStop = current.value.stops[current.value.stops.length - 1]
		const leg = routePlan.value?.legs[routePlan.value.legs.length - 1]
		if (leg && !leg.fallback && routePlan.value) {
			return `${modeLabel(routePlan.value.mode)}约 ${formatDuration(leg.minutes)} · ${formatDistance(leg.meters)}`
		}
		return '直线约 ' + separation(lastStop.place, current.value.origin)
	})

	function distanceSaved(m: number) { return m < 1000 ? Math.round(m) + ' 米' : km(m) }
	function km(m: number) { return (m / 1000).toFixed(1) + ' 公里' }
	function names(day: Day) { return path(day).map(p => p.name).join(' → ') }
	function mine(p: Place) { return props.board.marks.some(m => m.mine && m.kind === 'wish' && m.target === placeKey(p)) }
	function close() { if (!busy.value) form.value = '' }
	function toggleMap() {
		splitMode.value = !splitMode.value
		showMap.value = splitMode.value
		reordering.value = false
		if (!splitMode.value) focusedStop.value = undefined
		uni.pageScrollTo({ scrollTop: 0, duration: 0 })
	}

	function selectDay(day: number) {
		if (busy.value || index.value === day) return
		if (!days.value[day]?.stops.length && !days.value[day]?.origin) splitMode.value = false
		index.value = day
		showMap.value = splitMode.value
		reordering.value = false
		if (day === -1) {
			showMap.value = true
			splitMode.value = false
		}
		inspected.value = undefined
		focusedStop.value = undefined
		routePlan.value = undefined
		routeError.value = ''
		undo.value = undefined
	}

	function focusOnStop(place: Place, d: number, i: number) {
		const targetDay = current.value ? index.value : d
		const targetStop = days.value[targetDay]?.stops[i]
		if (!targetStop) return
		if (!current.value) index.value = targetDay
		showMap.value = true
		if (!splitMode.value) toggleMap()
		inspected.value = place
		focusedStop.value = { day: targetDay, index: i, stop: targetStop }
	}

	function onMapSelect(place: Place, d: number, i: number) {
		if (!current.value) selectDay(d)
		if (i < 0) return origin()
		if (!splitMode.value) toggleMap()
		const targetDay = current.value ? index.value : d
		const targetStop = days.value[targetDay]?.stops[i]
		if (!targetStop) return
		inspected.value = place
		focusedStop.value = { day: targetDay, index: i, stop: targetStop }
	}

	async function run(action: () => Promise<void>) {
		if (busy.value) return
		busy.value = true
		uni.showLoading({ title: '处理中', mask: true })
		try { await action() }
		catch (error) {
			uni.hideLoading()
			if (error instanceof ApiError && error.code === 'trip_changed') {
				if (await confirm('行程有变化', '放弃本次未保存的编辑，重新查看最新安排？', '刷新')) emit('reload')
			} else failure(error)
			return
		} finally { busy.value = false }
		uni.hideLoading()
	}

	function save(data: Draft, dayUndo?: Day, visitChange?: { from: number; place: Place; to?: number }) {
		const t = props.trip
		return run(async () => {
			const saved = await travel(t.spaceId).save(data, t)
			if (visitChange) companion.moveVisit(visitChange.from, visitChange.place, visitChange.to)
			undo.value = dayUndo
			focusedStop.value = undefined
			form.value = ''
			if (index.value >= saved.days.length || saved.days.length === 1) index.value = 0
			emit('saved', saved)
		})
	}

	function commit(next: Day, reversible = false) {
		if (next.stops.length > 20) return toast('一天最多安排 20 站')
		const updated = days.value.map((d, i) => (i === index.value ? next : d))
		return save({ ...props.trip, days: updated }, reversible ? current.value : undefined)
	}

	function applyPlan(planned: Day[]) {
		void save({ ...props.trip, days: planned })
	}

	function restore() { if (undo.value) commit(undo.value) }

	function inspect(place: Place, d: number, i: number) {
		if (!current.value) selectDay(d)
		if (i < 0) return origin()
		inspected.value = place
		position.value = i
		selected.value = { ...current.value.stops[i] }
		duration.value = String(selected.value.minutes)
		form.value = 'stop'
	}

	function changedStop() {
		const minutes = Number(duration.value)
		if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) { toast('停留时间为 1 至 1440 分钟'); return }
		if (selected.value) return { ...selected.value, minutes }
	}

	function saveStop() {
		const s = changedStop()
		if (!s) return
		const t = props.trip
		return run(async () => {
			const saved = await travel(t.spaceId).saveNote(t, index.value, position.value, s)
			undo.value = undefined
			focusedStop.value = undefined
			form.value = ''
			emit('saved', saved)
		})
	}

	function move(offset: number) {
		const s = changedStop()
		if (!s) return
		if (!offset || busy.value) return
		const stops = [...current.value.stops]
		stops[position.value] = s
		commit({ ...current.value, stops: reordered(stops, position.value, position.value + offset) }, true)
	}

	function moveDay(day: number) {
		const s = changedStop()
		const t = props.trip
		if (!s || day === index.value) return
		if (days.value[day].stops.some(item => placeKey(item.place) === placeKey(s.place))) return toast('该地点已在当天行程中')
		if (days.value[day].stops.length >= 20) return toast('当天已有 20 站')
		const updated = t.days.map((d, i) => {
			if (i === day) return { ...d, stops: [...d.stops, s] }
			if (i === index.value) return { ...d, stops: d.stops.filter((_, j) => j !== position.value) }
			return d
		})
		save({ ...t, days: updated }, undefined, { from: index.value, place: s.place, to: day })
	}

	function removeStop() {
		const from = index.value
		const place = current.value.stops[position.value].place
		const updated = days.value.slice()
		updated[from] = { ...current.value, stops: current.value.stops.filter((_, i) => i !== position.value) }
		save({ ...props.trip, days: updated }, undefined, { from, place })
	}

	function chooseDay(day: number) {
		selectDay(day)
		add()
	}
	function add() {
		if (!current.value) {
			form.value = 'chooseDay'
			return
		}
		picks.value = []
		form.value = 'add'
	}

	function toggle(place: Place) {
		if (inCurrentDay(place)) return
		const i = picks.value.findIndex(v => placeKey(v) === placeKey(place))
		if (i < 0) picks.value.push(place)
		else picks.value.splice(i, 1)
	}

	function addPoint(place: Place) {
		if (inCurrentDay(place)) return toast('该地点已在当天行程中')
		const key = placeKey(place)
		const merged = picks.value.some(v => placeKey(v) === key) ? [...picks.value] : [...picks.value, place]
		append(merged)
	}

	function append(places: Place[]) {
		commit({ ...current.value, stops: [...current.value.stops, ...places.map(p => stop(p))] })
	}

	function origin() {
		home.value = current.value.origin
		loop.value = current.value.loop
		form.value = 'origin'
	}

	function setHome(place: Place) { home.value = place }

	function onLoopChange(e: Event) {
		const detail = (e as unknown as { detail?: { value?: boolean } }).detail
		loop.value = detail ? Boolean(detail.value) : !loop.value
	}

	async function suggest(ai: boolean) {
		const t = props.trip
		if (!current.value) return
		close()
		await run(async () => {
			const result = await travel(t.spaceId).suggest(t, index.value, ai)
			const same = result.order.every((v, i) => v === i)
			byAi.value = result.byAi
			if (ai && !result.byAi) toast('已按直线距离优化')
			proposal.value = { ...result, same, day: { ...current.value, stops: result.order.map(i => current.value.stops[i]) } }
			form.value = 'compare'
		})
	}

	function editTitle() {
		title.value = props.trip.title
		start.value = props.trip.startDate
		duration.value = String(days.value.length)
		form.value = 'title'
	}

	async function resize() {
		const count = Number(duration.value)
		if (!title.value.trim() || !Number.isInteger(count) || count < 1 || count > 30) return toast('填写名称与 1 至 30 天的天数')
		if (days.value.slice(count).some(d => d.stops.length || d.origin)) return toast('请先移走超出天数的地点和起点')
		save({ title: title.value.trim(), startDate: start.value, days: Array.from({ length: count }, (_, i) => days.value[i] || emptyDay()) })
	}

	function removeTrip() {
		const t = props.trip
		run(async () => {
			await travel(t.spaceId).remove(t)
			emit('removed')
		})
	}
</script>

<style scoped>
	@import './travel.css';
	.ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.journey { background: #f5f5f5; min-height: 100vh; padding-bottom: calc(96px + env(safe-area-inset-bottom)); }
	.journey.compact { padding-bottom: calc(12px + env(safe-area-inset-bottom)); }
	.summary {
		position: relative; display: flex; align-items: center; margin: 6px 16px 8px;
		min-height: 88px; background: white; border-radius: 22px; overflow: hidden;
	}
	.summary-art { position: absolute; top: 0; right: 0; width: 49%; height: 100%; }
	.summary-fade { position: absolute; inset: 0; background: linear-gradient(90deg,#fff 51%,rgba(255,255,255,.94) 56%,rgba(255,255,255,0) 76%); }
	.trip-info { position: relative; width: 66%; box-sizing: border-box; padding: 14px 0 14px 16px; }
	.journey .headline { font-size: 20px; line-height: 1.35; overflow-wrap: anywhere; }
	.edit-trip-btn { position: absolute; top: 4px; right: 4px; width: 44px; height: 44px; border-radius: 50%; background: #ffffffed; border: 5px solid transparent; background-clip: padding-box; }
	.trip-meta { color: #52525b; font-size: 12px; margin-top: 6px; gap: 4px 10px; flex-wrap: wrap; }
	.audience { gap: 3px; }
	.divided .sheet { position: fixed; top: var(--header); bottom: 0; left: 0; right: 0; z-index: 5; display: flex; flex-direction: column; padding-bottom: calc(72px + env(safe-area-inset-bottom)); box-sizing: border-box; }
	.divided .map-card, .divided .day-tabs { flex: none; margin-bottom: 6px; }
	.map-toggle { flex: none; gap: 4px; height: 44px; padding: 0 12px; color: var(--accent); background: var(--tint); font-size: 13px; font-weight: 600; border-radius: 999px; }
	.sheet { position: relative; padding: 4px 16px 20px; background: #f5f5f5; }
	.visibility { margin: 0 0 10px; min-height: 36px; padding: 0 4px; }
	.visibility .hint, .share-trip { gap: 5px; font-size: 12.5px; }
	.share-trip { font-weight: 650; }
	.journey .planner {
		width: 100%; border-radius: 20px; background: #ffffff; border: 1px solid rgba(15, 23, 42, 0.04);
		box-shadow: 0 4px 16px rgba(15, 23, 42, 0.045); margin: 0 0 12px; padding: 12px 14px; gap: 12px; text-align: left;
	}
	.map-card { margin-bottom: 12px; }
	.map-section { background: #fff; border-radius: 20px; overflow: hidden; }
	.map-frame { position: relative; overflow: hidden; border-radius: 18px; }
	.route-panel {
		padding: 6px 6px 10px;
	}
	.mode-bar { gap: 6px; }
	.mode-chip {
		flex: 1; height: 44px; border-radius: 999px; gap: 4px;
		background: #f4f4f5; border: 0;
		font-size: 12px; font-weight: 550; color: #52525b;
	}
	.mode-chip.active { background: var(--accent); border-color: var(--accent); color: #ffffff; font-weight: 600; }
	.route-summary { margin-top: 8px; font-size: 12.5px; gap: 6px; flex-wrap: wrap; padding: 0 2px; }
	.day-tabs { white-space: nowrap; margin-bottom: 10px; }
	.day-rail { display: inline-flex; gap: 6px; min-width: 100%; }
	.day-rail .overview, .day-rail .day-tab { flex: 1 0 66px; height: 52px; background: #fff; border-radius: 16px; font-size: 14px; font-weight: 600; gap: 3px; }
	.day-rail .chosen { background: var(--accent); color: #fff; }
	.toolbox-grid { display: flex; background: #fff; border-radius: 22px; margin-bottom: 12px; padding: 4px; }
	.tool-cell { display: flex; flex: 1; height: 60px; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font-size: 12px; font-weight: 550; }
	.route-heading { min-height: 44px; margin: 0 0 10px; gap: 8px; }
	.route-heading .strong { font-size: 17px; color: #18181b; }
	.heading-tools { gap: 6px; flex-wrap: wrap; padding: 4px 12px 12px; }
	.mini-action {
		height: 44px; padding: 0 10px; border-radius: 999px;
		background: #ffffff; border: 1px solid #e4e4e7;
		font-size: 12px; font-weight: 550; color: #52525b;
	}
	.mini-action.active { background: var(--accent); border-color: var(--accent); color: #ffffff; }
	.timeline-pane { background: #fff; border-radius: 22px; overflow: hidden; }
	.timeline-pane.split { height: 0; flex: 1; min-height: 0; border-radius: 18px; }
	.origin-bar,.return-bar { width: 100%; padding: 12px 16px 4px; min-height: 50px; font-size: 13px; color: #52525b; }
	.return-bar { padding-top: 4px; }
	.origin-connector { padding-left: 52px; margin-top: 4px; }
	.return-badge { width: 28px; height: 28px; border-radius: 50%; background: var(--tint); color: var(--accent); }
	.day-list { --rail: 36px; padding: 10px 14px; }
	.station { position: relative; padding-left: var(--rail); }
	.station.linked::before { content: ''; position: absolute; top: 32px; left: 14px; bottom: -22px; border-left: 1px dashed #b9c5d5; }
	.num { position: absolute; top: 3px; left: -7px; width: 44px; height: 44px; z-index: 1; }
	.num text { text-align: center; background: var(--day); border-radius: 50%; color: #fff; width: 30px; line-height: 30px; font-size: 15px; font-weight: 650; }
	.stop-card { display: flex; align-items: center; gap: 4px; border-radius: 16px; }
	.station.focused { background: var(--tint); border-radius: 16px; }
	.stop-main { flex: 1; min-width: 0; display: block; text-align: left; padding: 12px 0; }
	.spot-head { flex-wrap: wrap; gap: 5px; }
	.spot-title { font-size: 16px; line-height: 23px; overflow-wrap: anywhere; }
	.cat-badge { padding: 2px 5px; border-radius: 6px; background: var(--tint); color: var(--accent); font-size: 11px; }
	.timing,.memo-text { margin-top: 5px; font-size: 13px; color: #656570; line-height: 19px; }
	.stop-foot { display: flex; flex-direction: column; gap: 4px; flex: none; min-width: 68px; }
	.checkin-pill,.move-pill,.nav-pill { min-height: 44px; min-width: 44px; font-size: 12px; color: var(--accent); gap: 3px; font-weight: 600; }
	.checkin-pill { font-size: 13px; border-radius: 999px; background: var(--tint); padding: 0 9px; }
	.checkin-pill.done { color: #166534; background: #ecfdf5; }
	.move-pill,.foot-right { flex-direction: column; gap: 3px; }
	.up { transform: rotate(180deg); }
	.connector { min-height: 32px; margin: 2px 0; }
	.dist-chip { background: #f4f4f5; font-size: 12px; color: #71717a; border-radius: 12px; padding: 6px 10px; gap: 4px; }
	.dist-chip.real { color: #3f3f46; }
	.unplanned { text-align: center; padding: 12px 4px 18px; }
	.unplanned image { width: 204px; height: 146px; border-radius: 18px; margin: 0 auto 10px; }
	.unplanned .strong { font-size: 17px; color: #18181b; }
	.unplanned .hint { margin: 6px 0 18px; font-size: 13.5px; }
	.empty-actions { justify-content: center; gap: 10px; }
	.empty-actions .pill { flex: 1; padding: 0 6px; font-size: 14px; margin: 0; }
	.ask { margin-top: 16px; }
	.stop-meta-row { gap: 10px; margin-bottom: 18px; }
	.stop-index { min-height: 32px; gap: 4px; font-size: 14px; font-weight: 600; color: #27272a; }
	.stop-addr { margin-top: 3px; font-size: 12px; line-height: 17px; color: #71717a; }
	.stop-head-actions { gap: 4px; flex: none; }
	.head-pill { height: 44px; padding: 0 8px; gap: 3px; border-radius: 20px; background: #f4f4f5; border: 6px solid transparent; border-width: 6px 0; background-clip: padding-box; font-size: 12px; font-weight: 550; color: #3f3f46; box-sizing: border-box; }
	.order-row { margin-top: 14px; gap: 8px; }
	.order-btn { flex: 1; height: 44px; padding: 0 8px; gap: 4px; border-radius: 14px; background: #f4f4f5; font-size: 13px; color: #3f3f46; }
	.order-btn.move-day { color: var(--accent); background: var(--tint); font-weight: 600; }
	.sticky-sheet-actions {
		position: sticky; bottom: calc(0px - max(20px, env(safe-area-inset-bottom) + 10px)); z-index: 3;
		gap: 10px; margin: 12px calc(0px - clamp(16px, 5vw, 20px)) calc(0px - max(20px, calc(env(safe-area-inset-bottom) + 10px)));
		padding: 12px clamp(16px, 5vw, 20px) max(14px, calc(env(safe-area-inset-bottom) + 8px));
		background: #ffffff; border-top: 1px solid #e4e4e7;
	}
	.sheet-remove {
		height: 44px; padding: 0 18px; border-radius: 999px; flex: none;
		background: #fff1f2; color: #e11d48; font-size: 14px; font-weight: 600;
	}
	.sheet-save {
		height: 44px; border-radius: 999px;
		background: var(--accent); color: #ffffff; font-size: 15px; font-weight: 600;
	}
	.pick-list { max-height: 28vh; }
	.origin-wishes { max-height: 22vh; }
	.origin-pick { gap: 8px; min-width: 0; }
	.current-origin { margin-bottom: 10px; }
	.clear-inline { flex: none; padding: 6px 10px; }
	.save-origin { width: 100%; margin-top: 12px; }
	.wish-pick-copy { min-width: 0; text-align: left; }
	.field.added { opacity: 0.56; }
	.pick-badge { flex: none; font-size: 13px; font-weight: 600; width: 25px; height: 25px; border-radius: 50%; background: var(--accent); color: white; }
	.pick-badge.available { background: var(--tint); }
	.day-caption-row { margin: -3px 0 12px; }
	.remote-empty { padding: 14px 0; }
	.gain { margin: 20px 0; }
	.gain .strong { font-size: 25px; color: #18181b; margin-bottom: 8px; }
	.journey .comparison:not(.suggested) { background: white; border: 1px solid #e4e4e7; }
	.comparison .hint { margin-top: 8px; }
	.comparison .strong text { font-size: 17px; font-variant-numeric: tabular-nums; }
	.advice { margin: 14px 0; align-items: flex-start; gap: 11px; font-size: 14px; line-height: 1.65; color: #52525b; }
	.day-caption { margin: -3px 0 12px; }
	.journey .order-row { justify-content: space-between; gap: 4px; }
	.journey .comparison.suggested { box-shadow: inset 0 0 0 1px var(--accent); background: var(--tint); }
	.journey .pick-list .field, .journey .origin-wishes .field { padding: 8px 10px 8px 0; background: white; border-bottom: 1px solid #f4f4f5; border-radius: 0; margin: 0; gap: 12px; }
	.pick-list, .origin-wishes { margin: 8px 0 14px; }
	.remove-trip { width: 100%; margin-top: 8px; font-weight: 500; }
	.journey .field.comparison { display: block; padding: 14px; margin: 14px 0; line-height: 1.8; }
	.instruction { margin: 14px 0 8px; }
	.journey .footer { gap: 10px; }
	.journey .footer .pill { white-space: nowrap; font-size: 14px; height: 44px; border-radius: 999px; padding: 0 16px; }
	.journey .footer .pill.soft { flex: none; background: var(--tint); color: var(--accent); }
	.minutes { width: 70px; text-align: right; }
	@media (max-width: 359px) {
		.journey .footer .pill { padding: 0 10px; gap: 4px; font-size: 13.5px; }
		.journey .headline { font-size: 18px; }
		.route-heading .hint { font-size: 12px; }
		.journey .route-heading .strong { font-size: 16px; }
		.day-list { --rail: 32px; }
		.spot-title { font-size: 15px; }
	}
	.day-rail .day-tab { flex-direction: column; gap: 0; }
	.tab-date { font-size: 12px; font-weight: 500; }
	.divided .route-heading { flex: none; margin: 0 0 4px; }
	.divided .map-section { background: transparent; }
	.divided .route-panel { padding: 4px 0 0; }
	.divided .mode-chip { background: transparent; }
	.divided .mode-chip.active { background: var(--accent); }
	.divided .stop-main { padding: 8px 0; }
	.divided .connector { margin: 0; }
	.divided .station.focused .spot-title { color: var(--accent); }
	.visited .num text { color: #137450; background: #e4f7ee; }
	.nav-pill { background: var(--accent); color: #fff; border-radius: 999px; font-size: 13px; }
	.stop-foot .checkin-pill { border: 5px solid transparent; background-clip: padding-box; border-width: 5px 0; box-sizing: border-box; }
	.memo-text { color: #536882; font-size: 13px; }
	.visibility { background: white; padding: 6px 14px; border-radius: 18px; margin: 0 16px 12px; }
	.journey .planner { width: calc(100% - 32px); margin: 0 16px 12px; }
</style>
