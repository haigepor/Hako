import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from '../../config.ts'
import { imagePath, localDirectory } from './source.ts'

export const originals = fileURLToPath(new URL('./content/', import.meta.url))
export const review = config.HAKO_IDEAS_REVIEW
if (review) {
	const db = config.DATABASE_URL && new URL(config.DATABASE_URL)
	// Hako 部署使用本机 PostgreSQL 套接字。只接受这个固定值，拒绝 host 重定向。
	const localSocket = db && db.searchParams.size === 1 && db.searchParams.get('host') === '/var/run/postgresql'
	if (!localDirectory(review) || !db || !['localhost', '127.0.0.1'].includes(db.hostname) ||
		(db.searchParams.has('host') && !localSocket) || config.HOST !== '127.0.0.1' || config.TRUST_PROXY) {
		throw new Error('小红书审阅只允许本机绝对路径、回环数据库与无代理的 127.0.0.1 服务')
	}
}

export function fileFor(kind: 'original' | 'note', src: string) {
	const root = kind === 'note' ? review : originals
	if (!root || !imagePath.test(src)) throw new Error('无效的灵感图片路径')
	return join(resolve(root), src)
}
