<template>
	<hako-header title="编辑图片" intercept @back="emit('close')" />
	<hako-empty v-if="unreadable" :art="artwork + 'life/diary.webp'" title="无法打开这张图片"
		hint="请返回移除这张图片，再拍一张或从相册选择。" action="返回选图" @action="emit('close')" />
	<view v-else-if="!width" class="notice">正在读取图片…</view>
	<view v-else class="crop">
		<view class="notice">{{ mask ? '拖出黑色矩形遮挡敏感信息' : '在照片上拖出要保留的范围' }}</view>
		<view class="image" :style="{ width: width + 'px', height: height + 'px' }">
			<image :src="src" mode="scaleToFill" @error="unreadable = true" />
			<view v-for="(box,i) in masks" :key="i" class="mask" :style="style(box)" />
			<view v-if="bounds" class="bounds" :style="style(bounds)" />
			<view v-if="current" :class="mask ? 'mask' : 'bounds'" :style="style(current)" />
			<view class="hit" @touchstart="begin" @touchmove.stop.prevent="drag" @touchend="end" @touchcancel="start = null" />
		</view>
		<view class="row tools">
			<button hover-class="none" class="chip" :class="{ chosen: !mask }" @click="mask = false">裁剪</button>
			<button hover-class="none" class="chip" :class="{ chosen: mask }" @click="mask = true">打码</button>
			<button hover-class="none" class="chip" @click="bounds = null; masks = []">还原</button>
		</view>
		<canvas class="export" canvas-id="ledger-image" :style="{ width: outW + 'px',height: outH + 'px' }" />
		<view class="footer actions"><button hover-class="none" class="pill soft" @click="emit('close')">取消</button><button hover-class="none" class="pill" :disabled="busy || !width" @click="save">完成</button></view>
	</view>
</template>
<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { ref,computed,getCurrentInstance } from 'vue'
	import HakoHeader from '@/components/hako-header/hako-header.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'

	const props = defineProps<{ src: string }>()
	const emit = defineEmits<{ close: []; done: [path: string] }>()
	type Point = { x: number; y: number }
	type Box = Point & { w: number; h: number }
	type Touch = { touches: ArrayLike<{ clientX: number; clientY: number }> }
	const owner = getCurrentInstance()?.proxy
	const width = ref(0),height = ref(0),outW = ref(0),outH = ref(0)
	const masks = ref<Box[]>([])
	const bounds = ref<Box|null>(null)
	const start = ref<Point|null>(null)
	const point = ref<Point>({ x: 0,y: 0 })
	const mask = ref(false)
	const busy = ref(false)
	const unreadable = ref(false)
	let left = 0, top = 0
	function failure() { busy.value = false; uni.showToast({ title: '无法处理图片，请重选',icon: 'none' }) }
	uni.getImageInfo({ src: props.src,fail: () => { unreadable.value = true },success(info) {
		const screen = uni.getSystemInfoSync()
		const ratio = Math.min((Math.min(screen.windowWidth,480)-32)/info.width,screen.windowHeight*.56/info.height)
		width.value = info.width*ratio
		height.value = info.height*ratio
		const scale = Math.min(1,2048/Math.max(info.width,info.height))
		outW.value = Math.round(info.width*scale)
		outH.value = Math.round(info.height*scale)
	} })
	const current = computed(() => {
		const a = start.value,b = point.value
		return a && { x: Math.min(a.x,b.x),y: Math.min(a.y,b.y),w: Math.abs(a.x-b.x),h: Math.abs(a.y-b.y) }
	})
	function style(b: Box) { return { left: b.x+'px',top: b.y+'px',width: b.w+'px',height: b.h+'px' } }
	function begin(e: Touch) {
		const t = e.touches[0]
		uni.createSelectorQuery().in(owner).select('.hit').boundingClientRect(rect => {
			if (Array.isArray(rect) || !rect) return
			left = rect.left ?? 0
			top = rect.top ?? 0
			start.value = point.value = { x: t.clientX-left,y: t.clientY-top }
		}).exec()
	}
	function drag(e: Touch) {
		point.value = { x: Math.max(0,Math.min(width.value,e.touches[0].clientX-left)),y: Math.max(0,Math.min(height.value,e.touches[0].clientY-top)) }
	}
	function end() {
		const box = current.value
		if (box && box.w > 3 && box.h > 3) {
			if (mask.value) masks.value.push(box)
			else bounds.value = box
		}
		start.value = null
	}
	function save() {
		if (!bounds.value && !masks.value.length) return emit('done',props.src)
		busy.value = true
		const ctx = uni.createCanvasContext('ledger-image',owner)
		const scale = outW.value/width.value
		const b = bounds.value || { x: 0,y: 0,w: width.value,h: height.value }
		ctx.drawImage(props.src,0,0,outW.value,outH.value)
		ctx.setFillStyle('#000')
		for (const box of masks.value) ctx.fillRect(box.x*scale,box.y*scale,box.w*scale,box.h*scale)
		ctx.draw(false,() => uni.canvasToTempFilePath({
			canvasId: 'ledger-image', x: Math.floor(b.x*scale), y: Math.floor(b.y*scale),
			width: Math.round(b.w*scale),height: Math.round(b.h*scale),
			destWidth: Math.round(b.w*scale),destHeight: Math.round(b.h*scale),fileType: 'jpg',quality: .94,
			success: result => emit('done',result.tempFilePath),fail: failure
		},owner))
	}
</script>
<style scoped>
	.image { margin: 14px auto; position: relative; overflow: hidden; }
	.image image { width: 100%; height: 100%; }
	.mask,.bounds,.hit { position: absolute; }
	.hit { inset: 0; touch-action: none; }
	.mask { background: black; }
	.bounds { border: 2px solid white; box-sizing: border-box; box-shadow: 0 0 0 1000px #0007; }
	.tools { justify-content: center; gap: 10px; }
	.export { position: fixed; left: -3000px; top: 0; }
</style>
