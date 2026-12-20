import { and, eq, sql } from 'drizzle-orm'
import { BusinessError } from '../../errors.ts'
import { recordLabels } from '../../schema.ts'
import type { Space } from './read.ts'

export type Kind = 'tag' | 'place'
const presets = ['散步','在家做饭','旅行','小猫','周末','纪念日']

// The shared picker is a vocabulary, not a way to rewrite another person's story.
export async function labels(k: Space, kind: Kind, q = '') {
	const terms = kind === 'tag' ? sql`jsonb_array_elements_text(tags)` : sql`location`
	const defaults = kind === 'tag' ? presets : []
	const result = await k.tx.execute(sql`
		WITH history AS (
			SELECT ${terms} AS name, occurred_at FROM records WHERE space_id=${k.spaceId} AND NOT draft
		), counts AS (
			SELECT name, count(*)::int AS uses, max(occurred_at) AS recent FROM history WHERE name IS NOT NULL GROUP BY name
		), custom AS (
			SELECT id,name FROM record_labels WHERE space_id=${k.spaceId} AND kind=${kind}
		), builtin AS (
			SELECT jsonb_array_elements_text(${JSON.stringify(defaults)}::jsonb) AS name
		)
		SELECT name, custom.id, builtin.name IS NOT NULL AS preset, coalesce(uses,0) AS uses, recent
		FROM counts FULL JOIN custom USING(name) FULL JOIN builtin USING(name)
		WHERE strpos(lower(name), lower(${q.trim()}))>0
		ORDER BY (custom.id IS NOT NULL) DESC, uses DESC, recent DESC NULLS LAST, name LIMIT 100`)
	return result.rows
}

export async function changeLabel(k: Space, kind: Kind, id: string | undefined, value?: string) {
	const name = value?.trim()
	const scope = and(eq(recordLabels.spaceId, k.spaceId), eq(recordLabels.kind, kind))
	const [match] = id ? await k.tx.select().from(recordLabels).where(and(scope, eq(recordLabels.id, id))) : []
	if (id && !match) throw new BusinessError(404, 'label_not_found')
	k.changed = true
	if (!name && id) {
		await k.tx.delete(recordLabels).where(and(scope, eq(recordLabels.id, id)))
		return { deleted: true }
	}
	if (!name) throw new BusinessError(400, 'empty_label')
	const all = await k.tx.select().from(recordLabels).where(scope)
	if ((kind === 'tag' && presets.includes(name)) || all.some(label => label.id !== id && label.name === name)) {
		throw new BusinessError(409, 'label_exists')
	}
	if (!id && all.length >= 50) throw new BusinessError(409, 'label_limit')
	const [saved] = id
		? await k.tx.update(recordLabels).set({ name }).where(and(scope, eq(recordLabels.id, id))).returning()
		: await k.tx.insert(recordLabels).values({ spaceId: k.spaceId, kind, name }).returning()
	return saved
}

export async function suggestions(k: Space, q: string) {
	const term = q.trim()
	const result = await k.tx.execute(sql`
		WITH visible AS (SELECT id,location,tags,order_id,menu_snapshot FROM records WHERE space_id=${k.spaceId} AND NOT draft),
		terms AS (
			SELECT 'tag' AS kind, jsonb_array_elements_text(tags) AS name FROM visible
			UNION ALL SELECT 'place', location FROM visible
			UNION ALL SELECT 'dish', item->>'name' FROM visible r JOIN meals m ON m.id=r.order_id,
				jsonb_array_elements(coalesce(r.menu_snapshot,m.items)) item
			UNION ALL SELECT 'text', left(v.body,80) FROM visible r JOIN record_views v ON v.record_id=r.id
		)
		SELECT kind,name,count(*)::int AS uses FROM terms WHERE strpos(lower(name),lower(${term}))>0
		GROUP BY kind,name ORDER BY (lower(name)=lower(${term})) DESC, uses DESC, name,kind LIMIT 10`)
	return result.rows
}
