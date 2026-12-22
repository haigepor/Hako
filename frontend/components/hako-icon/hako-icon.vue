<template>
	<image class="icon" :src="src" :style="{ width: size + 'px', height: size + 'px' }" mode="aspectFit" aria-hidden="true" />
</template>

<script setup lang="ts">
	import { computed } from 'vue'
	import swatch from 'heroicons/24/outline/swatch.svg?raw'
	import microphone from 'heroicons/24/outline/microphone.svg?raw'
	import filter from 'heroicons/24/outline/adjustments-horizontal.svg?raw'
	import swap from 'heroicons/24/outline/arrows-right-left.svg?raw'
	import glints from './glints.svg?raw'
	import inkStroke from './ink-stroke.svg?raw'
	import journalHeart from './journal-heart.svg?raw'
	import share from 'heroicons/24/outline/share.svg?raw'
	import sun from 'heroicons/24/outline/sun.svg?raw'
	import check from 'heroicons/20/solid/check.svg?raw'
	import checkCircle from 'heroicons/20/solid/check-circle.svg?raw'
	import home from 'heroicons/24/outline/home.svg?raw'
	import homeOn from 'heroicons/20/solid/home.svg?raw'
	import tools from 'heroicons/24/outline/squares-2x2.svg?raw'
	import toolsOn from 'heroicons/20/solid/squares-2x2.svg?raw'
	import history from 'heroicons/24/outline/clock.svg?raw'
	import historyOn from 'heroicons/20/solid/clock.svg?raw'
	import user from 'heroicons/24/outline/user.svg?raw'
	import userOn from 'heroicons/20/solid/user.svg?raw'
	import calendar from 'heroicons/24/outline/calendar-days.svg?raw'
	import next from 'heroicons/24/outline/chevron-right.svg?raw'
	import back from 'heroicons/24/outline/chevron-left.svg?raw'
	import arrow from 'heroicons/24/outline/arrow-right.svg?raw'
	import add from 'heroicons/24/outline/plus.svg?raw'
	import minus from 'heroicons/24/outline/minus.svg?raw'
	import heart from 'heroicons/24/outline/heart.svg?raw'
	import heartOn from 'heroicons/20/solid/heart.svg?raw'
	import star from 'heroicons/24/outline/star.svg?raw'
	import pot from 'heroicons/24/outline/cake.svg?raw'
	import menu from 'heroicons/24/outline/clipboard-document-list.svg?raw'
	import cart from 'heroicons/24/outline/shopping-bag.svg?raw'
	import edit from 'heroicons/24/outline/pencil.svg?raw'
	import shield from 'heroicons/24/outline/shield-check.svg?raw'
	import chat from 'heroicons/24/outline/chat-bubble-oval-left-ellipsis.svg?raw'
	import search from 'heroicons/24/outline/magnifying-glass.svg?raw'
	import more from 'heroicons/24/outline/ellipsis-horizontal.svg?raw'
	import camera from 'heroicons/24/outline/camera.svg?raw'
	import x from 'heroicons/24/outline/x-mark.svg?raw'
	import trash from 'heroicons/24/outline/trash.svg?raw'
	import flame from 'heroicons/24/outline/fire.svg?raw'
	import folder from 'heroicons/24/outline/folder.svg?raw'
	import difficulty from 'heroicons/24/outline/chart-bar.svg?raw'
	import book from 'heroicons/24/outline/book-open.svg?raw'
	import users from 'heroicons/24/outline/users.svg?raw'
	import layers from 'heroicons/24/outline/square-3-stack-3d.svg?raw'
	import time from 'heroicons/24/outline/clock.svg?raw'
	import settings from 'heroicons/24/outline/cog-6-tooth.svg?raw'
	import lock from 'heroicons/24/outline/lock-closed.svg?raw'
	import mail from 'heroicons/24/outline/envelope.svg?raw'
	import phone from 'heroicons/24/outline/device-phone-mobile.svg?raw'
	import down from 'heroicons/24/outline/chevron-down.svg?raw'

	import eye from 'heroicons/24/outline/eye.svg?raw'
	import eyeOff from 'heroicons/24/outline/eye-slash.svg?raw'
	import copy from 'heroicons/24/outline/square-2-stack.svg?raw'
	import tablet from 'heroicons/24/outline/device-tablet.svg?raw'
	import photo from 'heroicons/24/outline/photo.svg?raw'
	import retry from 'heroicons/24/outline/arrow-path.svg?raw'
	import key from 'heroicons/24/outline/key.svg?raw'
	import wallet from 'heroicons/24/outline/wallet.svg?raw'
	import map from 'heroicons/24/outline/map.svg?raw'
	import pin from 'heroicons/24/outline/map-pin.svg?raw'
	import bell from 'heroicons/24/outline/bell.svg?raw'
	import globe from 'heroicons/24/outline/globe-alt.svg?raw'
	import briefcase from 'heroicons/24/outline/briefcase.svg?raw'
	import bars from 'heroicons/24/outline/bars-3.svg?raw'
	import receipt from 'heroicons/24/outline/receipt-percent.svg?raw'
	import gift from 'heroicons/24/outline/gift.svg?raw'
	import bookmark from 'heroicons/24/outline/bookmark.svg?raw'
	import plane from 'heroicons/20/solid/paper-airplane.svg?raw'

	import tag from 'heroicons/24/outline/tag.svg?raw'
	import play from 'heroicons/20/solid/play.svg?raw'
	import pause from 'heroicons/20/solid/pause.svg?raw'
	import muted from 'heroicons/24/outline/speaker-x-mark.svg?raw'
	import sound from 'heroicons/24/outline/speaker-wave.svg?raw'
	import video from 'heroicons/24/outline/video-camera.svg?raw'
	import download from 'heroicons/24/outline/arrow-down-tray.svg?raw'
	import bookmarkOn from 'heroicons/20/solid/bookmark.svg?raw'
	import overview from 'heroicons/24/outline/arrows-pointing-out.svg?raw'
	import fullScreen from './full-screen.svg?raw'
	import shareVideo from './share-video.svg?raw'
	import relatedVideo from './related-video.svg?raw'

	const icons = {
		fullScreen, shareVideo, relatedVideo,
		tag, play, pause, muted, sound, video, download, bookmarkOn, overview, filter, share, sun,
		wallet, map, pin, bell, globe, case: briefcase, bars, receipt, gift, bookmark, plane,
		eye, eyeOff, copy, tablet, photo, key, retry,
		swatch, check, checkCircle, swap, glints, inkStroke, journalHeart,
		home, homeOn, tools, toolsOn, history, historyOn, user, userOn, calendar, next,
		back, arrow, add, minus, heart, heartOn, star, pot, menu, cart, edit, shield, chat,
		search, more, camera, microphone, x, trash, flame, book, users, layers, time, settings, lock,
		mail, phone, down, folder, difficulty
	}
	const props = withDefaults(defineProps<{
		name: keyof typeof icons
		color?: string
		size?: number
	}>(), { color: '#18181b', size: 20 })

	const src = computed(() => {
		const svg = icons[props.name].replace(/currentColor/g, props.color)
		return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
	})
</script>

<style scoped>
	.icon { display: block; flex-shrink: 0; }
</style>
