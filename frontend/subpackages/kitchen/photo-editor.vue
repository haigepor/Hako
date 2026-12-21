<template>
	<view class="photos">
		<hako-header :title="src ? '裁剪照片' : '管理照片'" intercept @back="back" />
		<view v-if="src" class="crop">
			<view class="muted">{{ queue.length ? '还有 ' + (queue.length + 1) + ' 张待处理' : '正方形照片' }}</view>
			<view class="box"><image :src="src" mode="aspectFill" :style="{ transform: 'rotate(' + angle + 'deg)' }" /></view>
			<view class="center actions"><button hover-class="none" class="link" :disabled="busy" @click="angle += 90">旋转</button><button hover-class="none" class="link" :disabled="busy || !angle" @click="angle = 0">重置</button></view>
			<canvas class="output" canvas-id="output" />
			<view class="footer actions">
				<button hover-class="none" class="pill soft" :disabled="busy" @click="next">{{ queue.length ? '跳过' : '取消' }}</button>
				<button hover-class="none" class="pill" :disabled="busy" @click="crop">{{ busy ? '处理中…' : queue.length ? '保留并继续' : '使用照片' }}</button>
			</view>
		</view>
		<view v-else class="album">
			<view v-if="items.length" class="panel">
				<view class="media cover"><hako-photo :src="items[selected]" /></view>
				<view class="row tools">
					<button hover-class="none" class="link fill center" :disabled="selected === 0" @click="move(0)">{{ selected ? '设为封面' : '当前封面' }}</button>
					<button hover-class="none" class="link fill center" @click="open(true)">更换</button>
					<button hover-class="none" class="link fill center remove" @click="remove">移除</button>
				</view>
			</view>
			<button v-else class="cover panel center no-cover" hover-class="none" @click="open(false)">
				<image :src="artwork + 'kitchen/dine.png'" mode="aspectFit" />
				<view class="row"><hako-icon name="camera" :color="theme.accent" />添加第一张照片</view>
				<text class="muted">最多 9 张，第一张用作封面</text>
			</button>
			<view v-if="items.length" class="panel gallery">
				<view class="between heading">菜品照片<text class="muted">{{ items.length }} / 9</text></view>
				<view class="thumbs">
					<button hover-class="none" v-for="(item,i) in items" :key="item" :aria-label="'第' + (i+1) + '张照片'" :aria-checked="selected === i" @click="selected = i">
						<view class="media"><hako-photo :src="thumbnailPath(item)" /></view>
						<text v-if="!i" class="badge">封面</text>
						<view v-if="selected === i" class="selected-frame"><view class="tick center"><hako-icon name="check" color="#fff" :size="15" /></view></view>
					</button>
					<button v-if="items.length < 9" class="add" hover-class="none" aria-label="添加照片" @click="open(false)">
						<view class="center media"><hako-icon name="add" :color="theme.accent" :size="24" /><text>添加照片</text></view>
					</button>
				</view>
				<view v-if="items.length > 1" class="between order">
					<text class="muted">已选第 {{ selected + 1 }} 张</text>
					<view class="row">
						<button hover-class="none" class="link" :disabled="!selected" @click="move(selected - 1)">前移</button>
						<button hover-class="none" class="link" :disabled="selected === items.length - 1" @click="move(selected + 1)">后移</button>
					</view>
				</view>
				<view v-if="failed" class="error">请核对照片，完成后重新保存菜品。</view>
			</view>
			<view v-if="removed" class="between panel undo">已移除一张照片<button hover-class="none" class="link" @click="undo">撤销</button></view>
			<view class="footer"><button hover-class="none" class="pill" :disabled="busy" @click="finish">完成</button></view>
			<hako-sheet v-if="choose" :title="replacing ? '更换照片' : '添加照片'" @close="cancel">
				<button hover-class="none" class="center entry" @click="pick('camera')">拍照</button>
				<button hover-class="none" class="center entry" @click="pick('album')">从相册选择</button>
				<button hover-class="none" class="center entry muted" @click="cancel">取消</button>
			</hako-sheet>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { artwork, kitchenArt } from '@/utils/artwork'
	import { thumbnailPath } from '@/api/images'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import { getCurrentInstance, ref, onUnmounted, type PropType } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import { useSpace } from '@/stores/space'
	import { useTheme } from '@/composables/useTheme'

	const props = defineProps({ photos: { type: Array as PropType<string[]>, required: true }, failed: Boolean })
	const emit = defineEmits<{ close: []; done: [photos: string[]] }>()
	const owner = getCurrentInstance()?.proxy
	const { theme } = useTheme()
	const items = ref(props.photos.slice())
	const choose = ref(!items.value.length)
	const selected = ref(0)
	const removed = ref<{ path: string; index: number }>()
	const replacing = ref(false)
	const queue = ref<string[]>([])
	const busy = ref(false)
	const src = ref('')
	const angle = ref(0)
	const demo = useSpace().demo
	let disposed = false
	onUnmounted(() => { disposed = true })

	function open(replace: boolean) {
		if (busy.value) return
		replacing.value = replace
		choose.value = true
	}
	function cancel() {
		choose.value = false
	}
	function back() {
		if (busy.value) return
		if (choose.value) return cancel()
		if (src.value) { queue.value = []; next(); return }
		finish()
	}
	function finish() {
		if (busy.value) return
		if (!props.failed && props.photos.length === items.value.length && items.value.every((path,i) => path === props.photos[i])) return emit('close')
		emit('done',items.value)
	}
	function move(target: number) {
		if (target < 0 || target >= items.value.length) return
		items.value.splice(target, 0, ...items.value.splice(selected.value, 1))
		selected.value = target
	}
	function remove() {
		removed.value = { path: items.value[selected.value], index: selected.value }
		items.value.splice(selected.value, 1)
		selected.value = Math.max(0, Math.min(selected.value, items.value.length - 1))
	}
	function undo() {
		if (!removed.value) return
		selected.value = removed.value.index
		items.value.splice(selected.value, 0, removed.value.path)
		removed.value = undefined
	}
	function next() {
		src.value = queue.value.shift() || ''
		angle.value = 0
	}
	function pick(kind: 'album' | 'camera') {
		if (busy.value) return
		choose.value = false
		if (demo) {
			const name = ['cover', 'closeup', 'table'][items.value.length % 3]
			src.value = kitchenArt + name + '.jpg'
			// #ifdef H5
			// 未使用本地预览代理时，用同源文件避免跨域图片污染画布。
			if (!__HAKO_LOCAL_API__) {
				const samples: Record<string, string> = {
					cover: new URL('../../../artwork/cdn/v3/kitchen/cover.jpg', import.meta.url).href,
					closeup: new URL('../../../artwork/cdn/v3/kitchen/closeup.jpg', import.meta.url).href,
					table: new URL('../../../artwork/cdn/v3/kitchen/table.jpg', import.meta.url).href
				}
				src.value = samples[name]
			}
			// #endif
			return
		}
		busy.value = true
		uni.chooseImage({ count: replacing.value || kind === 'camera' ? 1 : 9 - items.value.length, sourceType: [kind],
			success: result => {
				if (disposed) return
				const paths = result.tempFilePaths
				queue.value = Array.isArray(paths) ? paths.slice() : [paths]
				next()
			},
			fail: error => {
				if (!disposed && !error.errMsg.includes('cancel')) uni.showToast({ title: '无法读取照片，请重试', icon: 'none' })
			},
			complete: () => { busy.value = false }
		})
	}
	function fail() {
		if (disposed) return
		busy.value = false
		uni.showToast({ title: '照片处理失败，请重新选择', icon: 'none' })
	}
	function crop() {
		if (busy.value) return
		busy.value = true
		uni.getImageInfo({ src: src.value, fail, success(info) {
			if (disposed) return
			const scale = 600 / Math.min(info.width,info.height)
			const w = info.width * scale
			const h = info.height * scale
			const ctx = uni.createCanvasContext('output',owner)
			ctx.translate(300,300)
			ctx.rotate(angle.value * Math.PI / 180)
			ctx.drawImage(info.path,-w/2,-h/2,w,h)
			ctx.draw(false, () => uni.canvasToTempFilePath({
				canvasId: 'output', destWidth: 600, destHeight: 600, fail,
				success(result) {
					if (disposed) return
					if (replacing.value) items.value[selected.value] = result.tempFilePath
					else {
						items.value.push(result.tempFilePath)
						selected.value = items.value.length - 1
					}
					removed.value = undefined
					next()
					busy.value = false
				}
			},owner))
		} })
	}
