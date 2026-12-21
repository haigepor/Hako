<template>
		<view v-if="saved" class="inset">
			<view class="panel recap">
				<view class="row author"><image class="avatar" :src="store.avatar" /><view class="heading">{{ store.me }}<view class="muted">{{ dateLink ? dateLink.day : '今天 · 晚餐' }}</view></view></view>
				<view class="story-text">{{ saved.title }}</view>
				<image v-if="photo" class="cover" :src="photo" mode="aspectFill" @click="preview = photo" />
				<scroll-view v-else-if="linked.length" class="photos" scroll-x>
					<image v-for="dish in linked" :key="dish.id" :src="dish.photo" mode="aspectFill" @click="preview = dish.photo" />
				</scroll-view>
				<view v-if="linked.length" class="muted">记录时的菜单</view>
			</view>
			<button hover-class="none" class="center link" @click="home(2)">查看所有记录</button>
			<view class="footer save"><button hover-class="none" class="pill" @click="dateLink ? back() : kitchen('choose')">{{ dateLink ? '回到纪念日' : '回到厨房' }}</button></view>
		</view>
		<template v-else>
		<view class="inset">
			<button hover-class="none" class="panel center photo" @click="choosing = true">
				<image v-if="photo" :src="photo" mode="aspectFill" />
				<template v-else>
					<image class="camera" :src="artwork + 'life/diary.webp'" mode="aspectFit" />
					<view class="row"><hako-icon name="add" :color="theme.accent" :size="18" />{{ dateLink ? '添加今天的照片' : '添加晚餐照片' }}</view>
				</template>
			</button>
			<view class="panel story">
				<view class="between"><text class="heading">今天的小事</text><text class="muted">{{ title.length }} / 80</text></view>
				<textarea v-model="title" :placeholder="dateLink ? '这一天，你想记住什么？' : '今晚吃得好满足！'" maxlength="80" />
			</view>
			<view v-if="linked.length" class="panel story">
				<view class="between heading">{{ store.menuTitle }}<text class="muted">已关联</text></view>
				<view class="row pictures">
					<view v-for="item in linked" :key="item.id">
						<image v-if="item.photo" :src="item.photo" mode="aspectFill" />
						<text v-else>{{ item.name }}</text>
					</view>
				</view>
			</view>
		</view>
		<view class="footer save"><button class="pill" hover-class="none" @click="save"  :disabled="(!title.trim() && !photo && !linked.length)">保存到我们的日常</button></view>
		</template>
		<hako-gallery v-if="preview" :photos="[preview]" :start="0" @close="preview = ''" />
		<hako-sheet v-if="choosing" title="选择照片" @close="choosing = false">
			<button hover-class="none" class="option center" @click="pick('camera')">拍照</button>
			<button hover-class="none" class="option center" @click="pick('album')">从相册选择</button>
			<button hover-class="none" class="option center" @click="photo = ''; choosing = false">不使用照片</button>
		</hako-sheet>
</template>

<script setup lang="ts">
	import { artwork, kitchenArt } from '@/utils/artwork'
	import { computed, ref } from 'vue'
	import HakoGallery from '@/components/hako-gallery/hako-gallery.vue'
	import { useSpace } from '@/stores/space'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useDinner } from '@/stores/dinner'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { back, home, kitchen } from '@/utils/navigation'

	import { useTheme } from '@/composables/useTheme'
	const { theme } = useTheme()
	const store = useDinner()
	const space = useSpace()
	const props = defineProps<{ dish?:string; dateId?:string; day?:string }>()
	const dateLink = computed(() => props.dateId && props.day ? { day: props.day } : undefined)
	const linked = computed(() => !store.sample ? [] : props.dish ? store.dishes.filter(dish => dish.id === props.dish) : store.selected.map(item => item.dish))
	const title = ref('')
	const photo = ref('')
	const choosing = ref(false)
	const saved = ref<(typeof store.memories)[number]>()
	function pick(source: 'album' | 'camera') {
		choosing.value = false
		if (space.demo) { photo.value = kitchenArt + 'meal.jpg'; return }
		uni.chooseImage({ count: 1, sourceType: [source], sizeType: ['original', 'compressed'], success: res => { photo.value = res.tempFilePaths[0] } })
	}
	const preview = ref('')
	function save() {
		if (!title.value.trim() && !photo.value && !linked.value.length) {
			uni.showToast({ title: '写点什么或添加照片吧', icon: 'none' })
			return
		}
		const cover = linked.value.find(item => item.photo)?.photo
		store.memories.unshift({
			dishes: linked.value.map(dish => dish.id),
			title: title.value.trim() || '两个人的晚餐',
			photo: photo.value || cover || artwork + 'life/morning.webp',
			time: '今天 ' + new Date().toTimeString().slice(0, 5)
		})
		saved.value = store.memories[0]
	}
</script>

<style scoped>
	.life .inset { padding-top: 25px; }
	.inset .photo { height: 236px; flex-direction: column; gap: 20px; color: var(--accent); font-size: 16px; }
	.photo image { width: 100%; height: 100%; }
	.photo .camera { width: 112px; height: 110px; }
	.photo .row { gap: 4px; font-weight: 600; }
	@media (max-height: 740px) {
		.life .inset { padding-top: 12px; }
		.inset .photo { height: 175px; gap: 9px; }
		.photo .camera { height: 87px; }
	}
	.story { margin-top: 15px; padding: 16px; }
	.story textarea { width: 100%; height: 55px; margin-top: 16px; }
	.pictures { gap: 6px; margin-top: 20px; flex-wrap: wrap; }
	.pictures image { width: 48px; height: 49px; border-radius: 10px; }
	.life .option { height: 64px; border-bottom: 1px solid var(--line); font-size: 16px; }
	.recap { padding: 18px 16px 28px; margin-bottom: 30px; }
	.author { gap: 12px; }
	.author .avatar { width: 47px; height: 47px; }
	.story-text { margin: 25px 0; font-size: 17px; }
	.recap .cover { width: 100%; height: 205px; border-radius: 16px; margin-bottom: 22px; }
	.photos { white-space: nowrap; margin-bottom: 22px; }
	.photos image { display: inline-block; width: 158px; height: 170px; border-radius: 16px; margin-right: 9px; }
</style>
