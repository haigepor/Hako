<template>
	<hako-sheet travel title="导出路书" @close="emit('close')">
		<view class="travel poster-sheet">
			<scroll-view scroll-y class="poster-preview">
				<view class="poster-card">
					<image :src="cover" class="poster-cover" @load="measureCover" mode="aspectFill" />
					<view class="poster-head">
						<view class="poster-title">{{ trip.title }}</view>
						<view class="poster-sub">{{ period(trip.startDate, trip.days.length) }} · {{ trip.days.length }} 天 {{ totalStops }} 站</view>
					</view>
					<view class="poster-body">
						<view v-for="(d, di) in trip.days" :key="di" class="poster-day">
							<view class="between poster-day-head">
								<text class="strong">第 {{ di + 1 }} 天　{{ nextDate(trip.startDate, di).slice(5).replace('-', '.') }}</text>
								<text class="hint">{{ d.stops.length }} 站</text>
							</view>
							<view v-if="d.origin" class="poster-origin">起点：{{ d.origin.name }}{{ d.loop ? '（往返）' : '' }}</view>
							<view v-for="(s, si) in d.stops" :key="si" class="row poster-stop">
								<text class="poster-num">{{ String(si + 1).padStart(2, '0') }}</text>
								<view class="grow">
									<view class="strong">{{ s.place.name }}</view>
									<view class="hint">
										{{ [s.at && '预约 ' + s.at, '停留 ' + stay(s.minutes), includeNotes && s.note].filter(Boolean).join(' · ') }}
									</view>
								</view>
							</view>
							<view v-if="!d.stops.length" class="hint">这一天暂未安排站点</view>
						</view>
					</view>
				</view>
			</scroll-view>

			<!-- 离屏绘制用画布 -->
			<canvas
				canvas-id="travel-poster"
				id="travel-poster"
				class="offscreen-canvas"
				:style="{ width: canvasWidth + 'px', height: Math.min(canvasHeight, 2600) + 'px' }"
			/>

			<view v-if="hasNotes" class="between export-notes">
				<text>附带站点备注</text>
				<switch :checked="includeNotes" :disabled="exporting" :color="theme.accent" @change="includeNotes = !includeNotes" />
			</view>
			<view class="row poster-actions sheet-submit">
				<button hover-class="none" class="pill soft grow" @click="copyText">
					<hako-icon name="copy" :size="16" :color="theme.accent" />复制文字
				</button>
				<button hover-class="none" class="pill grow" :disabled="exporting" @click="exportImage">
					<hako-icon name="download" :size="16" color="#ffffff" />{{ exporting ? '正在生成…' : '保存长图' }}
				</button>
			</view>
		</view>
	</hako-sheet>
</template>

