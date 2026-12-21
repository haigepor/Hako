<template>
	<button hover-class="none" class="toggle center touch" role="switch" :aria-checked="checked" :aria-label="label" :disabled="disabled" @click="emit('toggle')">
		<view class="track" :class="{ on: checked }"><view /></view>
	</button>
</template>

<script setup lang="ts">
	defineProps<{ label: string; checked: boolean; disabled?: boolean }>()
	const emit = defineEmits<{ toggle: [] }>()
</script>

<style scoped>
	.toggle { display: flex; align-items: center; min-height: 44px; background: transparent; padding: 0; margin: 0; }
	.toggle::after { border: 0; }
	.toggle[disabled] { opacity: .6; }
	.track { width: 45px; height: 27px; border-radius: 16px; background: #d6dbe5; padding: 2px; box-sizing: border-box; transition: background-color 180ms ease; }
	.track view { width: 23px; height: 23px; border-radius: 50%; background: white; box-shadow: 0 2px 4px #0002; transition: transform 220ms cubic-bezier(.22, 1, .36, 1); }
	.track.on { background: var(--accent); }
	.on view { transform: translateX(18px); }
</style>
