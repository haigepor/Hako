import { z } from 'zod'

const port = z.coerce.number().int().min(0).max(65535)
const flag = z.enum(['0', '1']).default('0').transform(value => value === '1')
const schema = z.object({
	HOST: z.string().min(1).default('127.0.0.1'),
	PORT: port.default(3100),
	TRUST_PROXY: flag,
	HAKO_RECIPE_WARMUP: flag,
	HAKO_PUBLIC_CACHE: flag,
	HAKO_RECIPE_REDIS: z.union([z.string().regex(/^\/[^\0]+$/), port.min(1)]).optional(),
	HAKO_IDEAS_REVIEW: z.string().min(1).optional(),
	API_DOCS: flag,
	OSS_ENABLED: flag,
	R2_ACCOUNT_ID: z.string().regex(/^[a-f0-9]{32}$/).optional(),
	R2_BUCKET: z.literal('hako').optional(),
	R2_ANALYTICS_TOKEN: z.string().optional(),
	R2_ACCESS_KEY_ID: z.string().optional(),
	R2_SECRET_ACCESS_KEY: z.string().optional(),
	R2_PRIVATE_CONFIRMED: flag,
	R2_RECORDS_ENABLED: flag,
	R2_TIERED_ENABLED: flag,
	HAKO_STORAGE_SOCKET: z.string().min(1).optional(),
	TENCENT_MAP_KEY: z.string().optional(),
	HAKO_AI_BRIDGE_KEY: z.string().min(32).optional(),
	COMMAND_CODE_API_KEY: z.string().trim().min(24).optional(),
	HAKO_AI_FREE_UNTIL: z.iso.datetime({ offset:true }).default('2027-01-01T00:00:00+08:00'),
	LEDGER_AI_URL: z.url({ protocol: /^https$/ }).optional(),
	LEDGER_AI_KEY: z.string().optional(),
	LEDGER_AI_MODEL: z.string().default('hy4-flash'),
	LEDGER_AI_FALLBACK: z.string().default('hy4'),
	LEDGER_OCR_URL: z.url({ protocol: /^https$/ }).optional(),
	LEDGER_OCR_KEY: z.string().optional(),
	WECHAT_RELEASE: z.enum(['developer','trial','formal']).default('developer'),
	OSS_REGION: z.string().default('cn-shenzhen'),
	OSS_ORIGINAL_BUCKET: z.string().default('hako-images-original'),
	OSS_ASSETS_BUCKET: z.string().default('hako-images-assets'),
	OSS_UPLOAD_URL: z.url({ protocol: /^https$/ }).default('https://upload.haioup.top'),
	CDN_ORIGIN: z.url({ protocol: /^https$/ }).default('https://img.haioup.top'),
	DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),
	BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }).default('http://127.0.0.1:3100'),
	BETTER_AUTH_SECRET: z.string().min(32).optional(),
	SMTP_HOST: z.string().optional(),
	SMTP_PORT: port.refine(n => n > 0).default(465),
	SMTP_USER: z.string().optional(),
	SMTP_PASSWORD: z.string().optional(),
	SMTP_FROM: z.string().optional(),
	WECHAT_APP_ID: z.string().optional(),
	WECHAT_APP_SECRET: z.string().optional(),
	HAKO_XHS_SPIDER_URL: z.url({ protocol: /^https?$/ }).optional(),
	HAKO_XHS_SPIDER_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(8000),
	HAKO_XHS_MEDIA_DIR: z.string().min(1).optional()
})

const result = schema.safeParse(Object.fromEntries(
	Object.entries(process.env).filter(([, value]) => value !== '')
))
if (!result.success) {
	const keys = result.error.issues.map(issue => issue.path.join('.'))
	throw new Error('Invalid environment variables: ' + keys.join(', '))
}
export const config = result.data