</script>

<style scoped>
	.photos { padding-bottom: 128px; }
	.album { padding: 12px 16px 0; }
	.cover { width: 100%; height: min(42vh, 300px); }
	.album .no-cover { flex-direction: column; gap: 12px; color: var(--accent); }
	.no-cover image { width: 145px; height: 138px; }
	.no-cover .row { gap: 7px; }
	.album .gallery { margin: 16px 0; padding: 16px; }
	.tools button { min-height: 48px; }
	.tools .remove { color: #d73546; }
	.album .undo { margin-top: 12px; padding: 0 16px; font-size: 14px; }
	.thumbs { margin-top: 16px; display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 8px; }
	.thumbs button { position: relative; padding-top: 100%; border-radius: 14px; overflow: hidden; }
	.thumbs .media { position: absolute; inset: 0; }
	.thumbs .add .media { background: var(--tint); color: var(--accent); flex-direction: column; gap: 4px; font-size: 13px; }
	.order { margin: 10px 0 -8px; }
	.order .link { min-width: 56px; text-align: center; }
	.badge { position: absolute; left: 0; top: 0; color: #fff; font-size: 12px; background: var(--accent); padding: 3px 8px; border-radius: 0 0 12px; }
	.selected-frame { position: absolute; inset: 0; border: 3px solid var(--accent); border-radius: inherit; pointer-events: none; }
	.tick { position: absolute; bottom: 3px; right: 3px; width: 20px; height: 20px; border-radius: 50%; background: var(--accent); }
	.crop { text-align: center; padding: 24px 16px 0; }
	.box { margin: 16px auto; overflow: hidden; position: relative; padding-top: 100%; border-radius: 20px; background: #fff; }
	.box image { position: absolute; inset: 0; width: 100%; height: 100%; transition: transform 180ms ease-out; }
	.actions .link { width: 100px; text-align: center; }
	.output { position: fixed; left: -640px; top: 0; width: 600px; height: 600px; }
</style>
