<template>
	<view class="center agreement">
		<button hover-class="none" class="row" role="checkbox" :aria-checked="modelValue" @click="emit('update:modelValue', !modelValue)">
			<view class="center checkmark" :class="{ checked: modelValue }"><hako-icon v-if="modelValue" name="check" color="white" :size="14" /></view>我已阅读并同意
		</button>
		<button hover-class="none" class="accent" @click="account('legal')">《用户协议》</button>和<button hover-class="none" class="accent" @click="account('legal','type=privacy')">《隐私政策》</button>
	</view>
</template>

<script setup lang="ts">
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	import { account } from '@/utils/navigation'
	defineProps<{ modelValue: boolean }>()
	const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
</script>

<style scoped>
	.agreement { font-size: min(3.34vw,13px); color: #535967; white-space: nowrap; height: 44px; }
	.agreement button { display: flex; align-items: center; height: 44px; }
	.checkmark { box-sizing: border-box; margin-right: 7px; border: 1px solid #8d95a2; width: 16px; height: 16px; border-radius: 50%; }
	.checked { border-color: var(--accent); background: var(--accent); }
</style>
