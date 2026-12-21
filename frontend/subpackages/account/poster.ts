import type { Invite } from '@/api/couples'
import { invitationLines } from './invitation'

export const posterWidth = 750
export const posterHeight = 1000
const ink = '#213e60'
const red = '#cb594d'
const paper = '#fffaf0'

function stationery(ctx: UniNamespace.CanvasContext) {
	ctx.setFillStyle(paper)
	ctx.fillRect(0, 0, posterWidth, posterHeight)
	for (let x = -12; x < posterWidth; x += 48) {
		ctx.setFillStyle(x % 96 === 36 ? '#759abf' : '#e78873')
		for (const y of [0, posterHeight - 10]) {
			ctx.beginPath()
			ctx.moveTo(x, y + 10)
			ctx.lineTo(x + 10, y)
			ctx.lineTo(x + 36, y)
			ctx.lineTo(x + 26, y + 10)
			ctx.closePath()
			ctx.fill()
		}
	}
}

function stamp(ctx: UniNamespace.CanvasContext) {
	ctx.save()
	ctx.translate(620, 134)
	ctx.rotate(.12)
	ctx.setFillStyle('#bfd9ef')
	ctx.fillRect(-75, -90, 150, 180)
	ctx.setFillStyle(paper)
	for (let i = 0; i < 12; i++) {
		for (const side of [-1, 1]) {
			ctx.beginPath()
			ctx.arc(side * 75, -82.5 + i * 15, 4.5, 0, Math.PI * 2)
			ctx.fill()
			if (i >= 10) continue
			ctx.beginPath()
			ctx.arc(-67.5 + i * 15, side * 90, 4.5, 0, Math.PI * 2)
			ctx.fill()
		}
	}
	ctx.setStrokeStyle('#6585a6')
	ctx.setLineWidth(2)
	ctx.strokeRect(-62, -77, 124, 154)
	ctx.drawImage('/static/life/invite.png', -47, -61, 94, 88)
	ctx.setTextAlign('center')
	ctx.setFillStyle(ink)
	ctx.font = 'bold 22px serif'
	ctx.fillText('H A K O', 0, 59)
	ctx.restore()

	ctx.save()
	ctx.translate(510, 164)
	ctx.rotate(-.18)
	ctx.setGlobalAlpha(.75)
	ctx.setStrokeStyle(ink)
	ctx.setLineWidth(3)
	for (const r of [44, 55]) {
		ctx.beginPath()
		ctx.arc(0, 0, r, 0, Math.PI * 2)
		ctx.stroke()
	}
	for (const y of [-14, 0, 14]) {
		ctx.beginPath()
		ctx.moveTo(55, y)
		ctx.bezierCurveTo(77, y - 14, 97, y + 14, 120, y)
		ctx.stroke()
	}
	ctx.setFillStyle(red)
	ctx.beginPath()
	ctx.moveTo(0, 24)
	ctx.bezierCurveTo(-57, -14, -17, -36, 0, -15)
	ctx.bezierCurveTo(17, -36, 57, -14, 0, 24)
	ctx.fill()
	ctx.restore()
}

export function drawPoster(ctx: UniNamespace.CanvasContext, invitation: Pick<Invite, 'code' | 'expiresAt'>, illustration: string) {
	stationery(ctx)
	stamp(ctx)
	ctx.setTextAlign('left')
	ctx.setFillStyle(red)
	ctx.font = 'bold 28px sans-serif'
	ctx.fillText('Hako  ·  双人空间邀请函', 40, 71)
	ctx.setFillStyle(ink)
	ctx.font = 'bold 58px sans-serif'
	invitationLines.forEach((line, i) => ctx.fillText(line, 36, 147 + i * 72))
	ctx.drawImage(illustration, 30, 256, 690, 552)

	ctx.setTextAlign('center')
	ctx.setTextBaseline('middle')
	ctx.font = 'bold 36px sans-serif'
	ctx.fillText('邀请码', 138, 878)
	ctx.font = 'bold 49px sans-serif'
	ctx.setLineWidth(2)
	ctx.setStrokeStyle('#d78676')
	for (let i = 0; i < invitation.code.length; i++) {
		const x = 234 + i * 74
		ctx.strokeRect(x, 843, 62, 70)
		ctx.fillText(invitation.code[i], x + 31, 879)
	}
	const date = new Date(invitation.expiresAt)
	const pad = (n: number) => String(n).padStart(2, '0')
	const until = (date.getMonth() + 1) + '月' + date.getDate() + '日 ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
	ctx.setFillStyle('#5d6873')
	ctx.font = '27px sans-serif'
	ctx.fillText('在 Hako 输入邀请码  ·  ' + until + ' 前有效', 375, 953)
}
