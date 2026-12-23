import { sql } from 'drizzle-orm'
import { boolean, check, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'

// Only the columns used by the business modules. Better Auth owns these tables.
export const users = pgTable('user', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	image: text('image'),
	username: text('username'),
	email: text('email').notNull(),
	emailVerified: boolean('emailVerified').notNull(),
	role: text('role'),
	banned: boolean('banned'),
	updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull()
})

export const accounts = pgTable('account', {
	accountId: text('accountId').notNull(),
	userId: text('userId').notNull(),
	providerId: text('providerId').notNull(),
	password: text('password')
})

const timestamps = {
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}

export const feedback = pgTable('user_feedback', {
	id: uuid('id').primaryKey().defaultRandom(),
	userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
	clientId: uuid('client_id').notNull(),
	content: varchar('content', { length: 500 }).notNull(),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, t => [
	unique().on(t.userId, t.clientId),
	index('user_feedback_recent').on(t.userId, t.createdAt),
	check('user_feedback_content_check', sql`btrim(${t.content}) <> ''`)
])

export const profiles = pgTable('user_profiles', {
	userId: text('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
	birthday: date('birthday'),
	bio: varchar('bio', { length: 200 }),
	...timestamps
})

export const families = pgTable('families', {
	id: uuid('id').primaryKey().defaultRandom(),
	name: varchar('name', { length: 40 }).notNull(),
	isCouple: boolean('is_couple').notNull().default(false),
	recordRevision: integer('record_revision').notNull().default(0),
	mealRevision: integer('meal_revision').notNull().default(0),
	anniversary: date('anniversary'),
	archivedAt: timestamp('archived_at', { withTimezone: true }),
	...timestamps
}, table => [
	check('families_name_check', sql`btrim(${table.name}) <> ''`),
	unique('families_id_kind').on(table.id, table.isCouple)
])

export const familyMembers = pgTable('family_members', {
	familyId: uuid('family_id').notNull().references(() => families.id, { onDelete: 'cascade' }),
	userId: text('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
	role: text('role', { enum: ['owner', 'admin', 'member'] }).notNull().default('member'),
	isCouple: boolean('is_couple').notNull().default(false),
	endedAt: timestamp('ended_at', { withTimezone: true }),
	partnerAlias: varchar('partner_alias', { length: 32 }),
	notifyMenu: boolean('notify_menu').notNull().default(true),
	shareTaste: boolean('share_taste').notNull().default(false),
	joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow()
}, table => [
	primaryKey({ columns: [table.familyId, table.userId] }),
	foreignKey({
		name: 'member_family_kind', columns: [table.familyId, table.isCouple],
		foreignColumns: [families.id, families.isCouple]
	}).onDelete('cascade'),
	check('couple_roles', sql`NOT ${table.isCouple} OR ${table.role} IN ('owner','member')`),
	uniqueIndex('couple_seats').on(table.familyId, table.role).where(sql`${table.isCouple}`),
	uniqueIndex('one_active_couple').on(table.userId).where(sql`${table.isCouple} AND ${table.endedAt} IS NULL`),
	check('family_members_role_check', sql`${table.role} IN ('owner', 'admin', 'member')`),
	uniqueIndex('family_one_owner').on(table.familyId).where(sql`${table.role} = 'owner'`),
	index('family_members_by_user').on(table.userId, table.joinedAt, table.familyId)
])

export const invitations = pgTable('family_invitations', {
	id: uuid('id').primaryKey().defaultRandom(),
	inviterId: text('inviter_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
	codeDigest: text('code_digest').notNull().unique(),
	expiresAt: timestamp('expires_at', { withTimezone: true }).notNull().default(sql`now() + interval '24 hours'`)
}, table => [index('invitation_expiry').on(table.expiresAt)])

export const invitationLimits = pgTable('invitation_limits', {
	userId: text('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
	hits: integer('hits').notNull(),
	untilAt: timestamp('until_at', { withTimezone: true }).notNull()
})

export const images = pgTable('images', {
	id: uuid('id').primaryKey().defaultRandom(),
	userId: text('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
	spaceId: uuid('space_id').references(() => families.id, { onDelete: 'restrict' }),
	purpose: text('purpose', { enum: ['avatar', 'cover', 'step', 'record', 'receipt', 'date'] }).notNull(),
	visibility: text('visibility', { enum: ['private', 'public'] }).notNull(),
	mime: text('mime').notNull(),
	bytes: integer('bytes').notNull(),
	state: text('state', { enum: ['pending', 'processing', 'ready', 'deleting', 'purging', 'deleted'] }).notNull().default('pending'),
	width: integer('width'),
	height: integer('height'),
	mainBytes: integer('main_bytes'),
	thumbBytes: integer('thumb_bytes'),
	durationMs: integer('duration_ms'),
	expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
	...timestamps
}, table => [
	check('private_record_image', sql`${table.purpose} <> 'record' OR (${table.spaceId} IS NOT NULL AND ${table.visibility} = 'private')`),
	check('private_life_image', sql`${table.purpose} NOT IN ('receipt','date') OR (${table.spaceId} IS NOT NULL AND ${table.visibility} = 'private')`),
	unique('image_space_id').on(table.spaceId, table.id),
	index('images_user_created').on(table.userId, table.createdAt),
	index('images_state_updated').on(table.state, table.updatedAt)
])

export const recordMirrors = pgTable('record_mirrors', {
	imageId: uuid('image_id').primaryKey().references(() => images.id, { onDelete: 'cascade' }),
	destination: text('destination').notNull(),
	tiered: boolean('tiered').notNull().default(false),
	releaseStartedAt: timestamp('release_started_at', { withTimezone: true }),
	ossReleasedAt: timestamp('oss_released_at', { withTimezone: true }),
	attempts: integer('attempts').notNull().default(0),
	retryAt: timestamp('retry_at', { withTimezone: true }).notNull().defaultNow(),
	verifiedAt: timestamp('verified_at', { withTimezone: true }),
	checksum: text('checksum'),
	failure: text('failure')
}, table => [
	index('record_mirrors_due').on(table.retryAt).where(sql`${table.verifiedAt} is null`),
	index('record_mirrors_retention').on(table.verifiedAt)
		.where(sql`${table.tiered} and ${table.verifiedAt} is not null and ${table.ossReleasedAt} is null`),
	check('release_after_verification', sql`${table.releaseStartedAt} is null or
		(${table.tiered} and ${table.verifiedAt} is not null and ${table.releaseStartedAt} >= ${table.verifiedAt} + interval '168 hours')`),
	check('release_after_claim', sql`${table.ossReleasedAt} is null or
		(${table.releaseStartedAt} is not null and ${table.ossReleasedAt} >= ${table.releaseStartedAt})`)
])

export const preferences = pgTable('taste_preferences', {
	userId: text('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
	tastes: jsonb('tastes').$type<string[]>().notNull().default([]),
	customTags: jsonb('custom_tags').$type<string[]>().notNull().default([]),
	avoid: jsonb('avoid').$type<string[]>().notNull().default([]),
	preference: varchar('preference', { length: 40 })
})

export const categories = pgTable('dish_categories', {
	id: uuid('id').primaryKey().defaultRandom(),
	spaceId: uuid('space_id').notNull().references(() => families.id, { onDelete: 'cascade' }),
	name: varchar('name', { length: 12 }).notNull(),
	position: integer('position').notNull().default(4),
	createdAt: timestamps.createdAt
}, t => [unique().on(t.spaceId, t.id), unique().on(t.spaceId, t.name)])

export type Ingredient = { name: string; amount: number; unit: string; icon?: string }

export const dishes = pgTable('dishes', {
	id: uuid('id').primaryKey().defaultRandom(),
	spaceId: uuid('space_id').notNull().references(() => families.id, { onDelete: 'cascade' }),
	categoryId: uuid('category_id').notNull(),
	name: varchar('name', { length: 25 }).notNull(),
	minutes: integer('minutes').notNull(),
	difficulty: text('difficulty', { enum: ['简单','适中','困难'] }).notNull(),
	flavor: varchar('flavor', { length: 8 }).notNull().default(''),
	hidden: boolean('hidden').notNull().default(false),
	ingredients: jsonb('ingredients').$type<Ingredient[]>().notNull().default([]),
	steps: jsonb('steps').$type<string[]>().notNull().default([]),
	sourceRecipeId: varchar('source_recipe_id', { length: 80 }),
	version: integer('version').notNull().default(1),
	...timestamps
}, t => [
	unique().on(t.spaceId, t.id), unique().on(t.spaceId, t.name),
	foreignKey({ columns: [t.spaceId, t.categoryId], foreignColumns: [categories.spaceId, categories.id] }),
	index('dishes_space_updated').on(t.spaceId, t.updatedAt.desc(), t.id)
])

export const favorites = pgTable('dish_favorites', {
	dishId: uuid('dish_id').notNull().references(() => dishes.id, { onDelete: 'cascade' }),
	userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' })
}, t => [primaryKey({ columns: [t.dishId, t.userId] })])

export const dishImages = pgTable('dish_images', {
	spaceId: uuid('space_id').notNull(),
	dishId: uuid('dish_id').notNull(),
	imageId: uuid('image_id').primaryKey(),
	kind: text('kind', { enum: ['cover','step'] }).notNull(),
	position: integer('position').notNull()
}, t => [
	unique().on(t.dishId, t.kind, t.position),
	foreignKey({ columns: [t.spaceId, t.dishId], foreignColumns: [dishes.spaceId, dishes.id] }).onDelete('cascade'),
	foreignKey({ columns: [t.spaceId, t.imageId], foreignColumns: [images.spaceId, images.id] }).onDelete('restrict')
])

export const dishTastes = pgTable('dish_tastes', {
	dishId: uuid('dish_id').notNull().references(() => dishes.id, { onDelete: 'cascade' }),
	userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
	tags: jsonb('tags').$type<string[]>().notNull(),
	note: varchar('note', { length: 40 }).notNull()
}, t => [primaryKey({ columns: [t.dishId, t.userId] })])

export type MenuTaste = { tags: string[]; note: string }

export type MenuItem = {
	dishId: string
	name: string
	minutes: number
	ingredients: Ingredient[]
	steps: string[]
	coverImageId: string | null
	selectedBy: string[]
	portions: number
	tags: string[]
	note: string
	tastes?: Record<string, MenuTaste>
}

export type Grocery = Ingredient & {
	id: string
	sources: { dishId: string; name: string; amount: number }[]
	extra: number
	bought: boolean
	prepared?: number
	needsReview: boolean
	removed: boolean
}

export type Submission = { version: number } & (
	| { mode: 'self'; privateNote?: string }
	| { mode: 'partner'; message?: string }
	| { mode: 'together'; message?: string; tasks: { initiator: string; partner: string } }
)

export const meals = pgTable('meals', {
	id: uuid('id').primaryKey().defaultRandom(),
	spaceId: uuid('space_id').notNull().references(() => families.id, { onDelete: 'cascade' }),
	mealDate: date('meal_date').notNull(),
	slot: text('slot', { enum: ['breakfast','lunch','dinner','supper'] }).notNull(),
	serveTime: varchar('serve_time', { length: 5 }).notNull(),
	diners: integer('diners').notNull().default(2),
	shared: boolean('shared').notNull().default(false),
	message: varchar('message', { length: 100 }).notNull().default(''),
	items: jsonb('items').$type<MenuItem[]>().notNull().default([]),
	groceries: jsonb('groceries').$type<Grocery[]>().notNull().default([]),
	version: integer('version').notNull().default(1),
	status: text('status', { enum: ['draft','pending','accepted','completed','withdrawn','declined'] }).notNull().default('draft'),
	initiatorId: text('initiator_id'),
	partnerId: text('partner_id'),
	submission: jsonb('submission').$type<Submission>(),
	proposedTime: varchar('proposed_time', { length: 5 }),
	submittedAt: timestamp('submitted_at', { withTimezone: true }),
	...timestamps
}, t => [
	foreignKey({ columns: [t.spaceId, t.initiatorId], foreignColumns: [familyMembers.familyId, familyMembers.userId] }),
	foreignKey({ columns: [t.spaceId, t.partnerId], foreignColumns: [familyMembers.familyId, familyMembers.userId] }),
	unique('meal_space_id').on(t.spaceId, t.id),
	check('meals_shared_dinner', sql`NOT ${t.shared} OR (${t.slot}='dinner' AND ${t.status}='draft')`),
	index('menus_by_date').on(t.spaceId, t.mealDate.desc(), t.id),
	uniqueIndex('one_draft_per_meal').on(t.spaceId, t.mealDate, t.slot).where(sql`${t.status} = 'draft'`),
	index('orders_by_space').on(t.spaceId, t.submittedAt.desc(), t.id).where(sql`${t.status} <> 'draft'`)
])

export type Meal = typeof meals.$inferSelect

export const mealCovers = pgTable('meal_covers', {
	spaceId: uuid('space_id').notNull(),
	mealId: uuid('meal_id').notNull(),
	imageId: uuid('image_id').notNull()
}, t => [
	primaryKey({ columns: [t.mealId,t.imageId] }),
	foreignKey({ columns: [t.spaceId,t.mealId], foreignColumns: [meals.spaceId,meals.id] }).onDelete('cascade'),
	foreignKey({ columns: [t.spaceId,t.imageId], foreignColumns: [images.spaceId,images.id] }).onDelete('restrict'),
	index('meal_covers_image').on(t.imageId)
])

export const recordLabels = pgTable('record_labels', {
	id: uuid('id').primaryKey().defaultRandom(),
	spaceId: uuid('space_id').notNull().references(() => families.id, { onDelete: 'cascade' }),
	kind: text('kind', { enum: ['tag', 'place'] }).notNull(),
	name: varchar('name', { length: 80 }).notNull()
}, t => [unique().on(t.spaceId,t.kind,t.name)])

export type RecordedDish = Pick<MenuItem, 'dishId' | 'name' | 'portions' | 'coverImageId'>

export const records = pgTable('records', {
	id: uuid('id').primaryKey().defaultRandom(),
	spaceId: uuid('space_id').notNull().references(() => families.id, { onDelete: 'cascade' }),
	authorId: text('author_id').notNull(),
	clientId: uuid('client_id').notNull(),
	orderId: uuid('order_id'),
	menuSnapshot: jsonb('menu_snapshot').$type<RecordedDish[]>(),
	anniversaryDate: date('anniversary_date'),
	occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
	location: varchar('location', { length: 80 }),
	tags: jsonb('tags').$type<string[]>().notNull().default([]),
	draft: boolean('draft').notNull().default(false),
	version: integer('version').notNull().default(1),
	...timestamps
}, t => [
	unique().on(t.spaceId, t.id), unique().on(t.spaceId, t.authorId, t.clientId),
	foreignKey({ columns: [t.spaceId,t.authorId], foreignColumns: [familyMembers.familyId,familyMembers.userId] }),
	foreignKey({ columns: [t.spaceId,t.orderId], foreignColumns: [meals.spaceId,meals.id] }),
	uniqueIndex('record_anniversary').on(t.spaceId,t.anniversaryDate).where(sql`${t.anniversaryDate} IS NOT NULL`),
	index('records_timeline').on(t.spaceId,t.draft,t.occurredAt.desc(),t.id),
	index('records_orders').on(t.spaceId,t.orderId).where(sql`${t.orderId} IS NOT NULL`)
])

export const recordViews = pgTable('record_views', {
	recordId: uuid('record_id').notNull().references(() => records.id, { onDelete: 'cascade' }),
	userId: text('user_id').notNull().references(() => users.id),
	body: varchar('body', { length: 2000 }).notNull().default(''),
	...timestamps
}, t => [primaryKey({ columns: [t.recordId, t.userId] })])

export const recordPhotos = pgTable('record_photos', {
	spaceId: uuid('space_id').notNull(),
	recordId: uuid('record_id').notNull(),
	userId: text('user_id').notNull(),
	imageId: uuid('image_id').notNull(),
	position: integer('position').notNull()
}, t => [
	primaryKey({ columns: [t.recordId,t.imageId] }),
	unique().on(t.recordId,t.userId,t.position),
	foreignKey({ columns: [t.spaceId,t.recordId], foreignColumns: [records.spaceId,records.id] }).onDelete('cascade'),
	foreignKey({ columns: [t.recordId,t.userId], foreignColumns: [recordViews.recordId,recordViews.userId] }).onDelete('cascade'),
	foreignKey({ columns: [t.spaceId,t.imageId], foreignColumns: [images.spaceId,images.id] }).onDelete('restrict'),
	index('record_photos_image').on(t.imageId)
])

export const recordReplies = pgTable('record_replies', {
	id: uuid('id').primaryKey().defaultRandom(),
	recordId: uuid('record_id').notNull().references(() => records.id, { onDelete: 'cascade' }),
	userId: text('user_id').notNull().references(() => users.id),
	clientId: uuid('client_id').notNull(),
	body: varchar('body', { length: 500 }).notNull(),
	createdAt: timestamps.createdAt
}, t => [
	unique().on(t.recordId,t.userId,t.clientId),
	index('replies_by_record').on(t.recordId,t.createdAt,t.id)
])

export const recordMarks = pgTable('record_marks', {
	recordId: uuid('record_id').notNull().references(() => records.id, { onDelete: 'cascade' }),
	userId: text('user_id').notNull().references(() => users.id),
	liked: boolean('liked').notNull().default(false),
	favorite: boolean('favorite').notNull().default(false)
}, t => [primaryKey({ columns: [t.recordId,t.userId] })])
