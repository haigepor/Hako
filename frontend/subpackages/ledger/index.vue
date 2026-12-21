<template>
	<view class="life ledger" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<template v-if="book && activeSpaceId && activeSpaceId === spaceId">
			<composer v-if="screen === 'edit'" :book="book" :space="spaceId" :names="names" :avatars="avatars" :bill="chosen" :refund="refund" @close="back" @saved="saved" @refresh="reload" />
			<voice v-else-if="screen === 'voice'" :recording="book.recording" :space="spaceId" :visible="visible" :hidden-amounts="hidden"
				@close="home" @review="detail" @refresh="reload" />
			<scan v-else-if="screen === 'scan'" :book="book" :space="spaceId" :names="names" :retry="retry" :hidden-amounts="hidden" @manual="edit()" @close="home" @review="detail" @saved="saved" @refresh="reload" />
			<template v-else>
				<hako-header :title="screen === 'detail' && chosen?.batchId && chosen.status !== 'posted' ? '核对识别结果' : headings[screen]" intercept @back="back" />
				<view v-if="screen === 'home'" class="body">
					<view class="hero" :class="{ large: book.netCents >= 10000000 }">
						<view class="wallet"><view class="coin" /><view class="love">♥</view><view class="leather"><view /></view></view>
						<view class="row">
							<picker mode="date" fields="month" :value="month" @change="changeMonth($event.detail.value)">
								<view class="row touch heading">{{ monthText }}支出<hako-icon name="down" :size="18" /></view>
							</picker>
							<button hover-class="none" class="touch center" aria-label="切换金额显示" @click="hidden = !hidden"><hako-icon :name="hidden ? 'eyeOff' : 'eye'" /></button>
						</view>
						<view class="big" :class="{ compact: book.netCents > 9999999 }">{{ show(book.netCents) }}</view>
						<view class="row people" :class="{ stacked: book.netCents >= 1000000 && !hidden }">
							<view v-for="(name,i) in names" :key="i" class="row fill person">
								<image class="avatar" mode="aspectFill" :src="avatars[i]" />
								<view class="person-info fill"><text class="ellipsis">{{ name }}</text><text class="paid">{{ show(totals[i]) }}</text></view>
							</view>
						</view>
						<button hover-class="none" v-if="book.budgetCents" class="budget touch" :class="{ exceeded: overBudget }" @click="editBudget">
							<view class="track"><view v-if="!hidden" :style="{ width: Math.min(100,book.netCents/book.budgetCents*100) + '%' }" /></view>
							<view class="budget-data between"><text>月预算 {{ show(book.budgetCents) }}</text><text class="leftover">{{ balanceLabel }}</text></view>
						</button>
					</view>
					<button hover-class="none" v-if="book.pending.length" class="between queue" @click="screen = 'pending'"><view class="row"><hako-icon name="receipt" :color="theme.accent" />{{ book.pending.length }} 笔待核对</view><view class="row">继续处理<hako-icon name="next" :size="16" :color="theme.accent" /></view></button>
					<view class="row tools">
						<text class="fill section">账单明细</text>
						<button hover-class="none" class="touch center" aria-label="搜索" @click="searching = !searching; query = ''"><hako-icon name="search" /></button>
						<button hover-class="none" class="touch center" aria-label="筛选" @click="sheet = '筛选账单'"><hako-icon name="bars" :color="filter || person ? theme.accent : '#18181b'" /></button>
						<button hover-class="none" class="row touch report" @click="screen = 'report'"><view class="chart" aria-hidden="true"><view /><view /><view /></view>月报</button>
					</view>
					<view v-if="searching" class="row search">
						<hako-icon name="search" :size="18" color="#64748b" />
						<input v-model="query" class="fill" focus placeholder="搜索备注、商家、商品或分类" />
						<button hover-class="none" class="center touch" aria-label="清空并关闭搜索" @click="searching = false;query = ''"><hako-icon name="x" :size="18" color="#64748b" /></button>
					</view>
					<button hover-class="none" v-if="filter || person" class="chip chosen" @click="filter = ''; person = ''">{{ filter }} {{ person ? who(person) : '' }} ×</button>
					<view v-for="group in groups" :key="group.date" class="group">
						<view class="between day"><view class="row"><text class="heading">{{ dayLabel(group.date) }}</text><text class="muted">{{ when(group.date).trim() }}</text></view><text class="muted">支出 {{ show(group.sum) }}</text></view>
						<view class="panel">
							<button hover-class="none" v-for="b in group.bills" :key="b.id" class="row bill" :class="{ flash: notice && notice.id === b.id }" @click="detail(b)">
								<view class="symbol center" :style="{ background: tint(b.category) }">{{ icon(b.category) }}</view>
								<view class="fill">
									<view class="row"><text class="heading ellipsis">{{ title(b) }}</text><hako-icon v-if="b.imageIds.length" name="photo" :size="15" color="#71717a" /></view>
									<view class="sub ellipsis">{{ b.category }} · {{ who(b.payerId) }}支付 · {{ b.spentAt.slice(11) }}</view>
									<view v-if="b.refunds.length" class="refund">{{ net(b) ? '部分退款' : '全部退款' }}</view>
								</view>
								<text class="price">{{ net(b) ? '−' : '' }}{{ show(net(b)) }}</text>
							</button>
						</view>
					</view>
					<template v-if="!groups.length">
						<hako-skeleton v-if="loading && book.month !== month" layout="ledger" label="正在读取账单" />
						<hako-empty v-else-if="filtered" compact :art="artwork + 'ledger/book.png'"
							title="没有符合条件的账单" action="清除筛选与搜索" @action="resetFilters" />
						<hako-empty v-else compact :art="artwork + 'ledger/book.png'" :title="monthText + '还没有账单'"
							:hint="book.pending.length ? '待核对的账单确认入账后，会出现在对应月份。' : '记下第一笔开销，两个人都能看到。'"
							:action="book.budgetCents ? '' : '设置月预算'" @action="editBudget" />
					</template>
					<view class="footer">
						<view v-if="notice" class="row toast">
							<hako-icon name="checkCircle" color="#5fdb8c" /><text class="fill">{{ notice.text }}</text>
							<button hover-class="none" v-if="notice.undo" class="touch" @click="undo">撤销</button>
							<button hover-class="none" v-if="notice.edit" class="touch" @click="edit(notice.edit)">修改</button>
						</view>
						<view class="row actions" :class="{ methods:book.voice }">
							<button hover-class="none" class="pill soft" @click="edit()"><hako-icon name="add" :color="theme.accent" />{{ book.voice ? '手动' : '手动记账' }}</button>
							<button hover-class="none" v-if="book.voice" class="pill speech" @click="screen = 'voice'"><hako-icon name="microphone" :size="19" color="#087661" />语音</button>
							<button hover-class="none" class="pill primary" @click="startScan()"><hako-icon name="camera" color="#fff" />{{ book.voice ? '图片记账' : 'AI 图片记账' }}</button>
						</view>
					</view>
				</view>
				<view v-else-if="screen === 'report'" class="body">
					<view class="hero report-summary">
						<view class="heading">{{ monthText }}支出</view>
						<view class="big">{{ show(book.netCents) }}</view>
						<view v-if="book.budgetCents" class="budget" :class="{ exceeded: overBudget }">
							<view class="track"><view v-if="!hidden" :style="{ width: Math.min(100,book.netCents/book.budgetCents*100) + '%' }" /></view>
							<view class="budget-data between"><text>月预算 {{ show(book.budgetCents) }}</text><text class="leftover">{{ balanceLabel }}</text></view>
						</view>
						<button hover-class="none" class="row touch edit-budget" @click="editBudget"><hako-icon name="wallet" :size="18" color="#166754" />{{ book.budgetCents ? '调整预算' : '设置月预算' }}<hako-icon name="next" :size="16" color="#166754" /></button>
					</view>
					<view v-if="book.breakdown.length" class="panel summary">
						<view class="heading">分类支出</view>
						<view v-for="s in book.breakdown" :key="s.category" class="stat">
							<view class="row"><text class="fill">{{ icon(s.category) }} {{ s.category }}</text><text v-if="book.netCents && !hidden" class="percent">{{ Math.round(s.amountCents/book.netCents*100) }}%</text><text class="stat-value">{{ show(s.amountCents) }}</text></view>
							<view class="track"><view v-if="!hidden && book.netCents" :style="{ width: s.amountCents/book.netCents*100 + '%' }" /></view>
						</view>
					</view>
					<hako-empty v-else compact :art="artwork + 'ledger/book.png'"
						title="还没有分类支出" hint="记账后，可以在这里查看各类开销和占比。" action="返回账本" @action="home" />
				</view>
				<view v-else-if="screen === 'pending'" class="body">
					<hako-empty v-if="!book.pending.length" :art="artwork + 'ledger/book.png'"
						title="没有待核对的账单" action="返回账本" @action="home" />
					<template v-else>
						<view class="notice">仅自己可见，核对前不计入支出</view>
						<view class="panel">
							<button hover-class="none" v-for="b in book.pending" :key="b.id" class="bill row" @click="detail(b)">
								<view v-if="b.voice" class="thumb center speech"><hako-icon name="microphone" color="#087661" /></view>
								<view v-else class="thumb"><hako-photo :src="image(b.imageIds[0])" /></view>
								<view class="fill"><view class="heading ellipsis">{{ b.note || b.merchant || when(b.spentAt) }}</view><view class="sub">{{ b.reason || '金额待核对' }}</view></view>
								<text class="accent">{{ b.status === 'failed' ? '重试' : b.duplicateId ? '对比' : '核对' }} ›</text>
							</button>
						</view>
						<view class="footer actions">
							<button hover-class="none" v-if="retryPhotos.length" class="pill soft" :disabled="!book.recognition" @click="startScan(retryPhotos)">重试图片 · {{ retryPhotos.length }} 张</button>
							<button hover-class="none" class="pill" @click="detail(book.pending[0])">逐笔处理</button>
						</view>
					</template>
				</view>
				<view v-else-if="chosen" class="body">
					<view v-if="chosen.status !== 'posted'" class="panel summary check">
						<view class="row"><view class="badge center"><hako-icon name="receipt" color="#9a6118" :size="22" /></view>
							<view class="fill"><view class="heading">{{ chosen.duplicateId ? '疑似重复，已拦截' : chosen.reason || '请核对账单' }}</view>
								<view class="sub">尚未入账，不计入当月支出</view></view>
						</view>
						<button hover-class="none" v-if="duplicate" class="between comparison" @click="detail(duplicate)"><view class="fill"><view class="ellipsis">已有账单 · {{ title(duplicate) }}</view><view class="sub ellipsis">{{ when(duplicate.spentAt) }} · {{ who(duplicate.payerId) }}支付</view></view><text class="accent">{{ show(duplicate.amountCents) }} ›</text></button>
						<button hover-class="none" v-if="book.recognition && !chosen.voice && chosen.imageIds.length" class="link" @click="startScan([chosen])">重新识别</button>
					</view>
					<view class="panel summary">
						<view class="center logo" :style="{ background: tint(chosen.category) }">{{ icon(chosen.category) }}</view>
						<view class="caption">{{ title(chosen) }}</view>
						<view v-if="chosen.refunds.length" class="center refund">{{ net(chosen) ? '部分退款 · 实际支出' : '已全部退款' }}</view>
						<view v-if="chosen.amountCents" class="center big detail-price">{{ show(net(chosen)) }}</view>
						<view v-else class="center unknown">金额待补录</view>
						<view v-if="chosen.refunds.length" class="between line">原支出 {{ show(chosen.amountCents) }}<text class="refund">已退 {{ show(chosen.amountCents-net(chosen)) }}</text></view>
						<view class="between line">分类<text>{{ chosen.category }}</text></view>
						<view class="row line"><text class="fill">付款人</text><image class="avatar" :src="avatars[chosen.payerId === book.userId ? 0 : 1]" mode="aspectFill" /><text class="payer ellipsis">{{ who(chosen.payerId) }}</text></view>
						<view class="between line">消费时间<text>{{ chosen.spentAt.replace('T',' ') }}</text></view>
						<view v-if="chosen.merchant" class="between line">商家<text>{{ chosen.merchant }}</text></view>
						<view class="between line">来源<text>{{ chosen.voice ? '语音' : chosen.batchId ? 'AI 图片' : '手动' }}记账 · {{ who(chosen.authorId) }}记录</text></view>
						<button hover-class="none" v-if="chosen.status === 'posted' && net(chosen)" class="row link refund-link" @click="edit(chosen,true)"><hako-icon name="retry" :size="18" :color="theme.accent" /><text class="fill">{{ chosen.refunds.length ? '继续记录退款' : '记录退款' }}</text><hako-icon name="next" :size="16" :color="theme.accent" /></button>
					</view>
					<view v-if="chosen.refunds.length" class="panel summary">
						<view class="heading">退款记录</view>
						<button hover-class="none" v-for="r in chosen.refunds" :key="r.id" class="row bill" @click="cancelRefund(r)"><view class="fill">{{ r.note || '退款' }}<view class="muted">{{ when(r.spentAt) }}</view></view><text class="refund">{{ show(r.amountCents) }}</text><hako-icon name="more" /></button>
					</view>
					<view v-if="chosen.items.length" class="panel summary">
						<view class="between heading">商品明细 · {{ chosen.items.length }} 项<button hover-class="none" class="link" @click="edit(chosen)">调整分类</button></view>
						<view v-for="(line,i) in chosen.items" :key="i" class="row line product">
							<text class="fill">{{ line.name }}</text><text class="kind">{{ icon(line.category) }} {{ line.category }}</text>{{ show(line.amountCents) }}
						</view>
						<view class="between line subtotal">明细小计<text>{{ show(gross) }}</text></view>
						<view v-if="chosen.amountCents && gross !== chosen.amountCents" class="between line">{{ gross > chosen.amountCents ? '优惠或差额' : '未列明费用' }}<text>{{ gross > chosen.amountCents ? '−' : '+' }}{{ show(Math.abs(gross-chosen.amountCents)) }}</text></view>
						<view class="between line heading">实付<text>{{ chosen.amountCents ? show(chosen.amountCents) : '待核对' }}</text></view>
					</view>
					<view v-if="chosen.imageIds.length" class="panel summary">
						<view class="heading">图片凭证</view>
						<view class="row gallery"><view class="fill picture" v-for="(id,i) in chosen.imageIds" :key="id" @click="preview = i"><hako-photo :src="image(id)" mode="aspectFit" /></view></view>
					</view>
					<messages v-if="chosen.status === 'posted'" :key="chosen.id" :space="spaceId" :bill-id="chosen.id" :user-id="book.userId" :partner="names[1]" />
					<view class="footer actions">
						<button hover-class="none" class="pill danger" @click="remove"><hako-icon v-if="chosen.status === 'posted'" name="trash" color="#df3946" :size="18" />{{ chosen.status === 'posted' ? '删除' : '跳过这笔' }}</button>
						<button hover-class="none" class="pill primary" @click="edit(chosen)"><hako-icon name="edit" color="#fff" :size="18" />{{ chosen.status === 'posted' ? '编辑账单' : chosen.duplicateId ? '仍要入账' : chosen.status === 'failed' ? '手动补录' : '核对入账' }}</button>
					</view>
					<hako-gallery v-if="preview !== null" :photos="chosen.imageIds.map(image)" :start="preview" @close="preview = null" />
				</view>
			</template>
			<hako-sheet v-if="sheet" :title="sheet" @close="sheet = ''">
				<template v-if="sheet === '设置预算'">
					<view class="budget-input">
						<view class="between"><text>{{ monthText }}共同预算</text><text class="muted">已支出 {{ show(book.netCents) }}</text></view>
						<view class="row"><text>¥</text><input class="fill" v-model="budget" type="digit" focus placeholder="0.00" confirm-type="done" @confirm="saveBudget" /></view>
					</view>
					<view class="budget-hint" :class="{ error: budget && !validBudget }">{{ budgetHint }}</view>
					<view class="actions">
						<button hover-class="none" v-if="book.budgetCents" class="pill danger" :disabled="savingBudget" @click="budget = '0';saveBudget()">取消预算</button>
						<button hover-class="none" class="pill primary" :disabled="!validBudget || savingBudget" @click="saveBudget">{{ savingBudget ? '保存中…' : '保存预算' }}</button>
					</view>
				</template>
				<template v-else>
					<view class="heading">付款人</view>
					<view class="chips"><button hover-class="none" v-for="(n,i) in names" :key="i" class="chip" :class="{ chosen: person === idAt(i) }" @click="person = person === idAt(i) ? '' : idAt(i)">{{ n }}</button></view>
					<view class="heading">分类</view>
					<view class="chips"><button hover-class="none" v-for="c in book.categories" :key="c.name" class="chip" :class="{ chosen: filter === c.name }" @click="filter = filter === c.name ? '' : c.name">{{ c.icon }} {{ c.name }}</button></view>
					<button hover-class="none" class="pill" @click="sheet = ''">完成</button>
				</template>
			</hako-sheet>
		</template>
		<template v-else>
			<hako-header title="双人账本" />
			<hako-empty v-if="!auth.busy && (!space.signedIn || space.pair === null)" :art="artwork + 'ledger/book.png'"
				title="和另一半一起记账" :hint="space.signedIn ? '开启双人空间后，就能用 AI 图片记账并共享支出。' : '记录日常开销，一起安排每月预算。'"
				:action="space.signedIn ? '开启双人空间' : '登录后查看账单'" @action="!space.signedIn && incoming ? account('login','resume=1') : personal('space')" />
			<hako-empty v-else-if="space.failed || !loading" failed :title="space.failed ? '暂时无法连接双人空间' : '账本加载失败'"
				action="重新加载" @action="space.failed ? space.refresh() : reload()" />
			<hako-skeleton v-else layout="ledger" label="正在读取账单" />
		</template>
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { computed,ref,watch,onUnmounted } from 'vue'
	import { onLoad,onShow,onHide } from '@dcloudio/uni-app'
	import Messages from './messages.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoGallery from '@/components/hako-gallery/hako-gallery.vue'
	import { ApiError } from '@/api/request'
	import { ledgerMonth,ledger,ledgerError,type Bill,type Month } from './api'
	import { useTheme } from '@/composables/useTheme'
	import { useSpace } from '@/stores/space'
	import { useAuthStore } from '@/stores/auth'
	import { account, personal } from '@/utils/navigation'
	import { useDinner } from '@/stores/dinner'
	import { now,money,when,net,title,image,fields,confirm } from './helpers'
	import Composer from './composer.vue'
	import Scan from './scan.vue'
	import Voice from './voice.vue'

	const { theme } = useTheme()
	const space = useSpace()
	const auth = useAuthStore()
	const dinner = useDinner()
	const names = computed(() => [dinner.me,dinner.partner])
	const avatars = computed(() => [dinner.avatar,space.partnerAvatar])
	const spaceId = ref('')
	const api = computed(() => ledger(spaceId.value))
	const book = ref<Month>()
	const loading = ref(true)
	const month = ref(now().slice(0,7))
	const monthText = computed(() => (month.value.slice(0,4) === now().slice(0,4) ? '' : month.value.slice(0,4) + '年') + Number(month.value.slice(5)) + '月')
	const headings = { home:'双人账本',pending:'待处理',report:'月报',detail:'账单详情',edit:'',scan:'',voice:'' }
	const screen = ref<keyof typeof headings>('home')
	const chosen = ref<Bill>()
	const duplicate = ref<Bill>()
	const gross = computed(() => chosen.value?.items.reduce((sum,i) => sum+i.amountCents,0) ?? 0)
	const refund = ref(false)
	const preview = ref<number|null>(null)
	const retry = ref<Bill[]>([])
	const retryPhotos = computed(() => book.value?.pending.filter(b => !b.voice && b.imageIds.length).slice(0,9) ?? [])
	const sheet = ref('')
	const budget = ref('')
	const validBudget = computed(() => /^\d{1,7}(\.\d{1,2})?$/.test(budget.value))
	type Notice = { id: string; text: string; undo?: () => Promise<Bill>; edit?: Bill }
	const notice = ref<Notice>()
	const hidden = ref(uni.getStorageSync('hako:hide-balance') === true)
	watch(hidden,value => { uni.setStorageSync('hako:hide-balance',value); notice.value = undefined })
	const searching = ref(false)
	const query = ref('')
	const filter = ref('')
	const person = ref('')
	const show = (cents: number) => hidden.value ? '••••' : money(cents)
	const who = (id: string) => names.value[id === book.value?.userId ? 0 : 1]
	const idAt = (i: number) => (i ? book.value?.partnerId : book.value?.userId) || ''
	const icon = (category: string) => book.value?.categories.find(c => c.name === category)?.icon || '📦'
	const colors: Record<string,string> = { 餐饮:'#fff1eb',买菜:'#eaf8e9',饮品:'#fcf4e7',娱乐:'#f0edff',交通:'#fff6db',购物:'#ffebf0' }
	const tint = (category: string) => colors[category] || '#edf3ff'
	const overBudget = computed(() => !hidden.value && !!book.value && book.value.netCents > book.value.budgetCents)
	const filtered = computed(() => Boolean(query.value.trim() || filter.value || person.value))
	function resetFilters() {
		filter.value = person.value = query.value = ''
		searching.value = false
	}
	const balanceLabel = computed(() => {
		if (!book.value) return ''
		const balance = book.value.budgetCents - book.value.netCents
		return (balance < 0 && !hidden.value ? '超出 ' : '剩余 ') + show(Math.abs(balance))
	})
	const totals = computed(() => [0,1].map(i => book.value?.bills.filter(b => b.payerId === idAt(i)).reduce((sum,b) => sum+net(b),0) ?? 0))
	const groups = computed(() => {
		const result: { date: string; bills: Bill[]; sum: number }[] = []
		const q = query.value.trim().toLowerCase()
		for (const b of book.value?.bills ?? []) {
			if (person.value && b.payerId !== person.value) continue
			if (filter.value && b.category !== filter.value && !b.items.some(i => i.category === filter.value)) continue
			if (q && ![b.merchant,b.note,b.category,...b.items.map(i => i.name + i.category)].join(' ').toLowerCase().includes(q)) continue
			const date = b.spentAt.slice(0,10)
			if (date !== result[result.length-1]?.date) result.push({ date,bills: [],sum: 0 })
			const group = result[result.length-1]
			group.bills.push(b)
			group.sum += net(b)
		}
		return result
	})
	function dayLabel(date: string) {
		const days = (Date.parse(now().slice(0,10)) - Date.parse(date)) / 86400000
		return days === 0 ? '今天' : days === 1 ? '昨天' : '周' + '日一二三四五六'[new Date(date).getUTCDay()]
	}

	const activeSpaceId = computed(() => space.demo ? '' : space.pair?.id || '')
	let revision = 0
	async function reload(silent = false) {
		if (!spaceId.value || spaceId.value !== activeSpaceId.value) { loading.value = false; return }
		const request = ++revision
		loading.value = true
		try {
			const value = await ledgerMonth(spaceId.value,month.value)
			if (request === revision) book.value = value
		} catch (err) {
			if (request === revision && silent && err instanceof ApiError && err.status === 404) void space.refresh()
			if (request === revision && !silent) { month.value = book.value?.month || month.value; ledgerError(err) }
		} finally { if (request === revision) loading.value = false }
	}
	watch(activeSpaceId, id => {
		if (spaceId.value && spaceId.value !== id) {
			revision++
			book.value = undefined
			chosen.value = duplicate.value = undefined
			notice.value = undefined
			retry.value = []
			sheet.value = ''
			screen.value = 'home'
			resetFilters()
			loading.value = false
		}
		spaceId.value = id
		if (id) void reload()
	},{ immediate:true })
	const incoming = ref('')
	onLoad(q => {
		if (typeof q?.billId === 'string' && /^[a-f0-9-]{36}$/.test(q.billId)) incoming.value = q.billId
	})
	watch([book,incoming],async ([current,id]) => {
		if (!current || !id) return
		try {
			const bill = await api.value.get(id)
			if (current !== book.value || incoming.value !== id) return
			incoming.value = ''
			if (screen.value !== 'home') return
			if (bill.spentAt.slice(0,7) !== month.value) changeMonth(bill.spentAt)
			await detail(bill)
		} catch (e) {
			if (current !== book.value || !auth.signedIn) return
			incoming.value = ''
			ledgerError(e)
		}
	})
	const visible = ref(false)
	onShow(() => {
		visible.value = true
		if (!loading.value && !incoming.value && screen.value === 'home') void reload()
	})
	onHide(() => { visible.value = false })
	// 只同步前台列表，避免后台轮询和覆盖编辑中的草稿。
	watch(() => visible.value && spaceId.value && ['home','report','pending'].includes(screen.value), (active,_,cleanup) => {
		if (!active) return
		const refresh = setInterval(() => {
			if (book.value && !loading.value && !incoming.value) void reload(true)
		}, 10000)
		cleanup(() => clearInterval(refresh))
	})
	watch(screen,() => uni.pageScrollTo({ scrollTop: 0,duration: 0 }))
	function changeMonth(value: string) { month.value = value.slice(0,7); void reload() }
	function home() { screen.value = 'home'; chosen.value = undefined; void reload() }
	function back() {
		if (screen.value === 'edit' && chosen.value) screen.value = 'detail'
		else if (screen.value !== 'home') home()
		else if (getCurrentPages().length > 1) uni.navigateBack()
		else uni.reLaunch({ url: '/pages/index/index' })
	}
	function edit(b?: Bill,isRefund = false) {
		notice.value = undefined
		chosen.value = b
		refund.value = isRefund
		screen.value = 'edit'
	}
	async function detail(b?: Bill) {
		if (!b) return home()
		chosen.value = b
		duplicate.value = undefined
		screen.value = 'detail'
		if (b.duplicateId) {
			try { duplicate.value = await api.value.get(b.duplicateId) } catch (e) { ledgerError(e) }
		}
	}
	function startScan(bills: Bill[] = []) { retry.value = bills; screen.value = 'scan' }
	const savingBudget = ref(false)
	const budgetHint = computed(() => {
		if (!budget.value) return '填入本月计划支出的金额。'
		if (!validBudget.value) return '最多输入 7 位整数和 2 位小数。'
		const cents = Math.round(Number(budget.value)*100)
		if (!cents) return '保存 0 元后，本月不设置预算。'
		const balance = cents - (book.value?.netCents ?? 0)
		return hidden.value ? '仅调整当前月份的预算。' : (balance < 0 ? '本月支出已超出预算 ' : '本月还可支出 ') + money(Math.abs(balance))
	})
	function editBudget() {
		budget.value = book.value?.budgetCents ? String(book.value.budgetCents/100) : ''
		sheet.value = '设置预算'
	}
	async function saveBudget() {
		if (!validBudget.value || savingBudget.value) return
		savingBudget.value = true
		try {
			await api.value.budget(month.value,Math.round(Number(budget.value) * 100))
			sheet.value = ''
			await reload()
		} catch (e) { ledgerError(e) }
		finally { savingBudget.value = false }
	}

	let timer: ReturnType<typeof setTimeout>
	function announce(value: Notice) {
		clearTimeout(timer)
		notice.value = value
		timer = setTimeout(() => { notice.value = undefined },8000)
	}
	onUnmounted(() => clearTimeout(timer))
	async function undo() {
		const action = notice.value?.undo
		if (!action) return
		notice.value = undefined
		try { await action(); home() } catch (e) { ledgerError(e) }
	}
	function saved(result: Bill,prior?: Bill) {
		if (result.status !== 'posted') { void detail(result); void reload(); return }
		month.value = result.spentAt.slice(0,7)
		if (refund.value && screen.value === 'edit') { void detail(result); void reload(); return }
		resetFilters()
		home()
		const editing = prior?.status === 'posted'
		announce({ id: result.id,edit: result,text: editing ? '修改已保存' : '已记账 ' + show(result.amountCents),
			undo: () => editing ? api.value.save(result,fields(prior)) : api.value.remove(result) })
	}
	async function remove() {
		const b = chosen.value
		if (!b) return
		const posted = b.status === 'posted'
		const refunds = b.refunds.map(r => '退款 ' + when(r.spentAt) + ' ' + show(r.amountCents)).join('\n')
		const summary = [title(b) + ' ' + show(b.amountCents), who(b.payerId) + '支付 · ' + when(b.spentAt), refunds,
			posted ? '双方将同时移除账单、关联退款及凭证，支出减少 ' + show(net(b)) : '将移除待核对记录，不影响已入账账单。'].filter(Boolean).join('\n')
		if (!await confirm(posted ? '删除这笔账单？' : '跳过这笔？',summary,posted ? '确认删除' : '跳过')) return
		try {
			const removed = await api.value.remove(b)
			home()
			if (posted) announce({ id: b.id,text: '已删除 1 笔账单',undo: () => api.value.restore(removed) })
		} catch (e) { ledgerError(e) }
	}
	async function cancelRefund(r: Bill['refunds'][number]) {
		const b = chosen.value
		if (!b || !await confirm('撤销这条退款记录？','退款 ' + show(r.amountCents) + '，撤销后支出 ' + show(net(b)+r.amountCents) + '。仅修改账本。','确认撤销')) return
		try { chosen.value = await api.value.undoRefund(b,r.id); await reload() } catch (e) { ledgerError(e) }
	}

	usePullRefresh(async () => {
		if (!loading.value && ['home','pending','report'].includes(screen.value)) await reload()
	})
