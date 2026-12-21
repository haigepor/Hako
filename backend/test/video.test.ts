import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { byteRange } from '../src/modules/images/download.ts'
import { processVideo } from '../src/modules/images/video.ts'

async function encode(input: Buffer) {
	let main = Buffer.alloc(0)
	const output = await processVideo(input.length, path => writeFile(path, input), async path => {
		main = await readFile(path)
	})
	assert.equal(output.mainBytes, main.length)
	return { ...output, main }
}

test('私有视频：单段、后缀、越界与非法内容', async () => {
	assert.deepEqual(byteRange('bytes=0-127', 500), { start: 0, end: 127 })
	assert.deepEqual(byteRange('bytes=100-', 500), { start: 100, end: 499 })
	assert.deepEqual(byteRange('bytes=-80', 500), { start: 420, end: 499 })
	for (const range of ['bytes=-', 'bytes=500-', 'bytes=3-2', 'bytes=1-2,9-10', 'bytes=-0']) {
		assert.equal(byteRange(range,500), null)
	}
	await assert.rejects(encode(Buffer.from('bad')), /invalid_video/)
})

test('短片转码保留竖屏比例和音轨，拒绝超时长视频', { skip: process.env.TEST_VIDEO !== '1' }, async () => {
	function clip(size: string, seconds: number, fps = 5) {
		return execFileSync('ffmpeg', ['-v','error','-f','lavfi','-i','color=c=blue:r=' + fps + ':s=' + size,
			'-f','lavfi','-i','sine=frequency=440','-t',String(seconds),'-c:v','libx264','-threads','1','-bf','0',
			'-c:a','aac','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'], { maxBuffer: 2097152 })
	}
	const data = clip('1152x2048', 1, 60)
	const video = await encode(data)
	assert.deepEqual([video.width,video.height], [1080,1920])
	assert.ok(video.durationMs >= 900 && video.durationMs < 1200)
	assert.equal((await sharp(video.thumb).metadata()).height, 640)
	const streams = execFileSync('ffprobe', ['-v','error','-show_entries','stream=codec_name,avg_frame_rate','-of','csv=p=0','pipe:0'],
		{ input: video.main, encoding: 'utf8' })
	assert.match(streams, /h264,30\/1/)
	const small = await encode(clip('640x360', 1))
	assert.deepEqual([small.width, small.height], [640,360])
	assert.match(execFileSync('ffprobe', ['-v','error','-select_streams','v:0','-show_entries','stream=avg_frame_rate',
		'-of','csv=p=0','pipe:0'], { input: small.main, encoding: 'utf8' }), /^5\/1/)
	assert.match(streams, /aac/)
	const long = clip('64x64', 61)
	await assert.rejects(encode(long), /unsupported_video/)
})
