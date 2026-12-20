<template>
	<view class="control">
		<view class="caption">{{ label }}</view>
		<view class="row box">
			<hako-icon :name="icon" color="#535967" />
			<input class="fill" v-model="input" :disabled="locked" :placeholder="placeholder" placeholder-style="color:#535967"
				:password="icon === 'lock' && !visible" :type="code ? 'number' : 'text'" :maxlength="code ? 6 : 128" />
			<button hover-class="none" v-if="icon === 'lock'" class="center touch" :aria-label="visible ? '隐藏密码' : '显示密码'" @click="visible = !visible">
				<hako-icon :name="visible ? 'eye' : 'eyeOff'" color="#535967" />
			</button>
			<button hover-class="none" v-if="code" :disabled="locked" class="center link send" @click="emit('send')">{{ code }}</button>
		</view>
	</view>
</template>

<script setup lang="ts">
	import { computed, ref } from 'vue'
	import HakoIcon from '@/components/hako-icon/hako-icon.vue'
	const props = defineProps<{ modelValue: string; label: string; placeholder: string; icon: 'user' | 'mail' | 'lock' | 'shield'; code?: string; locked?: boolean }>()
	const emit = defineEmits<{ 'update:modelValue': [value: string]; send: [] }>()
	const input = computed({ get: () => props.modelValue, set: value => emit('update:modelValue',value) })
	const visible = ref(false)
</script>

<style scoped>
	.caption { font-weight: 500; line-height: 22px; margin-bottom: 11px; }
	.box { background: #eaf0f8; border-radius: 15px; height: 51px; padding: 0 6px 0 15px; gap: 12px; }
	.box .fill { background: transparent; font-size: 15px; height: 44px; }
	.box .send { padding: 0 10px; }
</style>
