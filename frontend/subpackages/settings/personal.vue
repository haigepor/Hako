<template>
	<view class="life" :class="section" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<hako-header :title="titles[section]" />
		<view v-if="section === 'edit'" class="inset">
			<button hover-class="none" class="center portrait" :disabled="saving" aria-label="更换头像" @click="dialog = '更换头像'"><image class="avatar" :src="avatar" mode="aspectFill" /><view class="camera center"><hako-icon name="camera" color="#fff" :size="19" /></view></button>
			<view v-if="avatarDraft && !space.demo" class="avatar-status">{{ saving ? uploadStatus : '保存后更新头像' }}</view>
			<view class="panel">
				<button hover-class="none" class="row entry" @click="prompt('修改昵称', nickname)"><text>昵称</text><text class="fill nickname ellipsis">{{ nickname }}</text><hako-icon name="next" :size="15" /></button>
				<button hover-class="none" class="row entry" @click="prompt('选择生日', birthday)"><text class="fill">生日</text>{{ birthLabel }}<hako-icon name="next" :size="15" /></button>
				<button hover-class="none" class="bio" @click="prompt('个性签名', signature)">个性签名<view class="muted">{{ signature || '写一句介绍自己吧' }}</view></button>
			</view>
		</view>
		<view v-else-if="section === 'taste'" class="inset">
			<view class="row taste-name">
				<image class="avatar" :src="store.avatar" mode="aspectFill" />
				<view class="heading">{{ store.me }}<view class="muted">{{ space.pair?.settings.shareTaste ? "对方可见" : "仅自己可见" }}</view></view>
			</view>
			<view class="panel padded">
				<view class="heading">口味</view>
				<view class="chips">
					<button hover-class="none" v-for="item in flavors" :key="item" class="chip" :class="{ chosen: tastes.includes(item) }" @click="toggle(item)">
						{{ item }}<hako-icon v-if="tastes.includes(item)" name="check" :color="theme.accent" :size="16" />
					</button>
				</view>
			</view>
			<view class="heading avoid">不吃的食材</view>
			<view class="chips">
				<button hover-class="none" v-for="(item, i) in avoid" :key="item" class="chip danger" @click="avoid.splice(i, 1)">{{ item }}<hako-icon name="x" :size="14" color="#ef444e" /></button>
				<button hover-class="none" class="chip chosen" @click="prompt('添加忌口', '')">添加</button>
			</view>
			<view class="panel padded">
				<view class="heading">其他备注</view>
				<button hover-class="none" class="field" @click="prompt('其他备注', preference)">{{ preference || '补充口味偏好' }}</button>
			</view>
		</view>
		<view v-else-if="section === 'favorites'" class="inset">
			<view v-if="removed" class="undo row">
				<text class="fill ellipsis">已取消收藏「{{ removed.name }}」</text>
				<button hover-class="none" class="touch center" @click="restore">撤销</button>
				<button hover-class="none" class="touch center" aria-label="关闭提示" @click="removed = undefined"><hako-icon name="x" color="#fff" :size="17" /></button>
			</view>
			<view v-if="favorites.length" class="panel">
				<view v-for="dish in favorites" :key="dish.id" class="row favorite">
					<button hover-class="none" class="row fill" @click="kitchen('dish','id=' + dish.id)">
						<view class="media" ><hako-photo :src="dish.photo" /></view>
						<view class="heading fill"><view class="ellipsis">{{ dish.name }}</view><view class="muted">{{ dish.minutes ? dish.minutes + ' 分钟' : dish.category }}</view></view>
					</button>
					<button hover-class="none" class="touch center" aria-label="取消收藏" @click="unmark(dish)"><hako-icon name="heartOn" color="#ef4058" /></button>
				</view>
			</view>
			<hako-skeleton v-else-if="store.loading || auth.busy || (space.signedIn && space.pair === undefined && !space.failed)" layout="dish" label="正在加载收藏" />
			<hako-empty v-else-if="store.failure || space.failed" :art="artwork + 'settings/favorites.png'"
				title="收藏加载失败" action="重新加载" @action="retryFavorites" />
			<hako-empty v-else :art="artwork + 'settings/favorites.png'" title="还没有收藏"
				hint="点亮菜品详情里的爱心，喜欢的菜就会留在这里。" action="去双人厨房" @action="kitchen('choose')" />
			<view v-if="favorites.length" class="footer save"><button hover-class="none" class="pill" @click="kitchen('choose')">去双人厨房</button></view>
		</view>
		<view v-else-if="section === 'feedback'" class="inset">
			<hako-empty v-if="receipt" :art="artwork + 'life/diary.webp'" title="谢谢你的反馈"
				:hint="'反馈编号 · ' + receipt" action="再写一条" @action="receipt = ''" />
			<template v-else>
				<view class="panel feedback">
					<textarea v-model="feedback" :disabled="saving" placeholder="在哪个页面遇到了什么问题？也欢迎告诉我们你的建议。" maxlength="500" @input="sent = ''" />
					<view class="muted">{{ feedback.length }} / 500</view>
				</view>
				<view class="feedback-hint">反馈仅发送给 Hako 团队。请勿填写密码、验证码或银行卡信息。</view>
				<button hover-class="none" v-if="!space.signedIn && !space.demo" class="pill" @click="account('login','resume=1')">登录后提交</button>
				<button hover-class="none" v-else class="pill" :disabled="saving || !feedback.trim()" @click="submitFeedback">{{ saving ? '提交中…' : '提交反馈' }}</button>
				<view v-if="sent" class="notice">{{ sent }}</view>
				<button hover-class="none" v-if="sent && !space.demo && feedback" class="link center copy" @click="copyFeedback">复制反馈内容</button>
			</template>
		</view>
		<view v-else-if="section === 'tutorial'" class="inset">
			<view class="row lesson">
				<view class="fill">今晚吃什么？<view class="muted">从选菜到上桌，一起安排。</view></view>
				<image :src="artwork + 'life/pan.webp'" mode="aspectFit" />
			</view>
			<view class="panel">
				<button hover-class="none" v-for="item in lessons" :key="item.name" class="entry row" @click="kitchen(item.target)">
					<hako-icon :name="item.icon" :color="theme.accent" /><text class="fill">{{ item.name }}</text><hako-icon name="next" :size="15" />
				</button>
			</view>
			<view class="footer save"><button hover-class="none" class="pill" @click="kitchen('choose')">去双人厨房</button></view>
		</view>
		<view v-else class="inset">
			<view v-for="(list, i) in groups" :key="i" class="panel group">
				<button hover-class="none" v-for="item in list" :key="item.label" class="row entry" @click="help(item.label)">
					<hako-icon :name="item.icon" :color="theme.accent" />
					<text class="fill">{{ item.label }}</text><text class="muted">{{ item.value }}</text><hako-icon name="next" :size="15" />
				</button>
			</view>
		</view>
		<view v-if="section === 'edit' || section === 'taste'" class="footer save"><button hover-class="none" class="pill" :disabled="saving" @click="save">{{ saving ? '保存中…' : saveFailed ? '重新保存' : '保存' }}</button></view>
		<hako-editor v-if="suggestions[dialog]" class="editor" :nickname="dialog === '修改昵称' && !space.demo" :title="dialog" :initial="value" :suggestions="space.demo || dialog === '添加忌口' ? suggestions[dialog] : []"
			:date="dialog === '选择生日'" :optional="dialog === '个性签名' || dialog === '其他备注'" :limit="dialog === '个性签名' ? 60 : dialog === '添加忌口' ? 24 : 32" @close="dialog = ''" @confirm="confirm" />
		<hako-sheet v-else-if="dialog" :title="dialog" @close="dialog = ''">
			<template v-if="dialog === '更换头像'">
				<!-- #ifdef MP-WEIXIN -->
				<button v-if="!space.demo" class="pill wechat-avatar" hover-class="none" open-type="chooseAvatar" @chooseavatar="wechatAvatar" @error="avatarError">使用微信头像</button>
				<!-- #endif -->
				<view v-if="space.demo" class="center samples">
					<button hover-class="none" v-for="(src, i) in portraits" :key="src" :aria-label="'选择头像' + (i + 1)" @click="selectAvatar(src)">
						<image :src="src" class="avatar" mode="aspectFill" />
					</button>
				</view>
				<view class="decisions">
					<button hover-class="none" class="pill cancel" @click="dialog = ''">取消</button>
					<button hover-class="none" class="pill soft" @click="photo">从相册选择</button>
				</view>
			</template>
			<template v-else>
				<view class="message">请核对邮箱地址，再检查垃圾邮件。倒计时结束后，可以在验证页面重新发送。</view>
				<button hover-class="none" class="pill" @click="dialog = ''">知道了</button>
			</template>
		</hako-sheet>
	</view>
