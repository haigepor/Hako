import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import sharp from 'sharp'
import { byteRange } from '../src/modules/images/download.ts'
import { processVideo } from '../src/modules/images/video.ts'

test('私有视频：单段、后缀、越界与非法内容', async () => {
	assert.deepEqual(byteRange('bytes=0-127', 500), { start: 0, end: 127 })
	assert.deepEqual(byteRange('bytes=100-', 500), { start: 100, end: 499 })
	assert.deepEqual(byteRange('bytes=-80', 500), { start: 420, end: 499 })
	for (const range of ['bytes=-', 'bytes=500-', 'bytes=3-2', 'bytes=1-2,9-10', 'bytes=-0']) {
		assert.equal(byteRange(range,500), null)
	}
	await assert.rejects(processVideo(3, Buffer.from('bad')), /invalid_video/)
})

test('短片转码保留竖屏比例和音轨，拒绝超时长视频', { skip: process.env.TEST_VIDEO !== '1' }, async () => {
	function clip(size: string, seconds: number) {
		return execFileSync('ffmpeg', ['-v','error','-f','lavfi','-i','color=c=blue:r=5:s=' + size,
			'-f','lavfi','-i','sine=frequency=440','-t',String(seconds),'-c:v','libx264','-threads','1','-bf','0',
			'-c:a','aac','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'], { maxBuffer: 2097152 })
	}
	const data = clip('810x1440', 1)
	const video = await processVideo(data.length, data)
	assert.deepEqual([video.width,video.height], [720,1280])
	assert.ok(video.durationMs >= 900 && video.durationMs < 1200)
	assert.equal((await sharp(video.thumb).metadata()).height, 320)
	const streams = execFileSync('ffprobe', ['-v','error','-show_entries','stream=codec_name','-of','csv=p=0','pipe:0'],
		{ input: video.main, encoding: 'utf8' })
	assert.match(streams, /h264/)
	assert.match(streams, /aac/)
	const long = clip('64x64', 61)
	await assert.rejects(processVideo(long.length,long), /unsupported_video/)
})
