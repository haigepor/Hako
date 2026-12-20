import { and, desc, eq, ne, or, sql } from 'drizzle-orm'
import { orm } from '../../db.ts'
import { BusinessError } from '../../errors.ts'
import { records } from '../../schema.ts'
import { lockSpace, type Transaction } from '../families/couples.ts'
import type { Change, Filter } from './input.ts'
import { completions, favorites, ideas, progress, threads, type Picture } from './schema.ts'
import { review } from './storage.ts'

const visible = review ? or(eq(ideas.status, 'published'), eq(ideas.status, 'local_review')) : eq(ideas.status, 'published')
export const visibleId = (id: string) => and(visible, eq(ideas.id, id))
const missing = () => new BusinessError(404, 'idea_not_found')

type Context = { tx: Transaction; userId: string | null; spaceId: string | null }

export function read<T>(userId: string | null, spaceId: string | undefined, work: (k: Context) => Promise<T>) {
	return orm.transaction(async tx => {
		if (spaceId) {
			if (!userId) throw new BusinessError(401, 'unauthorized')
			await lockSpace(tx, userId, spaceId, 'share')
		}
		return work({ tx, userId, spaceId: spaceId ?? null })
	})
}

function joins({ spaceId, userId }: Context) {
	const mine = sql<boolean>`coalesce(${progress.wishes} ? ${userId}, false)`
	const partner = sql<boolean>`coalesce(jsonb_array_length(${progress.wishes} - ${userId}::text) > 0, false)`
	const favorite = sql<boolean>`${favorites.userId} is not null`
	const done = sql<number>`(select count(*)::int from idea_completions c
		where c.space_id = ${progress.spaceId} and c.idea_id = ${ideas.id})`
	const planned = sql<boolean>`${progress.plan} is not null`
	return {
		favoriteJoin: and(eq(favorites.ideaId, ideas.id), sql`${favorites.userId} = ${userId}`),
		spaceJoin: and(eq(progress.ideaId, ideas.id), sql`${progress.spaceId} = ${spaceId}`),
		card: { id: ideas.id, kind: ideas.kind, title: ideas.title, category: ideas.category, tags: ideas.tags,
			durationMax: ideas.durationMax, cover: sql<Picture>`${ideas.images}->0`, mine, partner, favorite, done, planned },
		states: { mine, partner, both: and(mine, partner), favorite, done: sql`${done} > 0`, planned }
	}
}

function picture(id: string, image: Picture, index: number): Picture {
	return { src: '/api/ideas/media/' + id + '/' + index, width: image.width, height: image.height }
}

function card<T extends { id: string; kind: string; cover: Picture }>(row: T) {
	const cover = picture(row.id, row.cover, 0)
	if (row.kind === 'note' && cover.width > 480) {
		cover.src = '/api/ideas/media/' + row.id + '/thumb'
		cover.height = Math.round(cover.height * 480 / cover.width)
		cover.width = 480
	}
	return { ...row, cover }
}

export async function feed(k: Context, f: Filter) {
	const j = joins(k)
	const features = { place: f.place, weather: f.weather && [f.weather], seasons: f.season && [f.season],
		preparation: f.preparation, mood: f.mood, energy: f.energy }
	const condition = and(visible,
		f.kind && eq(ideas.kind, f.kind),
		f.state && j.states[f.state],
		f.q ? sql`strpos(lower(concat_ws(' ', ${ideas.title}, ${ideas.category}, ${ideas.tags},
			${ideas.detail}->>'summary', ${ideas.detail}->>'body')), lower(${f.q})) > 0` : undefined,
		f.category ? or(eq(ideas.category, f.category), sql`${ideas.tags} ? ${f.category}`) : undefined,
		f.minutes === undefined ? undefined : sql`${ideas.durationMax} <= ${f.minutes}`,
		f.budget === undefined ? undefined : sql`(${ideas.detail}->>'budgetMaxCents')::int <= ${f.budget * 100}`,
		sql`${ideas.features} @> ${JSON.stringify(features)}::jsonb`)
	// 同一批次稳定排序；每个来源独立排位，避免大量笔记挤走原创。
	const rank = f.seed ? sql`hashtextextended(${ideas.id}, ${f.seed})` : desc(ideas.weight)
	const position = sql`row_number() over (partition by ${ideas.kind} order by ${rank}, ${ideas.id})
		+ case when ${ideas.kind}='note' then 3 else 0 end`
	const rows = await k.tx.select({ ...j.card, total: sql<number>`count(*) over()::int` })
		.from(ideas).leftJoin(progress, j.spaceJoin).leftJoin(favorites, j.favoriteJoin)
		.where(condition).orderBy(position, desc(ideas.kind)).limit(f.limit).offset(f.offset)
	let total = rows[0]?.total ?? 0
	if (!rows.length && f.offset > 0) {
		const [size] = await k.tx.select({ total: sql<number>`count(*)::int` }).from(ideas)
			.leftJoin(progress, j.spaceJoin).leftJoin(favorites, j.favoriteJoin).where(condition)
		total = size.total
	}
	const next = f.offset + rows.length
	return { items: rows.map(({ total, ...row }) => card(row)), total, next: next < total ? next : null }
}

