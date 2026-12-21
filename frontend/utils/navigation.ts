import { useSpace } from '@/stores/space'
import { useDinner } from '@/stores/dinner'

export function account(page: 'login' | 'security' | 'space' | 'legal' | 'guide', query = '', replace = false) {
	const url = '/subpackages/account/' + page + (query ? '?' + query : '')
	if (replace) uni.redirectTo({ url })
	else uni.navigateTo({ url })
}

export function home(tab = 3) {
	useDinner().tab = tab
	uni.reLaunch({ url: '/pages/index/index' })
}

export function back() {
	if (getCurrentPages().length > 1) uni.navigateBack()
	else home(useDinner().tab ?? 0)
}

export function kitchen(page: 'choose' | 'menu' | 'archive' | 'record' | 'shopping' | 'search' | 'recipes' | 'dish' | 'manage' | 'categories', query = '') {
	const route = 'subpackages/kitchen/' + page
	const stack = getCurrentPages()
	if (page === 'choose' || (page === 'menu' && !query)) {
		const index = stack.findIndex(item => item.route === route)
		if (index >= 0) {
			uni.navigateBack({ delta: stack.length - index - 1 })
			return
		}
	}
	uni.navigateTo({ url: '/' + route + (query ? '?' + query : '') })
}

export function personal(section: string) {
	if (section === 'space' || section === 'account') {
		if (!useSpace().signedIn) return account('login', 'resume=1')
		return account(section === 'space' ? 'space' : 'security')
	}
	const page = section === 'appearance' ? 'appearance' : 'personal?section=' + section
	uni.navigateTo({ url: '/subpackages/settings/' + page })
}

export function choosePhoto(done: (path: string) => void, options: Pick<UniNamespace.ChooseImageOptions, 'sourceType' | 'fail'> = {}) {
	uni.chooseImage({
		...options,
		count: 1,
		sizeType: ['original', 'compressed'],
		success: res => done(res.tempFilePaths[0])
	})
}
