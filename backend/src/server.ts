import { buildApp } from './app.ts'
import { config } from './config.ts'
import { db } from './db.ts'
import { startRecipeWarmup } from './modules/recipes/warmup.ts'
import { logger } from './logger.ts'

try {
	const app = await buildApp()
	await app.listen({
		host: config.HOST, port: config.PORT,
		listenTextResolver: address => 'Hako API listening on ' + address
	})
	const stopWarmup = startRecipeWarmup()
	async function shutdown() {
		await stopWarmup()
		process.off('SIGINT', shutdown)
		process.off('SIGTERM', shutdown)
		try {
			await app.close()
			app.log.info('Hako API stopped')
		} catch (err) {
			app.log.error({ err }, 'Shutdown failed')
			process.exitCode = 1
		}
	}
	process.once('SIGINT', shutdown)
	process.once('SIGTERM', shutdown)
} catch (err) {
	logger.fatal({ err }, 'Hako API startup failed')
	await db.end()
	process.exitCode = 1
}
