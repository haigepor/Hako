<template>
	<hako-sheet title="从共同相册选择" @close="emit('close')">
		<view v-if="items.length" class="between selection">
			<text>{{ chosen.length ? '已选 ' + chosen.length + ' 项，按选择顺序添加' : '还可以添加 ' + limit + ' 项' }}</text>
			<button hover-class="none" v-if="chosen.length" class="link" @click="chosen = []">清空选择</button>
		</view>
		<scroll-view scroll-y class="album" :class="{ filled: items.length }" @scrolltolower="loadMore">
			<view v-if="loading && !items.length" class="tiles" aria-label="正在读取相册" aria-busy="true">
				<view v-for="i in 6" :key="i" class="tile" />
			</view>
			<view v-else-if="items.length" class="tiles">
				<button hover-class="none" v-for="photo in items" :key="photo.id" :disabled="used.includes(photo.id)" role="checkbox" :aria-checked="chosen.includes(photo.id)"
					:aria-label="photo.kind === 'video' ? '选择视频' : '选择照片'" class="tile" @click="toggle(photo.id)">
					<view class="cover"><hako-photo :src="photo.thumb" /></view>
					<view v-if="photo.kind === 'video'" class="movie center"><hako-icon name="play" color="#fff" :size="14" />{{ duration(photo.durationMs) }}</view>
					<view v-if="used.includes(photo.id)" class="shade center">已使用</view>
					<view v-else-if="chosen.includes(photo.id)" class="shade selected">
						<view class="number center">{{ chosen.indexOf(photo.id) + 1 }}</view>
					</view>
					<view v-else class="number" />
				</button>
			</view>
			<view v-if="loading" class="notice">正在读取相册…</view>
			<hako-empty v-else-if="failed && !items.length" compact failed title="相册加载失败" action="重新加载" @action="load(true)" />
			<button hover-class="none" v-else-if="failed === 'append' || (!failed && more)" class="link center paging" @click="load()">{{ failed ? '加载失败，点此重试' : '更早的照片和视频' }}</button>
			<hako-empty v-else-if="!items.length" compact :art="artwork + 'kitchen/archive-album.png'" title="共同相册还是空的"
				hint="发布日常后，照片和视频就会出现在这里。" />
		</scroll-view>
		<button hover-class="none" v-if="failed === 'refresh' && items.length" class="link center paging" @click="load(true)">相册更新失败，点此重新核对已选内容</button>
		<view class="decisions">
			<button hover-class="none" class="pill cancel" @click="emit('close')">取消</button>
			<button hover-class="none" class="pill" :disabled="loading || failed === 'refresh' || !chosen.length" @click="confirm">添加 {{ chosen.length }}/{{ limit }}</button>
		</view>
	</hako-sheet>
</template>

<script setup lang="ts">
	import { artwork } from '@/utils/artwork'
	import { onUnmounted, ref, watch, type PropType } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	import HakoPhoto from '@/components/hako-photo/hako-photo.vue'
	import HakoEmpty from '@/components/hako-empty/hako-empty.vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { album } from '@/api/records'
	import { withdrawnMedia, type StoryMedia } from '@/api/record-media'
	import { useAuthStore } from '@/stores/auth'

	const props = defineProps({
		space: { type: String, required: true },
		revision: { type: Number, required: true },
		used: { type: Array as PropType<string[]>, required: true },
		limit: { type: Number, required: true }
	})
	const emit = defineEmits<{ close: []; add: [items: StoryMedia[]] }>()
	const auth = useAuthStore()
	const items = ref<StoryMedia[]>([])
	const chosen = ref<string[]>([])
	const loading = ref(false)
	const failed = ref<'' | 'refresh' | 'append'>('')
	const more = ref(true)
	let offset = 0
	let closed = false
	onUnmounted(() => { closed = true })
	function loadMore() {
		if (more.value && !failed.value) void load()
	}
	async function load(reset = false) {
		if (loading.value && !reset) return
		const revision = props.revision
		loading.value = true
		failed.value = ''
		try {
			const next = new Map<string,StoryMedia>()
			if (!reset) for (const photo of items.value) next.set(photo.id,photo)
			let cursor = reset ? 0 : offset
			do {
				const page = await album(props.space, { limit: 30, offset: cursor })
				if (closed || revision !== props.revision) return
				for (const { photo } of page.items) next.set(photo.id,photo)
				cursor += page.items.length
				more.value = page.items.length > 0 && cursor < page.total
			} while (more.value && cursor < offset)
			// 新照片可能把选中项挤到下一页。单独核对这些资源，避免为了一项选择通读整个相册。
			if (reset && more.value && auth.user) {
				const displaced = items.value.filter(p => chosen.value.includes(p.id) && !next.has(p.id))
				const removed = await withdrawnMedia(displaced, auth.user.userId)
				if (closed || revision !== props.revision) return
				for (const p of displaced) if (!removed.has(p.id) && chosen.value.includes(p.id)) next.set(p.id,p)
			}
			offset = cursor
			items.value = [...next.values()]
			const kept = chosen.value.filter(id => next.has(id))
			if (kept.length !== chosen.value.length) {
				chosen.value = kept
				uni.showToast({ title: '已取消选择被移除的照片或视频', icon: 'none' })
			}
		} catch { if (revision === props.revision) failed.value = reset ? 'refresh' : 'append' }
		finally { if (revision === props.revision) loading.value = false }
	}
	watch(() => props.revision, () => load(true), { immediate: true })
	function toggle(id: string) {
		const at = chosen.value.indexOf(id)
		if (at !== -1) chosen.value.splice(at, 1)
		else if (chosen.value.length < props.limit) chosen.value.push(id)
		else uni.showToast({ title: '照片和视频最多共 9 个', icon: 'none' })
	}
	function duration(ms: number) {
		const seconds = Math.ceil(ms / 1000)
		return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
	}
	function confirm() {
		if (loading.value || failed.value === 'refresh' || !chosen.value.length) return
		emit('add', chosen.value.map(id => items.value.find(photo => photo.id === id)!))
	}
</script>

<style scoped>
	.selection { margin-top: -10px; min-height: 44px; font-size: 13px; color: var(--quiet); }
	.album { max-height: 54vh; }
	.album.filled { height: min(48vh, 430px); }
	.paging { width: 100%; }
	.decisions { margin-top: 16px; }
	.tiles { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 4px; }
	.tiles .tile { position: relative; padding-top: 100%; overflow: hidden; border-radius: 12px; background: #eff2f6; }
	.shade, .cover { position: absolute; inset: 0; }
	.shade { background: #101c3299; color: #fff; font-size: 13px; }
	.selected { background: #101c3222; box-shadow: inset 0 0 0 3px var(--accent); border-radius: inherit; }
	.number { border-radius: 50%; background: #13223444; color: #fff; border: 2px solid white; width: 22px; height: 22px; position: absolute; top: 6px; right: 6px; font-size: 13px; font-weight: 600; box-shadow: 0 1px 4px #10182822; }
	.selected .number { background: var(--accent); }
	.movie { position: absolute; left: 5px; bottom: 5px; font-size: 12px; color: #fff; background: #10182899; padding: 2px 6px; border-radius: 16px; }
</style>