</template>

<script setup lang="ts">
	import { usePullRefresh } from '@/composables/usePullRefresh'
	import { artwork } from '@/utils/artwork'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { computed, ref, watch } from 'vue'
	import { onLoad, onShow } from '@dcloudio/uni-app'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { useTheme } from '@/composables/useTheme'
	import HakoEditor from '@/components/hako-editor/hako-editor.vue'
	import { useSpace } from '@/stores/space'
	import { useDinner, type Dish } from '@/stores/dinner'
	import { imageBatch } from '@/api/images'
	import { saveProfile, sendFeedback } from '@/api/auth'
	import { submissionId } from '@/api/records'
	import { ApiError } from '@/api/request'
	import { taste } from '@/api/kitchen'
	import { showError } from '@/api/validation'
	import { useAuthStore } from '@/stores/auth'
	import { kitchen, account, choosePhoto, personal } from '@/utils/navigation'

	const { theme } = useTheme()
	const store = useDinner()
	const space = useSpace()
	const auth = useAuthStore()
	const upload = imageBatch()
	const saving = ref(false)
	const portraits = ['/static/life/man.jpg', '/static/life/yu.jpg']
	const feedback = ref('')
	const sent = ref('')
	const receipt = ref('')
	let submission: { clientId: string; content: string } | undefined
	const titles: Record<string, string> = { edit: '编辑资料', favorites: '我的收藏', taste: '口味偏好', feedback: '意见反馈', tutorial: '一起选菜', help: '帮助与反馈' }
	const section = ref('edit')
	onLoad(query => {
		const target = query?.section
		if (target === 'account' || target === 'space') {
			account(!space.signedIn ? 'login' : target === 'account' ? 'security' : 'space', '', true)
		} else if (target && titles[target]) section.value = target
	})
	onShow(() => {
		if (section.value === 'favorites') void store.refresh(false)
	})
	async function retryFavorites() {
		if (space.failed) await space.refresh()
		if (store.failure) await store.refresh(false)
	}
	const nickname = ref(store.me)
	const avatarDraft = ref('')
	const avatar = computed(() => avatarDraft.value || store.avatar)
	const uploadStatus = ref('')
	const saveFailed = ref(false)
	const birthday = ref(store.birthday)
	const signature = ref(store.signature)
	const flavors = ['少糖', '少盐', '少油', '清淡', '微辣', '重辣']
	const tastes = ref([...store.tastes])
	const avoid = ref([...store.avoid])
	const preference = ref(store.preference)
	let dirty = false
	watch(() => [store.me, store.birthday, store.signature, store.tastes, store.avoid, store.preference], () => {
		if (dirty || saving.value) return
		nickname.value = store.me
		birthday.value = store.birthday
		signature.value = store.signature
		tastes.value = [...store.tastes]
		avoid.value = [...store.avoid]
		preference.value = store.preference
	})
	const birthLabel = computed(() => {
		if (!birthday.value) return '未设置'
		const [, month, day] = birthday.value.split('-').map(Number)
		return month + ' 月 ' + day + ' 日'
	})
	const favorites = computed(() => store.dishes.filter(d => d.favorite))
	const removed = ref<Dish>()
	const dialog = ref('')
	const value = ref('')
	const suggestions: Record<string, string[]> = {
		修改昵称: ['小满', '小满同学', '小鱼'],
		选择生日: ['2000-05-20', '2000-06-01', '2000-12-19'],
		个性签名: ['喜欢晴天和你做的饭', '一日三餐，慢慢喜欢', '今天也要好好吃饭'],
		添加忌口: ['香菜', '芹菜', '折耳根'],
		其他备注: ['鸡翅喜欢煎香一点', '喜欢番茄炒蛋多留汁', '晚饭清淡一点']
	}
	const groups = [
		['如何邀请另一半？', '如何一起选菜？', '收不到验证码？', '意见反馈'],
		['用户协议', '隐私政策', '食材图标许可']
	].map(list => list.map(label => ({ label, icon: 'chat' as const, value: '' })))
	const lessons = [
		{ name: '点一下，加入共享菜单', icon: 'add', target: 'choose' },
		{ name: '两个人想吃，只做一份', icon: 'pot', target: 'menu' },
		{ name: '下班买菜，勾掉已有食材', icon: 'cart', target: 'shopping' },
		{ name: '吃完留下照片', icon: 'camera', target: 'record' }
	] as const

	function help(label: string) {
		switch (label) {
			case '食材图标许可': return uni.showModal({
				title: label, showCancel: false,
				content: 'Food Icon Pack Classic · Michael Bollin\nhttps://foodiconpack.com\n图标已按食材类别配色。\nCC BY 4.0\nhttps://creativecommons.org/licenses/by/4.0/'
			})
			case '用户协议': return account('legal')
			case '隐私政策': return account('legal','type=privacy')
			case '如何邀请另一半？': return personal('space')
			case '如何一起选菜？': return personal('tutorial')
			case '意见反馈': return personal('feedback')
			default: dialog.value = label
		}
	}
	async function submitFeedback() {
		const content = feedback.value.trim()
		if (saving.value || !content) return
		if (space.demo) { sent.value = '已提交反馈（预览）'; return }
		if (submission?.content !== content) submission = { clientId: submissionId(), content }
		saving.value = true
		sent.value = ''
		try {
			receipt.value = (await sendFeedback(submission.clientId, content)).slice(0, 8)
			feedback.value = ''
			submission = undefined
		} catch (error) {
			sent.value = error instanceof ApiError && error.status === 429
				? '每小时可提交 5 条，请稍后再试。' : '未确认提交成功，请重试或复制内容。'
		} finally { saving.value = false }
	}
	function copyFeedback() {
		uni.setClipboardData({
			data: feedback.value.trim(),
			success() { sent.value = '反馈内容已复制。' },
			fail() { sent.value = '暂时无法提交，请保留反馈内容。' }
		})
	}
	function prompt(label: string, current: string) {
		if (saving.value) return
		dialog.value = label
		value.value = current
	}
	function confirm(text: string) {
		dirty = true
		if (dialog.value === '修改昵称') nickname.value = text
		if (dialog.value === '个性签名') signature.value = text
		if (dialog.value === '选择生日') birthday.value = text
		if (dialog.value === '其他备注') preference.value = text
		if (dialog.value === '添加忌口') {
			const norm = text.trim().normalize('NFKC').toLowerCase()
			if (norm && !avoid.value.some(v => v.normalize('NFKC').toLowerCase() === norm)) avoid.value.push(text.trim())
		}
		dialog.value = ''
	}
	function wechatAvatar(event: { detail: { avatarUrl?: string } }) {
		const path = event.detail.avatarUrl
		if (path) selectAvatar(path)
	}
	function selectAvatar(path: string) {
		if (saving.value || dialog.value !== '更换头像') return
		avatarDraft.value = path
		saveFailed.value = false
		dialog.value = ''
	}
	function avatarError(event: Event | { detail: { errMsg?: string } }) {
		if ('detail' in event && /cancel/i.test(event.detail?.errMsg || '')) return
		uni.showToast({ title: '无法使用这张头像，请重新选择', icon: 'none' })
	}
	function photo() {
		choosePhoto(selectAvatar, {
			sourceType: ['album'],
			fail: error => avatarError({ detail: error })
		})
	}
	function toggle(item: string) {
		dirty = true
		if (tastes.value.includes(item)) tastes.value = tastes.value.filter(t => t !== item)
		else tastes.value.push(item)
	}
	async function unmark(dish: Dish) {
		if (await store.mark(dish,false)) removed.value = dish
	}
	async function restore() {
		if (removed.value && await store.mark(removed.value,true)) removed.value = undefined
	}
	async function save() {
		if (saving.value) return
		saving.value = true
		saveFailed.value = false
		try {
			if (section.value === 'edit') {
				if (!nickname.value.trim()) throw new Error('请填写昵称')
				if (!space.demo) {
					uploadStatus.value = '正在准备头像…'
					const avatarImageId = avatarDraft.value ? await upload(avatarDraft.value, 'avatar', undefined, percent => {
						uploadStatus.value = percent < 100 ? '正在上传头像 ' + percent + '%' : '正在处理头像…'
					}) : undefined
					uploadStatus.value = '正在保存资料…'
					auth.user = await saveProfile({ nickname: nickname.value.trim(), bio: signature.value || null,
						birthday: birthday.value || null, ...(avatarImageId ? { avatarImageId } : {}) })
				} else store.$patch({ me: nickname.value, avatar: avatar.value, birthday: birthday.value, signature: signature.value })
			} else {
				const values = { tastes: tastes.value, avoid: avoid.value, preference: preference.value }
				store.$patch(space.demo ? values : await taste(values))
			}
			if (getCurrentPages().length > 1) uni.navigateBack()
			else uni.reLaunch({ url: '/pages/index/index' })
		} catch (e) {
			saveFailed.value = true
			showError(e)
		}
		finally { saving.value = false }
	}

	usePullRefresh(async () => {
		if (section.value === 'favorites' && store.scope) await store.refresh(false)
	})
