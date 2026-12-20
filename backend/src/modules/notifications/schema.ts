import { date, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'

export const dateReminders = pgTable('reminders', {
	id: uuid('id').primaryKey().defaultRandom(),
	spaceId: uuid('space_id').notNull(),
	userId: text('user_id').notNull(),
	kind: text('kind', { enum: ['date','trip','message','menu'] }).notNull(),
	dateId: text('subject_id').notNull(),
	dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
	eventDate: date('event_date').notNull(),
	templateId: text('template_id').notNull(),
	status: text('status', { enum: ['waiting','pending','sending','sent','failed'] }).notNull().default('pending'),
	errorCode: text('error_code')
}, t => [unique().on(t.spaceId,t.userId,t.kind,t.dateId)])
export type Reminder = typeof dateReminders.$inferSelect
