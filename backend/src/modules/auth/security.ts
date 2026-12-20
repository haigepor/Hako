import { createAccessControl } from 'better-auth/plugins/access'
import { defaultStatements } from 'better-auth/plugins/admin/access'
import { createHmac } from 'node:crypto'
import { APIError } from 'better-auth/api'
import type { AuthContext } from '@better-auth/core'
import { db } from '../../db.ts'

export async function verifyPassword(context: AuthContext, userId: string, password: string) {
	const identities = await context.internalAdapter.findAccounts(userId)
	const hash = identities.find(a => a.providerId === 'credential')?.password
	if (!hash || !await context.password.verify({ hash, password })) {
		throw new APIError('FORBIDDEN', { code: 'INVALID_PASSWORD', message: '当前密码不正确' })
	}
}

export const ac = createAccessControl({
	...defaultStatements,
	images: ['own', 'moderate']
} as const)

export const roles = {
	member: ac.newRole({ images: ['own'] }),
	operator: ac.newRole({ images: ['own', 'moderate'] }),
	admin: ac.newRole({
		images: ['own', 'moderate'],
		user: ['list', 'get', 'ban', 'set-role'],
		session: ['revoke']
	})
}

// Better Auth limits each IP and route. Also cap mail across IPs and purposes.
export async function limitMail(email: string, secret: string) {
	const key = createHmac('sha256', secret).update(email.trim().toLowerCase()).digest('hex')
	for (const [name, seconds, max] of [['minute:'+key, 60, 1], ['hour:'+key, 3600, 6], ['global', 3600, 200]] as const) {
		const { rows } = await db.query(`
			INSERT INTO mail_limits VALUES ($1, 1, now()+$2*interval '1 second')
			ON CONFLICT (key) DO UPDATE SET
				hits=CASE WHEN mail_limits.until_at<=now() THEN 1 ELSE mail_limits.hits+1 END,
				until_at=CASE WHEN mail_limits.until_at<=now() THEN excluded.until_at ELSE mail_limits.until_at END
			RETURNING hits`, [name, seconds])
		if (rows[0].hits > max) throw new APIError('TOO_MANY_REQUESTS', { message: '验证码请求过于频繁' })
	}
}
