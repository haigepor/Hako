import type { TestContext } from 'node:test'
import { createInterface } from 'node:readline'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { join } from 'node:path'
import { Pool } from 'pg'
import { SMTPServer } from 'smtp-server'

export async function setup(t: TestContext, liveWechat = false, liveOss = false) {
	const url = new URL(process.env.TEST_DATABASE_URL ?? '')
	assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname))
	const schema = 'auth_test_' + randomBytes(8).toString('hex')
	const root = new Pool({ connectionString: url.href })
	await root.query('CREATE SCHEMA ' + schema)
	url.searchParams.set('options', '-c search_path=' + schema)
	const db = new Pool({ connectionString: url.href })
	const dir = mkdtempSync(join(tmpdir(), 'hako-mail-'))
	t.after(async () => {
		await db.end()
		await root.query('DROP SCHEMA ' + schema + ' CASCADE')
		await root.end()
		rmSync(dir, { recursive: true })
	})
	const cert = join(dir, 'cert.pem')
	const key = join(dir, 'key.pem')
	execFileSync('openssl', ['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,
		'-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' })
	const secret = () => randomBytes(32).toString('hex')
	const smtpPassword = secret()
	let mail = ''
	const smtp = new SMTPServer({
		secure: true, key: readFileSync(key), cert: readFileSync(cert),
		onAuth(auth, _, done) {
			done(auth.password === smtpPassword ? null : new Error('bad auth'), {user: 'test'})
		},
		onData(stream, _, done) {
			mail = ''
			stream.on('data', chunk => { mail += chunk.toString() })
			stream.on('end', done)
		}
	})
	const listener = smtp.listen(0, '127.0.0.1')
	await once(listener, 'listening')
	t.after(() => { smtp.close() })
	const address = listener.address()
	assert.ok(address && typeof address !== 'string')
	const env = {
		...process.env, OSS_ENABLED: liveOss ? '1' : '0', DATABASE_URL: url.href, HOST: '127.0.0.1', PORT: '0',
		SMTP_HOST: '127.0.0.1', SMTP_PORT: String(address.port), SMTP_USER: 'test', SMTP_PASSWORD: smtpPassword,
		SMTP_FROM: 'test@example.org', NODE_EXTRA_CA_CERTS: cert, BETTER_AUTH_SECRET: secret(),
		BETTER_AUTH_URL: 'http://127.0.0.1:3100', TRUST_PROXY: '1', API_DOCS: liveWechat ? '0' : '1',
		...liveWechat ? {} : { WECHAT_APP_ID: 'wxTest', WECHAT_APP_SECRET: '' }
	}
	execFileSync(process.execPath, ['src/migrate.ts'], { env })
	const args = liveWechat ? ['--env-file=.env', 'src/server.ts'] : ['src/server.ts']
	const api = spawn(process.execPath, args, { env, stdio: ['ignore','pipe','inherit'] })
	t.after(() => { api.kill() })
	const logs = createInterface({ input: api.stdout })
	const [line] = await Promise.race([once(logs, 'line'), once(api, 'exit').then(() => { throw new Error('API exited during startup') })])
	const addressMatch = JSON.parse(line).msg.match(/^Hako API listening on (http:\/\/127\.0\.0\.1:\d+)$/)
	assert.ok(addressMatch, 'API did not start')
	const base = addressMatch[1] + '/api/'
	async function call(path: string, status: number, data?: object, token?: string, method = data ? 'POST' : 'GET') {
		const res = await fetch(base + path, {
			method,
			headers: { Origin: env.BETTER_AUTH_URL, ...(data ? { 'Content-Type': 'application/json' } : {}), ...(token ? {Authorization:'Bearer '+token} : {}) },
			body: JSON.stringify(data)
		})
		const raw = await res.text()
		assert.ok(res.headers.get('x-request-id'), path + ' missing request ID')
		assert.match(res.headers.get('cache-control') ?? '', /no-store/, path + ' must not be cached')
		const payload = raw ? JSON.parse(raw) : null
		assert.equal(res.status, status, path + ' returned ' + res.status + ' ' + (payload?.code ?? ''))
		return { payload, token: res.headers.get('set-auth-token') ?? '' }
	}
	const email = 'user@example.org'
	const password = secret()
	function otp() {
		const body = mail.split(/\r?\n\r?\n/)[1]
		const text = /encoding: base64/i.test(mail) ? Buffer.from(body, 'base64').toString() : body.replace(/=\r?\n/g, '')
		const code = text.match(/\d{6}/)?.[0]
		assert.ok(code)
		return code
	}
	async function register(username: string) {
		const email = username + '@example.org'
		const password = secret()
		await call('auth/sign-up/email', 200, { username, name: username, email, password })
		await call('auth/email-otp/verify-email', 200, { email, otp: otp() })
		return (await call('auth/sign-in/username', 200, { username, password })).token
	}
	return { register, db, call, email, password, secret, otp, env, base }
}
