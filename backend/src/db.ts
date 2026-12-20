import { Pool, type PoolClient } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { logger } from './logger.ts'

export const db = new Pool({
	connectionString: process.env.DATABASE_URL,
	max: 5,
	connectionTimeoutMillis: 4000,
	statement_timeout: 5000
})
db.on('error', err => logger.error({ err }, 'PostgreSQL connection lost'))
export const orm = drizzle({ client: db })

export async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
	const client = await db.connect()
	try {
		await client.query('BEGIN')
		const result = await work(client)
		await client.query('COMMIT')
		return result
	} catch (error) {
		await client.query('ROLLBACK')
		throw error
	} finally {
		client.release()
	}
}