export async function detail(k: Context, id: string) {
	const j = joins(k)
	const [item] = await k.tx.select({ ...j.card, images: ideas.images, detail: ideas.detail,
		checked: progress.checked, plan: progress.plan, version: progress.version })
		.from(ideas).leftJoin(progress, j.spaceJoin).leftJoin(favorites, j.favoriteJoin).where(visibleId(id))
	if (!item) throw missing()
	const { images, detail, checked, plan, version, ...base } = item
	const history = k.spaceId ? await k.tx.select({
		id: completions.id, at: completions.at, recordId: completions.recordId
	}).from(completions).where(and(eq(completions.spaceId, k.spaceId), eq(completions.ideaId, id)))
		.orderBy(desc(completions.at), completions.id) : []
	const overlap = sql`${ideas.tags} ?| ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(item.tags)}::jsonb))`
	const related = await k.tx.select(j.card).from(ideas)
		.leftJoin(progress, j.spaceJoin).leftJoin(favorites, j.favoriteJoin)
		.where(and(visible, ne(ideas.id, id), overlap))
		.orderBy(sql`row_number() over (partition by ${ideas.kind}
			order by (${ideas.category} = ${item.category}) desc, ${ideas.weight} desc, ${ideas.id})`,
			desc(ideas.kind)).limit(4)
	return {
		...card(base), ...detail, images: images.map((image, index) => picture(id, image, index)),
		checked: detail.items.flatMap((label, i) => checked?.includes(label) ? [i] : []),
		plan, version: version ?? 0, history, related: related.map(card)
	}
}

export async function comments(id: string, offset: number) {
	const [item] = await orm.select({ id: ideas.id }).from(ideas).where(visibleId(id))
	if (!item) throw missing()
	const rows = await orm.select({ text: threads.text, replies: threads.replies })
		.from(threads).where(eq(threads.ideaId, id)).orderBy(threads.position).limit(21).offset(offset)
	return { items: rows.slice(0, 20), next: rows.length > 20 ? offset + 20 : null }
}

export async function favorite(userId: string, ideaId: string, value: boolean) {
	if (value) {
		const [item] = await orm.select({ id: ideas.id }).from(ideas).where(visibleId(ideaId))
		if (!item) throw missing()
		await orm.insert(favorites).values({ userId, ideaId }).onConflictDoNothing()
	} else {
		await orm.delete(favorites).where(and(eq(favorites.userId, userId), eq(favorites.ideaId, ideaId)))
	}
	return { favorite: value }
}

function setItem(items: string[], key: string, value: boolean) {
	const result = new Set(items)
	if (value) result.add(key)
	else result.delete(key)
	return [...result]
}

export function update(userId: string, spaceId: string, ideaId: string, data: Change) {
	return orm.transaction(async tx => {
		await lockSpace(tx, userId, spaceId)
		const [idea] = await tx.select({ detail: ideas.detail }).from(ideas).where(visibleId(ideaId)).for('share')
		if (!idea) throw missing()
		const target = and(eq(progress.spaceId, spaceId), eq(progress.ideaId, ideaId))
		await tx.insert(progress).values({ spaceId, ideaId }).onConflictDoNothing()
		const [state] = await tx.select().from(progress).where(target)
		if (data.version !== state.version) throw new BusinessError(409, 'idea_version_conflict')
		let { wishes, checked, plan } = state
		switch (data.action) {
			case 'want':
				wishes = setItem(wishes, userId, data.value)
				break
			case 'check': {
				// 存准备项名称，编辑调整清单顺序后仍可对应原来的物品。
				const label = idea.detail.items[data.index]
				if (!label) throw new BusinessError(400, 'invalid_request')
				checked = setItem(checked, label, data.value)
				break
			}
			case 'plan':
				plan = data.plan
				break
			case 'complete':
				await tx.insert(completions).values({ spaceId, ideaId })
				wishes = []
				checked = []
				plan = null
				break
			case 'link': {
				if (data.recordId) {
					const [record] = await tx.select({ id: records.id }).from(records).where(and(
						eq(records.id, data.recordId), eq(records.spaceId, spaceId), eq(records.draft, false)))
					if (!record) throw new BusinessError(404, 'record_not_found')
				}
				const [linked] = await tx.update(completions).set({ recordId: data.recordId }).where(and(
					eq(completions.id, data.completionId), eq(completions.spaceId, spaceId),
					eq(completions.ideaId, ideaId))).returning({ id: completions.id })
				if (!linked) throw new BusinessError(404, 'completion_not_found')
				break
			}
		}
		await tx.update(progress).set({ wishes, checked, plan, version: state.version + 1 }).where(target)
		return detail({ tx, userId, spaceId }, ideaId)
	})
}
