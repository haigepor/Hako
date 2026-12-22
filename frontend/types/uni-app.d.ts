// HBuilderX 在编译阶段提供运行时；独立 vue-tsc 只安装了 @dcloudio/types。
declare namespace UniNamespace {
	interface CreateIntersectionObserverOptions {
		nativeMode?: boolean
	}
}

declare module '@dcloudio/uni-app' {
	export function onReady(callback: () => void): void
	export function onResize(callback: (event: Page.ResizeOption) => void): void
	export function onPullDownRefresh(callback: () => void): void
	export function onReachBottom(callback: () => void): void
	export function onPageScroll(callback: (event: Page.PageScrollOption) => void): void
	export function onHide(callback: () => void): void
	export function onBackPress(callback: () => boolean): void
	export function onUnload(callback: () => void): void
	export function onShow(callback: () => void): void
	export function onShareAppMessage(callback: () => { title: string; path: string; imageUrl?: string }): void
	export function onLoad(callback: (query?: Record<string, string>) => void): void
}