<script setup lang="ts">
	import { computed, getCurrentInstance, nextTick, ref, type PropType } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import type { Trip } from './api'
	import { nextDate, period, separation, stay } from './guide'
	import { journalCover } from './breeze'
	import { toast } from './actions'

	const props = defineProps({
		trip: { type: Object as PropType<Trip>, required: true }
	})
	const emit = defineEmits<{ close: [] }>()
	const { theme } = useTheme()
	const instance = getCurrentInstance()?.proxy

	const exporting = ref(false)
	const coverRatio = ref(1)
	function measureCover(event: Event) {
		const size = (event as CustomEvent<{ width: number; height: number }>).detail
		if (size.width && size.height) coverRatio.value = size.width / size.height
	}

	const includeNotes = ref(false)
	const hasNotes = computed(() => props.trip.days.some(day => day.stops.some(stop => stop.note)))
	const cover = computed(() => journalCover(props.trip) || '/subpackages/travel/static/hero-coastal.jpg')
	const canvasWidth = 375
	const totalStops = computed(() => props.trip.days.reduce((sum, d) => sum + d.stops.length, 0))

	const canvasHeight = computed(() => {
		let h = 206
		for (const d of props.trip.days) {
			h += 42
			if (d.origin) h += 24
			if (!d.stops.length) h += 26
			for (const s of d.stops) {
				h += includeNotes.value && s.note ? 56 : 42
			}
			h += 14
		}
		return Math.max(420, h + 46)
	})

	function truncate(text: string, maxChars: number) {
		const chars = Array.from(text.trim())
		return chars.length > maxChars ? chars.slice(0, maxChars - 1).join('') + '…' : text.trim()
	}

	function buildPlainText() {
		const lines: string[] = [
			`【${props.trip.title}】`,
			`日期：${period(props.trip.startDate, props.trip.days.length)}（共 ${props.trip.days.length} 天 ${totalStops.value} 站）`,
			''
		]
		props.trip.days.forEach((d, di) => {
			lines.push(`DAY ${di + 1}（${nextDate(props.trip.startDate, di)}）`)
			if (d.origin) lines.push(`  出发：${d.origin.name}${d.loop ? '（结束后返回）' : ''}`)
			if (!d.stops.length) lines.push('  暂未安排站点')
			d.stops.forEach((s, si) => {
				const meta = [s.at && `预约 ${s.at}`, `停留 ${stay(s.minutes)}`].filter(Boolean).join(' · ')
				lines.push(`  ${si + 1}. ${s.place.name}${meta ? `（${meta}）` : ''}`)
				if (includeNotes.value && s.note) lines.push(`     备注：${s.note}`)
				if (d.stops[si + 1]) lines.push(`     ↓ 直线约 ${separation(s.place, d.stops[si + 1].place)}`)
			})
			lines.push('')
		})
		lines.push('— 由 Hako 双人旅行生成 —')
		return lines.join('\n')
	}

	function copyText() {
		uni.setClipboardData({
			data: buildPlainText(),
			success: () => toast('已复制文字路书，可直接粘贴发送')
		})
	}

	function drawPoster(): Promise<string> {
		return new Promise((resolve, reject) => {
			const ctx = uni.createCanvasContext('travel-poster', instance)
			const w = canvasWidth
			const h = canvasHeight.value

			// 背景
			ctx.setFillStyle('#f4f4f5')
			ctx.fillRect(0, 0, w, h)

			ctx.setFillStyle('#ffffff')
			ctx.fillRect(0, 0, w, 178)
			const height = Math.max(100, w / coverRatio.value)
			const width = height * coverRatio.value
			ctx.save()
			ctx.beginPath()
			ctx.rect(0, 0, w, 100)
			ctx.clip()
			ctx.drawImage(cover.value, (w - width) / 2, (100 - height) / 2, width, height)
			ctx.restore()
			ctx.setFillStyle('#18181b')
			ctx.setFontSize(22)
			ctx.fillText(truncate(props.trip.title, 15), 20, 134)

			ctx.setFillStyle('#71717a')
			ctx.setFontSize(12)
			ctx.fillText(`${period(props.trip.startDate, props.trip.days.length)}  ·  ${props.trip.days.length} 天 ${totalStops.value} 站`, 20, 160)

			let y = 198
			props.trip.days.forEach((d, di) => {

				// 日期标题条
				ctx.setFillStyle('#ffffff')
				ctx.fillRect(14, y - 16, w - 28, 30)
				ctx.setFillStyle(theme.value.accent)
				ctx.fillRect(14, y - 16, 4, 30)
				ctx.setFillStyle('#18181b')
				ctx.setFontSize(14)
				ctx.fillText(`DAY ${String(di + 1).padStart(2, '0')}   ${nextDate(props.trip.startDate, di)}`, 26, y + 4)
				ctx.setFillStyle('#71717a')
				ctx.setFontSize(12)
				ctx.fillText(`${d.stops.length} 站`, w - 54, y + 4)
				y += 28

				if (d.origin) {
					ctx.setFillStyle('#52525b')
					ctx.setFontSize(12)
					ctx.fillText(truncate(`起点：${d.origin.name}${d.loop ? '（往返）' : ''}`, 28), 24, y + 4)
					y += 22
				}

				if (!d.stops.length) {
					ctx.setFillStyle('#a1a1aa')
					ctx.setFontSize(12)
					ctx.fillText('这一天暂未安排地点', 24, y + 4)
					y += 24
				}

				d.stops.forEach((s, si) => {

					ctx.setFillStyle(theme.value.accent)
					ctx.beginPath()
					ctx.arc(28, y + 4, 9, 0, Math.PI * 2)
					ctx.fill()
					ctx.setFillStyle('#ffffff')
					ctx.setFontSize(10)
					ctx.fillText(String(si + 1), si >= 9 ? 22 : 25, y + 8)

					ctx.setFillStyle('#18181b')
					ctx.setFontSize(14)
					ctx.fillText(truncate(s.place.name, 19), 46, y + 8)

					ctx.setFillStyle('#71717a')
					ctx.setFontSize(11)
					const meta = [s.at && `预约 ${s.at}`, `停留 ${stay(s.minutes)}`].filter(Boolean).join(' · ')
					ctx.fillText(truncate(meta, 30), 46, y + 25)
					y += 38

					if (includeNotes.value && s.note) {
						ctx.setFillStyle(theme.value.accent)
						ctx.setFontSize(11)
						ctx.fillText(truncate(`备注：${s.note}`, 29), 46, y + 2)
						y += 16
					}
				})
				y += 14
			})

			ctx.setFillStyle('#a1a1aa')
			ctx.setFontSize(11)
			ctx.fillText('Hako · 愿每一程都从容尽兴', 20, h - 16)

			ctx.draw(false, () => {
				setTimeout(() => {
					uni.canvasToTempFilePath({
						canvasId: 'travel-poster',
						width: w,
						height: h,
						destWidth: w * 2,
						destHeight: h * 2,
						fileType: 'png',
						success: res => resolve(res.tempFilePath),
						fail: reject
					}, instance)
				}, 180)
			})
		})
	}

	async function exportImage() {
		if (exporting.value) return
		if (canvasHeight.value > 2600) return toast('行程过长，请复制完整文字路书')
		exporting.value = true
		try {
			await nextTick()
			const filePath = await drawPoster()
			// #ifdef H5
			uni.previewImage({ urls: [filePath], current: filePath })
			toast('已生成路书长图，长按或右键保存')
			// #endif
			// #ifndef H5
			uni.saveImageToPhotosAlbum({
				filePath,
				success: () => toast('已保存路书长图到相册'),
				fail(err) {
					const msg = String(err?.errMsg || '')
					if (/auth deny|authorize|permission/i.test(msg)) {
						uni.showModal({
							title: '需要相册权限',
							content: '允许保存长图到相册后，即可导出离线旅行路书长图。',
							confirmText: '去设置',
							success(res) {
								if (res.confirm) uni.openSetting()
							}
						})
					} else {
						uni.previewImage({ urls: [filePath], current: filePath })
						toast('可长按图片保存到相册')
					}
				}
			})
			// #endif
		} catch {
			toast('路书长图生成失败，可先复制文字路书')
		} finally {
			exporting.value = false
		}
	}
