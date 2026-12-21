<template>
	<hako-sheet :title="title" @close="emit('close')">
		<!-- #ifdef MP-WEIXIN -->
		<form v-if="nickname" @submit="submitNickname">
			<input type="nickname" class="input-box" name="nickname" :value="draft" :maxlength="limit || 32"
				placeholder="填写昵称" @input="syncNickname" @blur="syncNickname" @nicknamereview="reviewNickname" />
			<view class="nickname-hint" :class="{ error: nicknameError }">{{ nicknameError || '点输入框，从键盘上方选择微信昵称，也可以自己填写。' }}</view>
			<view class="decisions">
				<button hover-class="none" class="pill cancel" @click="emit('close')">取消</button>
				<button hover-class="none" class="pill" form-type="submit">确定</button>
			</view>
		</form>
		<template v-else>
		<!-- #endif -->
		<picker v-if="date" mode="date" :value="draft || today" :end="today" @change="draft = $event.detail.value">
			<view class="input-box row">{{ format(draft) || '选择日期' }}</view>
		</picker>
		<input v-else class="input-box" :maxlength="limit || 32" v-model="draft" :placeholder="title" />
		<view v-if="suggestions.length" class="suggestions">
			<button hover-class="none" v-for="item in suggestions" :key="item" class="pill soft" @click="draft = item">{{ format(item) }}</button>
		</view>
		<view v-if="error" class="error">{{ error }}</view>
		<view class="decisions">
			<button hover-class="none" class="pill cancel" :disabled="busy" @click="emit('close')">取消</button>
			<button hover-class="none" class="pill" :disabled="busy || (!optional && !draft.trim())" @click="emit('confirm',draft.trim())">确定</button>
		</view>
		<!-- #ifdef MP-WEIXIN -->
		</template>
		<!-- #endif -->
	</hako-sheet>
</template>

<script setup lang="ts">
	import { ref } from 'vue'
	import HakoSheet from '@/components/hako-sheet/hako-sheet.vue'
	const props = defineProps<{
		title: string; initial: string; suggestions: string[]; date?: boolean; optional?: boolean
		nickname?: boolean; limit?: number; busy?: boolean; error?: string
	}>()
	const emit = defineEmits<{ confirm: [value: string]; close: [] }>()
	const draft = ref(props.initial)
	const nicknameError = ref('')
	// 微信会用 input 回调返回的字符串替换输入内容，清除提示时不能返回空串。
	function syncNickname(event: Event | { type: string; detail: { value: string } }): void {
		if (!('detail' in event)) return
		draft.value = event.detail.value
		if (event.type === 'input') nicknameError.value = ''
	}
	function reviewNickname(event: { detail: { pass: boolean; timeout: boolean } }) {
		const { pass, timeout } = event.detail
		nicknameError.value = timeout ? '微信检查超时，请重新填写' : pass ? '' : '请换一个昵称'
	}
	function submitNickname(event: Event | { detail: { value: { nickname: string } } }) {
		if (!('detail' in event)) return
		const name = event.detail.value.nickname?.trim()
		if (nicknameError.value) return
		if (!name) nicknameError.value = '请填写昵称'
		else emit('confirm', name)
	}
	const now = new Date()
	const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-')
	function format(value: string) {
		if (!props.date || !value) return value
		const [, month, day] = value.split('-').map(Number)
		return props.title === '选择生日' ? month + ' 月 ' + day + ' 日' : value.replace(/-/g, '.')
	}
</script>

<style scoped>
	.nickname-hint { margin: -8px 4px 20px; font-size: 13px; color: #656977; line-height: 20px; }
	.nickname-hint.error { color: #bd2339; }
	.input-box { background: #f1f4f9; border-radius: 14px; padding: 0 16px; height: 56px; font-size: 16px; margin: 14px 0 19px; }
	.suggestions { display: flex; flex-direction: column; gap: 6px; margin-bottom: 23px; }
	.suggestions .pill { height: 44px; font-size: 15px; font-weight: 500; }
	.decisions { margin-top: 0; }
</style>
