import { foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { families, records, users } from '../../schema.ts'

export type Picture = { src: string; width: number; height: number }
export type Plan = { date: string; time: string; place: string; note: string }
type Detail = {
	heading?: string; sticker?: string
	body: string; summary: string; budgetMinCents: number | null; budgetMaxCents: number | null
	difficulty: string; items: string[]; steps: string[]; tip: string; photoTip: string; modules: string[]
	sourceUrl: string; commentCount: number; reportedComments: number; rainAlternative: string | null
}

export const candidates = pgTable('idea_candidates', {
	noteId: text('note_id').primaryKey(),
	title: text('title').notNull(),
	topic: text('topic').notNull(),
	discoveredAt: timestamp('discovered_at', { withTimezone: true }).notNull().defaultNow()
})

export const ideas = pgTable('ideas', {
	id: text('id').primaryKey(),
	kind: text('kind', { enum: ['original', 'note'] }).notNull(),
	status: text('status', { enum: ['published', 'local_review', 'archived'] }).notNull(),
	title: text('title').notNull(),
	category: text('category').notNull(),
	tags: jsonb('tags').$type<string[]>().notNull(),
	durationMax: integer('duration_max'),
	features: jsonb('features').$type<Record<string, string | string[] | boolean | number>>().notNull(),
	images: jsonb('images').$type<Picture[]>().notNull(),
	detail: jsonb('detail').$type<Detail>().notNull(),
	provenance: jsonb('provenance').notNull(),
	weight: integer('weight').notNull(),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
})

export const threads = pgTable('idea_threads', {
	ideaId: text('idea_id').notNull().references(() => ideas.id, { onDelete: 'cascade' }),
	position: integer('position').notNull(),
	text: text('content').notNull(),
	replies: jsonb('replies').$type<string[]>().notNull()
}, t => [primaryKey({ columns: [t.ideaId, t.position] })])

export const favorites = pgTable('idea_favorites', {
	userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
	ideaId: text('idea_id').notNull().references(() => ideas.id, { onDelete: 'cascade' }),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, t => [primaryKey({ columns: [t.userId, t.ideaId] })])

export const progress = pgTable('idea_progress', {
	spaceId: uuid('space_id').notNull().references(() => families.id, { onDelete: 'cascade' }),
	ideaId: text('idea_id').notNull().references(() => ideas.id, { onDelete: 'cascade' }),
	wishes: jsonb('wishes').$type<string[]>().notNull().default([]),
	checked: jsonb('checked').$type<string[]>().notNull().default([]),
	plan: jsonb('plan').$type<Plan>(),
	version: integer('version').notNull().default(0)
}, t => [primaryKey({ columns: [t.spaceId, t.ideaId] })])

export const completions = pgTable('idea_completions', {
	id: uuid('id').primaryKey().defaultRandom(),
	spaceId: uuid('space_id').notNull(),
	ideaId: text('idea_id').notNull(),
	at: timestamp('completed_at', { withTimezone: true }).notNull().defaultNow(),
	recordId: uuid('record_id').references(() => records.id, { onDelete: 'set null' })
}, t => [
	foreignKey({ columns: [t.spaceId, t.ideaId], foreignColumns: [progress.spaceId, progress.ideaId] }).onDelete('cascade'),
	index('idea_history').on(t.spaceId, t.ideaId, t.at.desc())
])
