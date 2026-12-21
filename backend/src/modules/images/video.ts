import { execFile } from 'node:child_process'
import { mkdtemp, open, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import sharp from 'sharp'
import { ImageError } from './process.ts'

const execute = promisify(execFile)
const options = { timeout: 240000, killSignal: 'SIGKILL' as const, windowsHide: true, maxBuffer: 65536 }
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

// Keep both large files on disk until OSS has consumed the encoded MP4.
export async function processVideo(bytes: number, download: (path: string) => Promise<void>,
	upload: (path: string) => Promise<void>) {
	const dir = await mkdtemp(join(tmpdir(), 'hako-video-'))
	const source = join(dir, 'input.mov')
	const target = join(dir, 'play.mp4')
	const poster = join(dir, 'cover.png')
	try {
		await download(source)
		if ((await stat(source)).size !== bytes) throw new ImageError(422, 'size_mismatch')
		const file = await open(source, 'r')
		try {
			const header = Buffer.alloc(8)
			await file.read(header, 0, header.length, 0)
			if (header.toString('ascii', 4) !== 'ftyp') throw new ImageError(422, 'invalid_video')
		} finally {
			await file.close()
		}
		await probe(source)
		// Decode only local MP4/MOV, discard timed data, metadata, subtitles and extra tracks.
		const filters = "scale=w='min(iw,if(gte(iw,ih),1920,1080))':h='min(ih,if(gte(iw,ih),1080,1920))':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1"
		await execute('ffmpeg', ['-nostdin', '-xerror', '-threads', '1', '-filter_threads', '1', ...demux, '-i', source,
			'-map', '0:V:0', '-map', '0:a:0?', '-map_metadata', '-1', '-map_chapters', '-1', '-t', '60',
			'-vf', filters, '-fpsmax', '30', '-c:v', 'libx264', '-threads', '1', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
			'-crf', '20', '-maxrate', '6000k', '-bufsize', '12000k', '-g', '60',
			'-c:a', 'aac', '-ac', '2', '-b:a', '128k', '-movflags', '+faststart', target], options)
		const info = await probe(target)
		await execute('ffmpeg', ['-nostdin', ...demux, '-i', target, '-frames:v', '1', '-threads', '1', poster], options)
		const thumb = await sharp(poster).resize(640,640,{ fit: 'inside', withoutEnlargement: true }).webp().toBuffer()
		const mainBytes = (await stat(target)).size
		await upload(target)
		return { ...info, mainBytes, thumb }
	} catch (error) {
		if (error instanceof ImageError) throw error
		if (error instanceof Error && 'code' in error && typeof error.code === 'number' && 'cmd' in error) {
			throw new ImageError(422, 'invalid_video')
		}
		throw error
	} finally {
		await rm(dir, { recursive: true, force: true })
	}
}
