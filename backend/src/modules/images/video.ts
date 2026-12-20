import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import sharp from 'sharp'
import { ImageError } from './process.ts'

const execute = promisify(execFile)
const options = { timeout: 90000, killSignal: 'SIGKILL' as const, windowsHide: true, maxBuffer: 65536 }
const demux = ['-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov']
async function probe(path: string) {
	const { stdout } = await execute('ffprobe', [...demux, '-select_streams', 'V:0', '-show_entries',
		'stream=width,height,codec_name,duration:format=duration', '-of', 'json', path], options)
	const { streams, format } = JSON.parse(stdout)
	const stream = streams?.[0]
	const durationMs = Math.round(Number(format?.duration) * 1000)
	if (!stream || !['hevc','h264'].includes(stream.codec_name) ||
		!(stream.width > 0 && stream.height > 0 && stream.width * stream.height <= 4096 * 2160) ||
		!(durationMs > 0 && durationMs <= 60000) || Number(stream.duration) > 60) {
		throw new ImageError(422, 'unsupported_video')
	}
	return { width: Number(stream.width), height: Number(stream.height), durationMs }
}

export async function processVideo(bytes: number, input: Buffer) {
	if (input.length !== bytes) throw new ImageError(422, 'size_mismatch')
	if (input.toString('ascii', 4, 8) !== 'ftyp') throw new ImageError(422, 'invalid_video')
	const dir = await mkdtemp(join(tmpdir(), 'hako-video-'))
	const source = join(dir, 'input.mov')
	const target = join(dir, 'play.mp4')
	const poster = join(dir, 'cover.png')
	try {
		await writeFile(source, input)
		await probe(source)
		// Decode only local MP4/MOV, discard timed data, metadata, subtitles and extra tracks.
		const filters = "fps=25,scale=w='min(iw,if(gte(iw,ih),1280,720))':h='min(ih,if(gte(iw,ih),720,1280))':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1"
		await execute('ffmpeg', ['-nostdin', '-xerror', '-threads', '1', '-filter_threads', '1', ...demux, '-i', source,
			'-map', '0:V:0', '-map', '0:a:0?', '-map_metadata', '-1', '-map_chapters', '-1', '-t', '60',
			'-vf', filters, '-c:v', 'libx264', '-threads', '1', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
			'-crf', '24', '-maxrate', '2400k', '-bufsize', '4800k', '-g', '50',
			'-c:a', 'aac', '-ac', '2', '-b:a', '96k', '-movflags', '+faststart', target], options)
		const info = await probe(target)
		await execute('ffmpeg', ['-nostdin', ...demux, '-i', target, '-frames:v', '1', '-threads', '1', poster], options)
		const thumb = await sharp(poster).resize(320,320,{ fit: 'inside', withoutEnlargement: true }).webp().toBuffer()
		return { ...info, main: await readFile(target), thumb }
	} catch (error) {
		if (error instanceof ImageError) throw error
		if (error instanceof Error && 'code' in error && typeof error.code === 'number') {
			throw new ImageError(422, 'invalid_video')
		}
		throw error
	} finally {
		await rm(dir, { recursive: true, force: true })
	}
}
