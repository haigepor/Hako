<template>
	<view class="poster">
		<canvas canvas-id="invitation" class="export" :style="{ width: posterWidth + 'px', height: posterHeight + 'px' }" />
		<view class="print">
			<button v-if="file" class="preview" hover-class="none" @click="preview" :aria-label="'预览邀请海报，邀请码 ' + code">
				<image :src="file" mode="aspectFit" />
			</button>
			<view v-else-if="failed" class="placeholder center">
				海报生成失败
				<button class="link" hover-class="none" @click="render">重新生成</button>
			</view>
			<view v-else class="placeholder center">正在绘制邀请函…</view>
		</view>
		<view class="decisions">
			<button class="pill soft" hover-class="pressed" :disabled="!file || saving" @click="save">
				<hako-icon :name="nativeShare ? 'download' : 'eye'" :size="18" :color="theme.accent" />
				{{ nativeShare ? saving ? '保存中…' : '保存海报' : '预览海报' }}
			</button>
			<slot />
		</view>
	</view>
</template>

<script setup lang="ts">
	import { getCurrentInstance, onMounted, onUnmounted, ref } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { saveToAlbum } from '@/api/record-media'
	import { useTheme } from '@/composables/useTheme'
	import { shareCard } from './invitation'
	import { drawPoster, posterHeight, posterWidth } from './poster'

	const props = defineProps<{ code: string; expiresAt: string; nativeShare: boolean }>()
	const { theme } = useTheme()
	const owner = getCurrentInstance()?.proxy
	const file = ref('')
	const saving = ref(false)
	const failed = ref(false)
	let disposed = false
	onUnmounted(() => { disposed = true })
	onMounted(render)

	async function render() {
		failed.value = false
		let src = shareCard.imageUrl
		// #ifdef H5
		// 画布导出需要同源图片；本地预览走素材代理。
		if (!__HAKO_LOCAL_API__) src = new URL('../../../artwork/cdn/v3/account/invite-market.jpg', import.meta.url).href
		// #endif
		const image = await uni.getImageInfo({ src }).catch(() => null)
		if (disposed) return
		if (!image) { failed.value = true; return }
		const ctx = uni.createCanvasContext('invitation', owner)
		drawPoster(ctx, props, image.path)
		ctx.draw(false, () => {
			if (disposed) return
			uni.canvasToTempFilePath({
				canvasId: 'invitation', destWidth: posterWidth, destHeight: posterHeight,
				fileType: 'jpg', quality: .95,
				success: result => { file.value = result.tempFilePath },
				fail: () => { failed.value = true }
			}, owner)
		})
	}
	function preview() {
		uni.previewImage({ urls: [file.value] })
	}
	async function save() {
		if (!props.nativeShare) return preview()
		if (!file.value || saving.value || Date.parse(props.expiresAt) <= Date.now()) return
		saving.value = true
		try {
			if (await saveToAlbum(file.value, 'image')) uni.showToast({ title: '海报已保存' })
		} catch (e) {
			uni.showToast({ title: e instanceof Error ? e.message : '海报保存失败', icon: 'none' })
		} finally { saving.value = false }
	}
</script>

<style scoped>
	.export { position: fixed; left: -3000px; top: 0; }
	.print {
		position: relative; width: min(100%, calc(68vh - 144px), 336px); margin: 6px auto 0;
		overflow: hidden; border-radius: 12px; background: #fffaf0;
		box-shadow: 0 1px 4px #67452018, 0 9px 26px #6745201c;
	}
	.print::before { content: ''; display: block; padding-top: 133.3333%; }
	.print .preview, .placeholder { position: absolute; inset: 0; width: 100%; height: 100%; }
	.preview image { width: 100%; height: 100%; }
	.placeholder { flex-direction: column; color: #675c4c; }
	.poster .decisions { margin-top: 24px; }
	.poster .soft { flex: 1; }
	.pressed { opacity: .72; }
</style>
