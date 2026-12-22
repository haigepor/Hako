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
			<image v-if="tag.rich && !broken[tag.photo]" class="thumb" mode="aspectFill" :src="spotThumbnail(tag.photo)" @error="broken[tag.photo]=true" />
			<text class="number" :style="{ backgroundColor:tag.color }">{{ tag.number }}</text>
			<text class="title">{{ tag.title }}</text>
		</button>
	</view>
</template>

<script setup lang="ts">
	import { ref, type PropType } from 'vue'
	import { spotThumbnail } from './atlas'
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
	.stem { position:absolute; height:2px; transform-origin:left center; box-shadow:0 0 0 1.5px #ffffff; }
	.anchor { position:absolute; width:11px; height:11px; border:2px solid #ffffff; transform:translate(-50%,-50%); border-radius:50%; pointer-events:auto; box-shadow:0 2px 6px rgba(15, 23, 42, .24); }
	.anchor::after { content:''; position:absolute; inset:-9px; }
	.names .label {
		position:absolute; display:flex; align-items:center; pointer-events:auto;
		color:#15263b; background:rgba(255, 255, 255, .96);
		box-shadow:0 4px 12px rgba(15, 23, 42, .14), 0 1px 2px rgba(15, 23, 42, .06);
		white-space:nowrap; border-radius:999px; font-size:13px; font-weight:600;
		line-height:1.3; padding:0 11px 0 5px; gap:6px; margin:0;
		border:1px solid rgba(24, 24, 27, .08); overflow:visible; box-sizing:border-box;
	}
	.names .rich { border-radius:16px; gap:8px; padding:0 11px 0 4px; }
	.label::after { border:none; }
	.thumb { width:36px; height:36px; border-radius:11px; flex:none; }
	.number { min-width:22px; padding:0 4px; box-sizing:border-box; text-align:center; height:22px; line-height:22px; font-size:12px; font-weight:700; color:#ffffff; border-radius:11px; }
	.rich .number { position:absolute; left:-6px; top:-6px; height:22px; min-width:22px; line-height:18px; border:2px solid #ffffff; box-shadow:0 2px 6px rgba(15, 23, 42, .2); }
	.title { overflow:hidden; text-overflow:ellipsis; }
	.direction { position:absolute; width:18px; height:18px; background:#ffffff; border-radius:50%; box-shadow:0 2px 6px rgba(15, 23, 42, .16); }
	.direction::before { content:''; position:absolute; top:5px; left:4px; width:6px; height:6px; transform:rotate(45deg); border-right:2.5px solid; border-top:2.5px solid; }
</style>