</script>
<style scoped>
	.ledger { background: var(--page-glow); color: #111a2b; font-variant-numeric: tabular-nums; }
	.ledger .panel { border-radius: 24px; }
	.ledger .chip { min-height: 44px; max-width: 100%; overflow-wrap: anywhere; }
	.ledger .tools button { border-radius: 16px; }
	.body { padding: 8px 16px calc(158px + env(safe-area-inset-bottom)); }
	.hero { position: relative; padding: 8px 16px 16px; border-radius: 24px; background: radial-gradient(ellipse at 95% 6%,#aeeaf0 0,transparent 48%),linear-gradient(125deg,#e3fff8,#c4f8ef 60%,#dafff6); border: 1px solid white; box-shadow: 0 7px 16px #9ce3ea42; }
	.wallet { position: absolute; top: 14px; right: 23px; width: 81px; height: 76px; transform: rotate(11deg); pointer-events: none; }
	.coin { position: absolute; background: #ffd161; border: 3px double #e89c37; width: 28px; height: 28px; border-radius: 50%; top: 9px; left: 9px; box-shadow: 12px 3px #ffd978; }
	.love { position: absolute; right: 3px; color: #fc92a8; top: -17px; font-size: 50px; text-shadow: 2px 4px #e86c88; }
	.leather { position: absolute; top: 25px; width: 76px; height: 48px; border-radius: 11px; background: linear-gradient(135deg,#afffea,#5cddaf); box-shadow: inset 3px 3px 3px #ffffffbd,4px 3px #34b48e,0 8px 12px #288b7252; }
	.leather view { width: 32px; height: 19px; position: absolute; top: 14px; right: -5px; border-radius: 12px 3px 3px 12px; background: radial-gradient(circle at 10px 9px,#fff2ae,#eeb653 5px,#77e7ba 6px); box-shadow: 0 2px 5px #22946c; }
	.ledger .big { font-size: clamp(31px,9.7vw,40px); line-height: 1.28; font-weight: 750; letter-spacing: -1px; position: relative; }
	.ledger .compact { font-size: 28px; }
	.ledger .large .wallet { transform: scale(.75) rotate(10deg); transform-origin: top right; }
	.people { margin: 16px 0 0; justify-content: space-between; }
	.person { font-size: 14px; gap: 6px; font-weight: 600; }
	.person + .person { border-left: 1px solid #93dbcc; padding-left: 12px; margin-left: 10px; }
	.person-info { display: flex; align-items: center; gap: 5px; min-width: 0; }
	.person-info .ellipsis { min-width: 0; }
	.stacked .person-info { display: block; }
	.person-info text { display: block; }
	.paid { white-space: nowrap; }
	.avatar { width: 34px; height: 34px; flex: none; }
	.hero .budget { display: block; width: 100%; color: #325f59; font-size: 13px; padding: 4px 0 0; }
	.budget-data { flex-wrap: wrap; gap: 4px; }
	.exceeded .leftover { color: #ad4818; font-weight: 600; }
	.exceeded .track view { background: #e88643; }
	.report-summary { margin-bottom: 16px; padding-top: 18px; }
	.report-summary .edit-budget { gap: 8px; border-radius: 16px; background: #ffffff9c; color: #166754; font-weight: 600; margin-top: 16px; padding: 0 12px; width: 100%; justify-content: center; }
	.budget-input { padding: 16px; background: #e6faf5; border-radius: 20px; }
	.budget-input .row { margin-top: 8px; gap: 6px; font-weight: 650; font-size: 32px; }
	.budget-input input { height: 48px; font-size: 32px; }
	.budget-hint { color: #516070; font-size: 14px; margin: 12px 4px 20px; }
	.budget-hint.error { color: #c62e3a; }
	.track { height: 7px; background: #ffffffab; margin: 12px 0 6px; border-radius: 8px; }
	.track view { background: #24c8a4; height: 100%; border-radius: inherit; transition: width 240ms ease-out, background-color 180ms ease; }
	.ledger .queue { width: 100%; background: var(--tint); color: var(--accent); padding: 12px; border-radius: 14px; margin-top: 12px; }
	.queue .row,.report { gap: 5px; }
	.tools { margin: 16px 0 4px; }
	.chart { display: flex; align-items: flex-end; height: 18px; gap: 3px; }
	.chart view { width: 4px; border-radius: 2px; background: currentColor; height: 9px; }
	.chart view:nth-child(2) { height: 17px; }
	.chart view:nth-child(3) { height: 13px; }
	.loading { padding: 22vh 16px 0; gap: 8px; }
	.section { font-weight: 700; font-size: 20px; }
	.day { padding: 12px 2px 10px; }
	.day .row, .line { gap: 10px; }
	.ledger .bill { width: 100%; gap: 10px; padding: 14px; min-height: 72px; }
	.bill + .bill,.line + .line { border-top: 1px solid #f0f2f5; }
	.symbol { width: 46px; height: 46px; flex: none; background: #f9f6f2; border-radius: 50%; font-size: 29px; }
	.bill .heading { font-size: 16px; margin-right: 5px; min-width: 0; }
	.sub { color: #6c7382; font-size: 13px; margin-top: 3px; }
	.price { font-size: 18px; font-weight: 650; white-space: nowrap; }
	.ledger .primary { flex: 1.5; }
	.ledger .methods { gap: 8px; }
	.ledger .methods .pill { gap: 4px; font-size: 15px; }
	.ledger .speech { background: #dff8f0; color: #087661; }
	.ledger .footer { padding: 12px 16px max(20px,env(safe-area-inset-bottom)); background: #fffffff7; border-top: 1px solid #e4e4e7; }
	.ledger .field,.chips,.summary { margin-bottom: 14px; }
	.body .search { background: white; padding-left: 14px; gap: 8px; border-radius: 16px; margin: 8px 0; }
	.summary { padding: 16px; overflow-wrap: anywhere; }
	.stat { margin-top: 20px; }
	.stat .track { background: #ecf2f7; }
	.stat-value { min-width: 80px; font-weight: 650; text-align: right; }
	.percent { color: #6a7584; font-size: 13px; }
	.product { gap: 8px; font-variant-numeric: tabular-nums; }
	.kind { flex-shrink: 0; white-space: nowrap; background: #f3f6fb; color: #46576a; padding: 4px 8px; font-size: 13px; border-radius: 12px; }
	.subtotal { border-top: 1px dashed #d3deeb; margin-top: 8px; }
	.summary .payer { max-width: 54%; }
	.summary .line { padding: 4px 0; }
	.summary .between.line text { max-width: 70%; text-align: right; }
	.summary .bill { padding: 12px 0; }
	.refund-link { width: 100%; gap: 10px; border-top: 1px solid var(--line); font-weight: 600; }
	.summary.check { background: #fff8e9; }
	.check .badge { height: 42px; width: 42px; margin-right: 12px; background: #ffecc4; border-radius: 50%; border: 2px solid white; }
	.check .comparison { width: 100%; margin: 10px 0; padding: 12px; background: white; border-radius: 14px; gap: 8px; }
	.caption { text-align: center; font-size: 18px; font-weight: 650; margin: 8px 0 4px; }
	.detail-price,.unknown { margin: 4px auto 14px; }
	.unknown { color: #8e5417; font-size: 21px; font-weight: 600; }
	.line { min-height: 44px; }
	.logo { font-size: 48px; height: 78px; width: 78px; margin: 2px auto; border-radius: 50%; }
	.ledger .refund { color: #13864b; font-size: 14px; }
	.thumb { width: 56px; height: 56px; border-radius: 12px; }
	.gallery { gap: 8px; margin-top: 10px; }
	.picture { height: 160px; border-radius: 12px; }
	.ledger .toast { gap: 8px; color: white; background: #1f2d43; padding: 4px 12px; border-radius: 14px; margin-bottom: 10px; animation: hako-toast-up 180ms var(--out); }
	.toast button { color: #99caff; }
	@media (max-width: 375px) {
		.person-info { display: block; }
		.person-info .ellipsis { font-size: 13px; font-weight: 400; }
		.person + .person { padding-left: 8px; margin-left: 6px; }
		.avatar { height: 28px; width: 28px; }
		.wallet { transform: scale(.8) rotate(10deg); transform-origin: top right; }
		.ledger .large .wallet { display: none; }
		.ledger .bill { padding: 12px; gap: 8px; }
		.bill .price { font-size: 16px; }
		.symbol { width: 38px; height: 38px; font-size: 25px; }
		.ledger .primary { flex: 1.25; }
	}
	.flash { animation: flash 1.5s ease-out; }
	@keyframes flash { from { background: #ddf9ec; } to { background: white; } }
</style>
