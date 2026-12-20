import { z } from 'zod'
import { BusinessError } from '../../errors.ts'

export function parse<T>(schema: z.ZodType<T>, value: unknown) {
	const result = schema.safeParse(value)
	if (!result.success) throw new BusinessError(400, 'invalid_request')
	return result.data
}

export const ideaId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/)
export const byId = z.object({ id: ideaId })
export const scope = z.strictObject({ spaceId: z.uuid().optional() })
const number = (max: number) => z.string().regex(/^\d{1,16}$/).transform(Number).pipe(z.number().int().max(max))
const label = (max: number) => z.string().trim().max(max).regex(/^[^\x00]*$/)
export const offset = number(10000000).default(0)
export const filters = scope.extend({
	q: label(80).optional(), category: label(32).optional(),
	minutes: number(1440).optional(), budget: number(1000000).optional(),
	place: z.enum(['室内', '室外']).optional(), weather: z.enum(['晴', '雨', '雪']).optional(),
	season: z.enum(['春', '夏', '秋', '冬']).optional(),
	preparation: z.enum(['随时开始', '简单准备', '提前预约']).optional(),
	mood: z.enum(['放松', '新鲜感', '仪式感']).optional(), energy: z.enum(['低', '中', '高']).optional(),
	state: z.enum(['mine', 'partner', 'both', 'done', 'favorite', 'planned']).optional(),
	kind: z.enum(['original', 'note']).optional(), seed: number(Number.MAX_SAFE_INTEGER).optional(),
	offset, limit: number(40).refine(n => n > 0).default(16)
})
export type Filter = z.infer<typeof filters>

const version = z.number().int().nonnegative()
const plan = z.strictObject({
	date: z.union([z.literal(''), z.iso.date()]),
	time: z.string().regex(/^(?:([01]\d|2[0-3]):[0-5]\d)?$/),
	place: label(80), note: label(300)
})
export const change = z.union([
	z.strictObject({ version, action: z.literal('want'), value: z.boolean() }),
	z.strictObject({ version, action: z.literal('check'), index: z.number().int().nonnegative(), value: z.boolean() }),
	z.strictObject({ version, action: z.literal('plan'), plan: plan.nullable() }),
	z.strictObject({ version, action: z.literal('complete') }),
	z.strictObject({ version, action: z.literal('link'), completionId: z.uuid(), recordId: z.uuid().nullable() })
])
export type Change = z.infer<typeof change>
