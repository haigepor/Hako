<script lang="ts">
	import { useSpace } from '@/stores/space'
	import { useAuthStore } from '@/stores/auth'
	import { ApiError } from '@/api/request'

	export default {
		onLaunch() {
			const auth = useAuthStore()
			useSpace()
			auth.restore().catch(error => {
				console.warn('暂时无法恢复登录状态', error instanceof ApiError ? error.code : 'UNKNOWN')
			})
		}
	}
</script>

<style>
	@import './styles/tailwind.css';
	@import './styles/base.css';
</style>
