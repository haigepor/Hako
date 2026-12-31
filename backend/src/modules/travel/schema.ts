import { foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid, date } from 'drizzle-orm/pg-core'
import { families, familyMembers, users } from '../../schema.ts'

export type Point = { latitude: number; longitude: number }
export type Place = Point & { name: string; address: string }
export type Stop = { place: Place; minutes: number; at: string; note: string }
export type Day = { origin: Place | null; loop: boolean; stops: Stop[] }
export type PackingGroup = '证件' | '数码' | '日化' | '衣物' | '其他'
export type PackingOwner = 'me' | 'partner' | 'both'
export type PackingItem = { id: string; title: string; group: PackingGroup; owner: PackingOwner; checked: boolean }

// 地点安排属于本人。采用路线时复制安排，之后独立编辑。
export const stopNotes = pgTable('travel_stop_notes', {
	userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
	routeKey: text('route_key').notNull(),
	station: text('station').notNull(),
	minutes: integer('minutes').notNull(),
	at: text('at_time').notNull(),
	note: text('note').notNull(),
	version: integer('version').notNull().default(1),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}, t => [primaryKey({ columns:[t.userId,t.routeKey,t.station] })])

export const mapDrafts = pgTable('travel_map_drafts', {
	userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
	routeKey: text('route_key').notNull(),
	spots: jsonb('spots').$type<number[]>().notNull(),
	version: integer('version').notNull().default(1)
}, t => [primaryKey({ columns:[t.userId,t.routeKey] })])

export const trips = pgTable('trips', {
	id: uuid('id').primaryKey().defaultRandom(),
	spaceId: uuid('space_id').references(() => families.id, { onDelete: 'cascade' }),
	ownerId: text('owner_id').references(() => users.id, { onDelete: 'cascade' }),
	sourceTripId: uuid('source_trip_id'),
	title: text('title').notNull(),
	startDate: date('start_date').notNull(),
	days: jsonb('days').$type<Day[]>().notNull(),
	version: integer('version').notNull().default(1),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}, t => [
	unique().on(t.spaceId, t.id),
	unique('trips_one_copy').on(t.spaceId, t.sourceTripId),
	foreignKey({ columns:[t.sourceTripId], foreignColumns:[t.id] }).onDelete('set null')
])

export const tripCompanions = pgTable('trip_companions', {
	tripId: uuid('trip_id').primaryKey().references(() => trips.id, { onDelete: 'cascade' }),
	packing: jsonb('packing').$type<PackingItem[]>().notNull().default([]),
	visited: jsonb('visited').$type<string[]>().notNull().default([]),
	budgetCents: integer('budget_cents').notNull().default(0),
	version: integer('version').notNull().default(1),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
})

const owner = {
	spaceId: uuid('space_id').notNull(),
	userId: text('user_id').notNull()
}

export const marks = pgTable('travel_marks', {
	...owner,
	kind: text('kind', { enum: ['wish', 'route', 'like', 'share'] }).notNull(),
	target: text('target').notNull(),
	place: jsonb('place').$type<Place>()
}, t => [
	primaryKey({ columns: [t.spaceId, t.userId, t.kind, t.target] }),
	foreignKey({ columns: [t.spaceId, t.userId], foreignColumns: [familyMembers.familyId, familyMembers.userId] }).onDelete('cascade')
])

export const comments = pgTable('travel_comments', {
	id: uuid('id').primaryKey().defaultRandom(),
	...owner,
	note: text('note').notNull(),
	content: text('content').notNull(),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, t => [
	foreignKey({ columns: [t.spaceId, t.userId], foreignColumns: [familyMembers.familyId, familyMembers.userId] }).onDelete('cascade'),
	index('travel_comments_by_space').on(t.spaceId, t.createdAt.desc())
])
