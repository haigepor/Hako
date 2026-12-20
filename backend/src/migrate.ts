import { readdir, readFile } from 'node:fs/promises'
import { db, transaction } from './db.ts'

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL 未配置')
const dir = new URL('../migrations/', import.meta.url)
try {
	await transaction(async client => {
		await client.query('SELECT pg_advisory_xact_lock(830214)')
		await client.query('CREATE TABLE IF NOT EXISTS hako_migrations (name text PRIMARY KEY)')
		for (const name of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) {
			if ((await client.query('SELECT 1 FROM hako_migrations WHERE name=$1', [name])).rowCount) continue
			await client.query(await readFile(new URL(name, dir), 'utf8'))
			await client.query('INSERT INTO hako_migrations VALUES ($1)', [name])
			console.log('Migrated:', name)
		}
	})
} finally {
	await db.end()
}
