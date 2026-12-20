import nodemailer from 'nodemailer'
import { APIError } from 'better-auth/api'
import { config } from '../../config.ts'
import { logger } from '../../logger.ts'

export function smtpReady() {
	const { SMTP_HOST, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = config
	return Boolean(SMTP_HOST && SMTP_USER && SMTP_PASSWORD && SMTP_FROM)
}

const subjects = {
	'sign-in': '登录',
	'email-verification': '验证邮箱',
	'forget-password': '重置密码',
	'change-email': '绑定邮箱'
}

export async function sendVerificationOTP({ email, otp, type }: {
	email: string; otp: string; type: keyof typeof subjects
}) {
	const { SMTP_HOST, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = config
	const mailer = nodemailer.createTransport({
		host: SMTP_HOST, port: config.SMTP_PORT, secure: true,
		auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
		connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000
	})
	try {
		const result = await mailer.sendMail({
			from: SMTP_FROM, to: email, subject: 'Hako · ' + subjects[type],
			text: `你正在${subjects[type]}，验证码：${otp}，5 分钟内有效。请勿转发。如非本人操作请忽略。`
		})
		logger.info({ type, accepted: result.accepted.length }, 'SMTP accepted')
	} catch (error) {
		const status = error instanceof Error && 'responseCode' in error ? error.responseCode : undefined
		logger.error({ type, status: typeof status === 'number' ? status : 'transport' }, 'SMTP failed')
		throw new APIError('BAD_GATEWAY', { message: '邮件发送失败，请稍后重试' })
	}
}
