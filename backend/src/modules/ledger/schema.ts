import { boolean, integer, jsonb, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import type { Item, Category, Refund } from './accounting.ts'

export const ledgerBills = pgTable('ledger_bills', {
	id: uuid('id').primaryKey().defaultRandom(),
	spaceId: uuid('space_id').notNull(),
	authorId: text('author_id').notNull(),
	payerId: text('payer_id').notNull(),
	clientId: uuid('client_id').notNull(),
	batchId: uuid('batch_id'),
	voice: boolean('voice').notNull().default(false),
	status: text('status', { enum: ['posted','review','duplicate','failed','deleted'] }).notNull(),
	spentAt: varchar('spent_at', { length: 16 }).notNull(),
	amountCents: integer('amount_cents').notNull(),
	category: varchar('category', { length: 6 }).notNull(),
	note: varchar('note', { length: 100 }).notNull(),
	merchant: varchar('merchant', { length: 80 }).notNull().default(''),
	items: jsonb('items').$type<Item[]>().notNull().default([]),
	imageIds: jsonb('image_ids').$type<string[]>().notNull().default([]),
	refunds: jsonb('refunds').$type<Refund[]>().notNull().default([]),
	keepPhoto: boolean('keep_photo').notNull().default(true),
	candidates: jsonb('candidates').$type<number[]>().notNull().default([]),
	reason: text('reason').notNull().default(''),
	duplicateId: uuid('duplicate_id'),
	version: integer('version').notNull().default(1),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
})
export type Bill = typeof ledgerBills.$inferSelect

export const ledgerPhotos = pgTable('ledger_photos', {
	spaceId: uuid('space_id').notNull(),
	billId: uuid('bill_id').notNull(),
	imageId: uuid('image_id').notNull()
})

export const ledgerMessages = pgTable('ledger_messages', {
	id: uuid('id').primaryKey().defaultRandom(),
	spaceId: uuid('space_id').notNull(),
	billId: uuid('bill_id').notNull(),
	authorId: text('author_id').notNull(),
	clientId: uuid('client_id').notNull(),
	content: varchar('content', { length: 300 }).notNull(),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
})

export const ledgerBudgets = pgTable('ledger_budgets', {
	spaceId: uuid('space_id').notNull(),
	month: varchar('month', { length: 7 }).notNull(),
	cents: integer('cents').notNull()
})

export const ledgerCategories = pgTable('ledger_categories', {
	spaceId: uuid('space_id').primaryKey(),
	categories: jsonb('categories').$type<Category[]>().notNull(),
	version: integer('version').notNull()
})