</script>

<style scoped>
	@import './travel.css';
	.poster-sheet { display: flex; flex-direction: column; gap: 12px; position: relative; }
	.poster-preview { max-height: 48vh; border-radius: 20px; overflow: hidden; }
	.poster-card { border-radius: 20px; overflow: hidden; background: #ffffff; border: 1px solid #e4e4e7; }
	.poster-cover { width: 100%; height: clamp(90px,28vw,128px); display: block; }
	.poster-head { padding: 14px 16px 0; color: #18181b; }
	.poster-title { font-size: 20px; font-weight: 700; line-height: 1.3; }
	.poster-sub { font-size: 13px; color: #626772; margin-top: 4px; }
	.poster-body { padding: 14px 14px 16px; display: flex; flex-direction: column; gap: 10px; }
	.poster-day { padding: 11px 12px; border-radius: 16px; background: #f4f4f5; }
	.poster-day-head { margin-bottom: 6px; font-size: 13.5px; }
	.poster-origin { font-size: 12px; color: #52525b; margin-bottom: 6px; }
	.poster-stop { align-items: flex-start; gap: 8px; padding: 6px 0; border-top: 1px dashed #e4e4e7; }
	.poster-stop:first-of-type { border-top: none; }
	.poster-num {
		flex: none; width: 20px; height: 20px; line-height: 20px; text-align: center;
		border-radius: 7px; background: #f4f4f5; color: #52525b; font-size: 11px; font-weight: 700; margin-top: 2px;
	}
	.poster-actions { gap: 10px; }
	.poster-actions .soft { flex: 0 0 35%; }
	.export-notes { min-height: 48px; font-size: 14px; }
	.export-notes switch { transform: scale(.86); transform-origin: right center; }
	.offscreen-canvas { position: fixed; left: -9999px; top: -9999px; opacity: 0; pointer-events: none; }
</style>
