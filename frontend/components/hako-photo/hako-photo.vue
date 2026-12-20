<template>
	<view class="photo-frame">
		<view v-if="!src" class="center blank"><image src="/static/life/pan.png" mode="aspectFit" aria-label="暂无菜品照片" /></view>
		<image v-else-if="url && !failed" :key="url" :src="url" :mode="mode || 'aspectFill'" :lazy-load="!eager && !privateImage(src)" @error="onError" />
		<button hover-class="none" v-if="failed" class="reload" @click.stop="load(src)">重新加载</button>
	</view>
</template>

<script setup lang="ts">
	import { getCurrentInstance, onMounted, onUnmounted, ref, watch } from 'vue'
	import { displayImage, mediaGeneration, privateImage } from '@/api/images'
	const props = defineProps<{ src: string; eager?: boolean; fallback?: string; mode?: 'aspectFill' | 'aspectFit' }>()
	const url = ref('')
	const failed = ref(false)
	let revision = 0
	function onError() {
		if (props.fallback && url.value !== props.fallback) void load(props.fallback)
		else failed.value = true
	}
	async function load(src: string) {
		const id = ++revision
		failed.value = false
		if (!privateImage(src)) {
			url.value = src
			return
		}
		url.value = ''
		try {
			const path = await displayImage(src)
			if (id === revision) url.value = path
		} catch {
			if (id === revision) failed.value = true
		}
	}
	// 原生 lazy-load 只能延迟 image 读取临时路径，不能延迟鉴权下载本身。
	const owner = getCurrentInstance()!.proxy
	let mounted = false
	let observer: UniNamespace.IntersectionObserver | undefined
	function disconnect() {
		observer?.disconnect()
		observer = undefined
	}
	function prepare() {
		disconnect()
		if (props.eager || !privateImage(props.src)) return void load(props.src)
		revision++
		url.value = ''
		failed.value = false
		if (!mounted) return
		const current = uni.createIntersectionObserver(owner)
		observer = current
		current.relativeToViewport({ top: 180, bottom: 280 }).observe('.photo-frame', result => {
			if (observer !== current || result.intersectionRatio <= 0) return
			disconnect()
			void load(props.src)
		})
	}
	watch([() => props.src, () => props.eager, mediaGeneration], prepare, { immediate: true })
	onMounted(() => {
		mounted = true
		if (!props.eager && privateImage(props.src)) prepare()
	})
	onUnmounted(() => { revision++; disconnect() })
</script>

<style scoped>
	.photo-frame { width: 100%; height: 100%; overflow: hidden; position: relative; border-radius: inherit; }
	.blank { height: 100%; background: linear-gradient(135deg,#fff5e8,#ffe4ca); }
	.photo-frame .blank image { width: 84%; height: 80%; }
	.photo-frame image { width: 100%; height: 100%; }
	.photo-frame .reload { position: absolute; inset: 0; background: #f2f4f7; color: #667085; font-size: 12px; text-align: center; }
</style>
