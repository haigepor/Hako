<template>
	<view class="names">
		<view v-for="(arrow,i) in arrows" :key="i" class="direction" :style="{
			left:arrow.x+'px',top:arrow.y+'px',transform:'translate(-50%,-50%) rotate('+arrow.angle+'rad)',color:arrow.color
		}" />
		<view v-for="tag in labels" :key="tag.id" class="stem" :style="{
			left:tag.x+'px', top:tag.y+'px', width:tag.length+'px', transform:'rotate('+tag.angle+'rad)', backgroundColor:tag.color
		}" />
		<view v-for="tag in labels" :key="tag.id" class="anchor" :style="{ left:tag.x+'px',top:tag.y+'px',backgroundColor:tag.color }" @click.stop="emit('select',tag.id)" />
		<button hover-class="none" v-for="tag in labels" :key="tag.id" class="label" :class="{ rich:tag.rich && !broken[tag.photo] }"
			:aria-label="tag.number+' '+tag.name" @click.stop="emit('select',tag.id)"
			:style="{ left:tag.rect.x+'px', top:tag.rect.y+'px', width:tag.rect.width+'px', height:tag.rect.height+'px', borderColor:tag.color+'55' }">
			<image v-if="tag.rich && !broken[tag.photo]" class="thumb" mode="aspectFill" :src="tag.photo" @error="broken[tag.photo]=true" />
			<text class="number" :style="{ backgroundColor:tag.color }">{{ tag.number }}</text>
			<text class="title">{{ tag.title }}</text>
		</button>
	</view>
</template>

<script setup lang="ts">
	import { ref, type PropType } from 'vue'
	import type { RouteLabel, directionArrows } from './atlas-geometry'

	defineProps({
		labels: { type:Array as PropType<RouteLabel[]>, required:true },
		arrows: Array as PropType<ReturnType<typeof directionArrows>>
	})
	const emit = defineEmits<{ select:[id:number] }>()
	const broken = ref<Record<string,boolean>>({})
</script>

<style scoped>
	.names { position:absolute; inset:0; pointer-events:none; overflow:hidden; z-index:3; }
	.stem { position:absolute; height:2px; transform-origin:left center; box-shadow:0 0 0 1px white; }
	.anchor { position:absolute; width:10px; height:10px; border:2px solid white; transform:translate(-50%,-50%); border-radius:50%; pointer-events:auto; box-shadow:0 1px 5px #152f5040; }
	.anchor::after { content:''; position:absolute; inset:-9px; }
	.names .label { position:absolute; display:flex; align-items:center; pointer-events:auto; color:#162237; background:white; box-shadow:0 3px 9px #26385235,0 1px 2px #26385221; white-space:nowrap; border-radius:20px; font-size:14px; font-weight:600; line-height:1.3; padding:0 10px 0 5px; gap:7px; margin:0; border:1px solid; overflow:visible; box-sizing:border-box; }
	.names .rich { border-radius:17px; gap:9px; }
	.label::after { border:none; }
	.thumb { width:38px; height:38px; border-radius:12px; flex:none; }
	.number { min-width:23px; padding:0 3px; box-sizing:border-box; text-align:center; height:23px; line-height:23px; font-size:13px; font-weight:650; color:white; border-radius:14px; }
	.rich .number { position:absolute; left:-6px; top:-6px; height:23px; min-width:23px; line-height:19px; border:2px solid white; box-shadow:0 1px 4px #18284523; }
	.title { overflow:hidden; text-overflow:ellipsis; }
	.direction { position:absolute; width:18px; height:18px; background:white; border-radius:50%; box-shadow:0 1px 4px #30557b38; }
	.direction::before { content:''; position:absolute; top:5px; left:4px; width:6px; height:6px; transform:rotate(45deg); border-right:2.5px solid; border-top:2.5px solid; }
</style>
