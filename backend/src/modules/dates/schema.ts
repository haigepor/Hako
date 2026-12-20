import { boolean, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, uuid, varchar } from 'drizzle-orm/pg-core'
import { families, images, records } from '../../schema.ts'
import { trips } from '../travel/schema.ts'

export type Location = { name: string; address: string; latitude: number; longitude: number }
export const kinds = ['anniversary','birthday','countdown'] as const
export const cadences = ['once','monthly','yearly'] as const
export const covers = ['calendar','cake','house','hearts','case','map','gift'] as const

export const coupleDates = pgTable('couple_dates', {
	spaceId: uuid('space_id').notNull().references(() => families.id, { onDelete: 'cascade' }),
	id: text('id').notNull(),
	title: varchar('title', { length: 40 }).notNull(),
	kind: text('kind', { enum: kinds }).notNull(),
	startDate: date('start_date').notNull(),
	cadence: text('cadence', { enum: cadences }).notNull(),
	cover: text('cover', { enum: covers }).notNull(),
	coverImageId: uuid('cover_image_id'),
	location: jsonb('location').$type<Location>(),
	pinned: boolean('pinned').notNull().default(false),
	archived: boolean('archived').notNull().default(false),
	enabled: boolean('enabled').notNull().default(true),
	tripId: uuid('trip_id'),
	version: integer('version').notNull().default(1)
}, t => [
	primaryKey({ columns: [t.spaceId, t.id] }),
	foreignKey({ columns: [t.spaceId,t.coverImageId], foreignColumns: [images.spaceId,images.id] }).onDelete('restrict'),
	foreignKey({ columns: [t.spaceId,t.tripId], foreignColumns: [trips.spaceId,trips.id] }),
	index('couple_dates_covers').on(t.coverImageId),
	index('couple_dates_trips').on(t.spaceId,t.tripId)
])

export const dateRecords = pgTable('date_records', {
	spaceId: uuid('space_id').notNull(),
	dateId: text('date_id').notNull(),
	recordId: uuid('record_id').notNull(),
	day: date('day').notNull()
}, t => [
	primaryKey({ columns: [t.spaceId,t.dateId,t.recordId] }),
	foreignKey({ columns: [t.spaceId,t.dateId], foreignColumns: [coupleDates.spaceId,coupleDates.id] }).onDelete('cascade'),
	foreignKey({ columns: [t.spaceId,t.recordId], foreignColumns: [records.spaceId,records.id] }).onDelete('cascade'),
	index('date_records_by_record').on(t.recordId)
])
