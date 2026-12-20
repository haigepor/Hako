import { setTimeout as wait } from 'node:timers/promises'
import { z } from 'zod'
import { config } from '../../config.ts'
import { db } from '../../db.ts'
import { SyncError } from './archive.ts'
import { syncBrowser } from './browser.ts'
import { appendReview } from './import.ts'
import { syncJustOne } from './justone.ts'
import { review } from './storage.ts'
import { syncIdeas } from './sync.ts'
import { CliPaused, syncCli } from './xhs-cli.ts'
import { syncExport } from './xhs-export.ts'

function intervalMs() {
	const minutes = process.env.HAKO_IDEAS_INTERVAL_MINUTES
	if (!minutes) return 0
	const ms = Number(minutes) * 60_000
	// Node 对超过有符号 32 位整数的延时会改为 1 毫秒。
	if (!/^[1-9]\d*$/.test(minutes) || ms > 2_147_483_647) {
		throw new SyncError('HAKO_IDEAS_INTERVAL_MINUTES 需为 1–35791 的整数；单次执行请移除此变量')
	}
	return ms
}

function collector([source, ...args]: string[], interval: number) {
	if (source === undefined) return
	if (source === 'browser') {
		if (args.length) throw new SyncError('browser 只读取审阅目录下的 inbox，无需指定参数')
		return () => syncBrowser(process.env)
	}
	if (source === 'xhs-export') {
		if (args.length !== 1 || !args[0].trim()) throw new SyncError('xhs-export 需要一个导出目录')
		return () => syncExport(process.env, args[0])
	}
	if (source === 'xhs-cli') return () => syncCli(process.env, args)
	if (source !== 'mcp' && source !== 'justone') {
		throw new SyncError('可选来源为 browser、mcp、justone、xhs-export 或 xhs-cli；直接入库请省略来源和参数')
	}
	if (!args.some(word => word.trim())) throw new SyncError('请在来源后指定搜索词')
	const env = { ...process.env, HAKO_XHS_LATEST: '1' }
	if (source === 'mcp') {
		if (!process.env.HAKO_XHS_ORIGIN) throw new SyncError('请设置本机 MCP 地址 HAKO_XHS_ORIGIN')
		return () => syncIdeas(env, args)
	}
	if (interval) throw new SyncError('JustOneAPI 可能计费，仅支持单次执行，请移除 HAKO_IDEAS_INTERVAL_MINUTES')
	if (!process.env.JUSTONEAPI_TOKEN?.trim() || !process.env.HAKO_JUSTONE_MAX_REQUESTS) {
		throw new SyncError('请为本次调用注入 JUSTONEAPI_TOKEN 并设置 HAKO_JUSTONE_MAX_REQUESTS')
	}
	return () => syncJustOne(env, args)
}

// 原始异常可能包含请求地址、认证参数、笔记正文或数据库语句。
function report(stage: string, error: unknown) {
	let reason = ''
	if (error instanceof SyncError) reason = error.message
	else if (error instanceof SyntaxError) reason = 'JSON 解析失败'
	else if (error instanceof z.ZodError) reason = '数据格式不符'
	else if (error instanceof Error && 'code' in error && typeof error.code === 'string' && /^[A-Z0-9_]{3,32}$/.test(error.code)) {
		reason = error.code
	}
	console.error(stage + (reason ? '：' + reason : ''))
}

async function refresh(collect: ReturnType<typeof collector>) {
	// 用单独的会话锁覆盖采集和追加；不在等待上游时保持写事务。
	const lock = await db.connect()
	let lost = false
	lock.on('error', () => { lost = true })
	try {
		const result = await lock.query('SELECT pg_try_advisory_lock(830216) AS acquired')
		if (!result.rows[0].acquired) throw new SyncError('另一个刷新任务正在运行，本轮已跳过')
		let ok = true
		let paused: CliPaused | undefined
		if (collect) {
			try {
				const stats = await collect()
				console.log('采集', stats)
				if ('failedImages' in stats && stats.failedImages) {
					throw new SyncError('部分笔记图片不可用，请修复后重新导入')
				}
				if ('invalidBatches' in stats && (stats.invalidBatches || stats.skipped)) {
					throw new SyncError('网页批次存在格式错误或图片数量不符，请修正后重新导入')
				}
			} catch (error) {
				if (error instanceof CliPaused) paused = error
				else report('采集未完成', error)
				ok = false
			}
		}
		if (lost) throw new SyncError('刷新锁连接已断开，请重新执行以恢复已存档的笔记')
		// 采集逐篇提交清单。即使在后续笔记中断，也入库此前已保存的完整条目。
		try {
			console.log('增量入库', await appendReview())
		} catch (error) {
			report('增量入库失败，请检查审阅清单、图片与数据库迁移', error)
			ok = false
		}
		if (paused) throw paused
		return ok
	} finally {
		// 销毁专用连接，避免连接池复用仍持有会话锁的连接。
		lock.release(true)
	}
}

async function main() {
	if (!config.DATABASE_URL || !review) throw new SyncError('请设置本机 DATABASE_URL 和 HAKO_IDEAS_REVIEW')
	const interval = intervalMs()
	const collect = collector(process.argv.slice(2), interval)
	const stop = new AbortController()
	if (interval) {
		process.once('SIGINT', () => stop.abort())
		process.once('SIGTERM', () => stop.abort())
	}
	while (!stop.signal.aborted) {
		if (interval) console.log('刷新开始', new Date().toISOString())
		try {
			process.exitCode = await refresh(collect) ? 0 : 1
		} catch (error) {
			if (error instanceof CliPaused) throw error
			report('刷新未完成，请检查本机数据库连接与刷新锁', error)
			process.exitCode = 1
		}
		if (!interval || stop.signal.aborted) break
		try {
			await wait(interval, undefined, { signal: stop.signal })
		} catch (error) {
			if (!stop.signal.aborted) throw error
		}
	}
}

if (import.meta.main) try {
	await main()
} catch (error) {
	report('刷新任务中止', error)
	process.exitCode = 1
} finally {
	await db.end()
}