</script>

<style scoped>
	.life { background: var(--page-glow); }
	.wechat-avatar { margin-top: 12px; width: 100%; }
	.avatar-status { margin: -20px 0 16px; color: #656977; text-align: center; font-size: 13px; }
	.samples { gap: min(12vw,60px); margin: 15px 0 42px; }
	.samples image { width: 106px; height: 106px; }
	.inset .feedback { padding: 18px; margin: 10px 0 18px; }
	.feedback textarea { width: 100%; height: 145px; line-height: 24px; }
	.feedback .muted { text-align: right; font-size: 13px; }
	.feedback-hint { color: #535967; font-size: 14px; margin: 0 4px 22px; }
	.copy { margin: 0 auto; }
	.inset .lesson { font-size: 21px; font-weight: bold; margin-bottom: 20px; background: linear-gradient(110deg,#fff4e2,#ffddbc); border-radius: 22px; padding: 10px 0 10px 18px; }
	.lesson image { width: 41%; height: 105px; }
	.lesson .muted { margin-top: 6px; font-size: 13px; color: #74513a; }
	.inset .undo { position: fixed; z-index: 6; bottom: calc(96px + var(--safe)); left: 16px; right: 16px; margin: auto; max-width: 420px; padding: 4px 2px 4px 16px; color: #fff; border-radius: 16px; background: #232a3b; animation: hako-toast-up 180ms var(--out); }
	.undo button { color: #abd3ff; font-weight: 600; }
	.inset .portrait { position: relative; width: 156px; height: 156px; margin: 14px auto 30px; }
	.portrait .camera { position: absolute; bottom: 4px; right: 5px; width: 36px; height: 36px; border: 3px solid white; border-radius: 50%; background: var(--accent); }
	.portrait image { width: 152px; height: 152px; }
	.nickname { text-align: right; }
	.bio { width: 100%; padding: 16px !important; }
	.bio .muted { margin-top: 14px; }
	.group { margin: 6px 0 22px; }
	.taste-name { gap: 16px; margin-bottom: 22px; }
	.taste-name image { width: 64px; height: 64px; flex: none; }
	.padded { padding: 16px; margin: 22px 0 30px; }
	.padded .chip { width: calc((100% - 16px) / 3); box-sizing: border-box; padding: 0; height: 48px; }
	.avoid { margin-left: 5px; }
	.chips { margin: 16px 0; }
	.padded .field { margin-top: 16px; }
	.favorite { padding: 13px; }
	.favorite .media { width: 84px; height: 75px; border-radius: 14px; margin-right: 14px; }
	.explain { padding: 14px 0 35px; }
</style>
