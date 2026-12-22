<template>
	<view class="travel discoveries" :class="{ detail }" :style="{ '--accent': theme.accent, '--tint': theme.tint }">
		<view class="between heading">
			<view class="grow">
				<view class="row headline">{{ detail ? '相关攻略与笔记' : '相关笔记' }}<hako-icon v-if="detail" name="book" :size="19" :color="theme.accent" /></view>
				<view class="hint ellipsis">{{ subtitle }}</view>
			</view>
			<button hover-class="none" class="row touch small accent" @click="back"><view class="center up"><hako-icon name="down" :size="16" :color="theme.accent" /></view>返回地图</button>
		</view>
		<hako-skeleton v-if="busy" layout="feed" :rows="2" label="正在加载相关笔记" />
		<button hover-class="none" v-else-if="error" class="center hint retry" @click="load">笔记加载失败，点此重试</button>
		<view v-else-if="!items.length" class="center hint retry">还没有匹配到这里的笔记</view>
		<note-grid v-else :items="items" />
	</view>
</template>

<script setup lang="ts">
	import { computed, ref, watch, type PropType } from 'vue'
	import HakoSkeleton from '@/components/hako-skeleton/hako-skeleton.vue'
	import { getAtlas, getCatalog } from './atlas'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { useTheme } from '@/composables/useTheme'
	import type { Place } from './api'
	import { discover, destinations, nearbyCity, type Note } from './discover'
	import { rememberCover, placeCover } from './breeze'
	import { photoSubject } from './guide'
	import NoteGrid from './note-grid.vue'

	const props = defineProps({
		detail: Boolean,
		cityId:String, city:String, topic:{ type:String, required:true }, name:String, tag:String, mapId:String,
		near:Object as PropType<Place>, places:Array as PropType<Place[]>
	})
	const emit = defineEmits<{ map: []; cover: [url: string]; notes: [items: Note[]] }>()
	const cityName = ref(props.city)
	const { theme } = useTheme()
	const items = ref<Note[]>([])
	const busy = ref(false)
	const error = ref(false)
	// 公共地点名常由“景点·角度”组成，或附有“拍照机位”等描述。
	const camera = computed(()=>props.tag === 'photo' || /机位|拍照/.test(props.name || ''))
	const subject = computed(()=>{
		const name = props.name || ''
		return camera.value ? photoSubject(name) : name
	})
	const subtitle = computed(()=>[cityName.value,subject.value || props.topic].filter(Boolean).join(' · '))
	function score(note: Note) {
		const term = subject.value
		if (!term) {
			const localName = props.near?.name
			if (localName && [note.title,note.location,note.content].some(text=>text.includes(localName))) return 10
			if (props.mapId && note.linkedMapId === props.mapId) return 10
			return note.title.includes(props.topic) ? 5 : 1
		}
		const title = note.title.includes(term)
		const location = note.location.split(/[,，]/)[0].includes(term)
		if (!title && !location && !note.content.includes(term)) return 0
		const photo = /机位|拍照|摄影|出片|取景|拍摄/.test(note.title)
		return (title ? 12 : location ? 6 : 1) + (photo && camera.value ? 8 : 0) + Number(!!note.cover)
	}
	function back() {
		emit('map')
		uni.pageScrollTo({ scrollTop:0, duration:250 })
	}
	// 行程不保存图片地址。冷启动只读取同城公开地图，按地点名和坐标在本地找回原图。
	let requestedCity = ''
	async function loadPhotos(city: string) {
		if (requestedCity === city || !props.places?.some(place => !placeCover(place))) return
		requestedCity = city
		try {
			const maps = await getCatalog(city)
			const map = maps.items.find(item => item.origin === 'official')
			if (!map || requestedCity !== city) return
			const atlas = await getAtlas(map.id,city)
			if (requestedCity !== city) return
			for (const spot of atlas.spots) {
				if (spot.photo) rememberCover(spot.place,spot.photo)
			}
		} catch {
			// 地图不可用不影响笔记查询，下次切换地点时可重试。
			if (requestedCity === city) requestedCity = ''
		}
	}
	function matchCover(name: string) {
		return items.value.find(note => note.cover && (note.title.includes(name) || note.location.split(/[,，]/)[0].includes(name)))?.cover
	}
	let ticket = 0
	async function load() {
		const key = ++ticket
		emit('cover','')
		cityName.value = props.city
		items.value = []
		busy.value = true
		error.value = false
		try {
			let city = props.cityId
			if (props.near) {
				const region = await nearbyCity(props.near)
				if (key !== ticket) return
				city = region?.id
				cityName.value = region?.name
				if (city) void loadPhotos(city)
			} else if (!city && props.city) {
				city = (await destinations(props.city)).find(r=>r.name===props.city)?.id
			}
			if (key !== ticket || !city) return
			const term = subject.value
			const queries = camera.value && term ? [term+'拍照',term] : [term || props.topic]
			const results = await Promise.allSettled(queries.map(q => discover(city,Array.from(q).slice(0,80).join(''),1)))
			if (key !== ticket) return
			const matches = new Map<string,{ note:Note; weight:number }>()
			for (const result of results) {
				if (result.status !== 'fulfilled') continue
				for (const note of result.value.items) {
					if (note.cityId !== city || matches.has(note.id)) continue
					const weight = score(note)
					if (weight) matches.set(note.id,{ note, weight })
				}
			}
			items.value = [...matches.values()].sort((a,b)=>b.weight-a.weight).map(row=>row.note)
			emit('notes', items.value)
			// 私人地点只在已加载的同城笔记里匹配，不把名称或坐标发给搜索服务。
			if (props.near) {
				for (const place of props.places || [props.near]) {
					const name = place.name.trim()
					if (name.length < 3 || placeCover(place)) continue
					const url = matchCover(name)
					if (!url) continue
					// 跨城路线中可能有同名地点，不能套用当前城市的笔记封面。
					const region = await nearbyCity(place)
					if (key !== ticket) return
					if (region?.id === city && !placeCover(place)) rememberCover(place,url)
				}
			} else if (props.mapId && term) {
				emit('cover',matchCover(term) || '')
			}
			error.value = !items.value.length && results.some(r=>r.status==='rejected')
		} catch {
			if (key === ticket) error.value = true
		} finally {
			if (key === ticket) busy.value = false
		}
	}
	watch(()=>[props.cityId,props.city,props.topic,props.name,props.tag,props.mapId,
		props.near?.latitude,props.near?.longitude,props.near?.name],load,{ immediate:true })
</script>

<style scoped>
	@import './travel.css';
	.discoveries { padding:16px 16px calc(24px + env(safe-area-inset-bottom)); background:#f5f8fc; }
	.discoveries.detail { padding:18px 18px calc(95px + env(safe-area-inset-bottom)); background:white; }
	.heading { margin-bottom:14px; }
	.heading .hint { margin-top:3px; }
	.up { transform:rotate(180deg); }
	.discoveries .retry { background:white; height:168px; border-radius:16px; width:100%; }
</style>
