import { index, integer, primaryKey, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';
import { monthDayOf, now, type Visibility } from './columns';
import { household, user } from './household';
import { contact } from './people';
import type { WhenKind } from '../../../when/when';

// Visibility by the child-record rule (docs/dev/02 §2.20); `contact_id` is the anchor, others in `journal_subject`; one entry per (people, author, day, visibility), the people as sorted `subject_key`.
export const journalEntry = sqliteTable(
	'journal_entry',
	{
		id: text('id').primaryKey(),
		contactId: text('contact_id')
			.notNull()
			.references(() => contact.id, { onDelete: 'cascade' }),
		createdBy: text('created_by')
			.notNull()
			.references(() => user.id),
		visibility: text('visibility').$type<Visibility>().notNull().default('shared'),
		entryDate: text('entry_date').notNull(),
		subjectKey: text('subject_key').notNull(),
		entryMonthDay: monthDayOf('entry_month_day', 'entry_date'),
		title: text('title'),
		body: text('body').notNull(),
		createdAt: integer('created_at').notNull().default(now),
		updatedAt: integer('updated_at').notNull().default(now)
	},
	(t) => [
		// In the story's order, so a page of it is read rather than sorted (docs/dev/02 §2.23).
		index('journal_contact_day_idx').on(t.contactId, t.entryDate, t.createdAt),
		index('journal_updated_idx').on(t.updatedAt),
		// The entries of a day and month in every year, for *On this day* (docs/dev/02 §2.12.1).
		index('journal_month_day_idx').on(t.entryMonthDay),
		unique('journal_day_slot').on(t.subjectKey, t.createdBy, t.entryDate, t.visibility)
	]
);

// The further people a journal entry is about, beside its anchor (docs/dev/02 §2.20.3, docs/dev/03).
export const journalSubject = sqliteTable(
	'journal_subject',
	{
		journalEntryId: text('journal_entry_id')
			.notNull()
			.references(() => journalEntry.id, { onDelete: 'cascade' }),
		contactId: text('contact_id')
			.notNull()
			.references(() => contact.id, { onDelete: 'cascade' })
	},
	(t) => [
		primaryKey({ columns: [t.journalEntryId, t.contactId] }),
		index('journal_subject_contact_idx').on(t.contactId)
	]
);

// The household's `#word` tags (docs/dev/02 §2.20.2): `key` folds case and composition, `name` keeps the first spelling; colour comes from the key; swept once no entry carries it.
export const entryTag = sqliteTable(
	'entry_tag',
	{
		id: text('id').primaryKey(),
		householdId: text('household_id')
			.notNull()
			.references(() => household.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		key: text('key').notNull(),
		createdAt: integer('created_at').notNull().default(now)
	},
	(t) => [unique('entry_tag_household_key').on(t.householdId, t.key)]
);

// Which tags an entry carries; rebuilt from the body on each save, gone with either side.
export const journalEntryTag = sqliteTable(
	'journal_entry_tag',
	{
		journalEntryId: text('journal_entry_id')
			.notNull()
			.references(() => journalEntry.id, { onDelete: 'cascade' }),
		entryTagId: text('entry_tag_id')
			.notNull()
			.references(() => entryTag.id, { onDelete: 'cascade' })
	},
	(t) => [
		primaryKey({ columns: [t.journalEntryId, t.entryTagId] }),
		index('journal_entry_tag_tag_idx').on(t.entryTagId)
	]
);

// Denormalised for the reverse "Mentioned in" lookup (docs/dev/02 §2.20.1); rebuilt on each save, cascading with entry or contact; self-references are not stored.
export const journalMention = sqliteTable(
	'journal_mention',
	{
		journalEntryId: text('journal_entry_id')
			.notNull()
			.references(() => journalEntry.id, { onDelete: 'cascade' }),
		contactId: text('contact_id')
			.notNull()
			.references(() => contact.id, { onDelete: 'cascade' })
	},
	(t) => [
		primaryKey({ columns: [t.journalEntryId, t.contactId] }),
		index('journal_mention_contact_idx').on(t.contactId)
	]
);

export const interaction = sqliteTable(
	'interaction',
	{
		id: text('id').primaryKey(),
		contactId: text('contact_id')
			.notNull()
			.references(() => contact.id, { onDelete: 'cascade' }),
		createdBy: text('created_by')
			.notNull()
			.references(() => user.id),
		visibility: text('visibility').$type<Visibility>().notNull().default('shared'),
		kind: text('kind').$type<'met' | 'call' | 'video' | 'message' | 'letter' | 'other'>().notNull(),
		title: text('title'),
		description: text('description'),
		happenedAt: text('happened_at').notNull(),
		happenedMonthDay: monthDayOf('happened_month_day', 'happened_at'),
		createdAt: integer('created_at').notNull().default(now),
		updatedAt: integer('updated_at').notNull().default(now)
	},
	(t) => [
		// A person's touchpoints in story order, and the day of their last one (docs/dev/04 §4.8).
		index('interaction_contact_happened_idx').on(t.contactId, t.happenedAt, t.createdAt),
		// The newest touchpoints first, for the Home stream.
		index('interaction_created_idx').on(t.createdAt),
		// The touchpoints of a day and month in every year, for *On this day* (docs/dev/02 §2.12.1).
		index('interaction_month_day_idx').on(t.happenedMonthDay)
	]
);

export const interactionParticipant = sqliteTable(
	'interaction_participant',
	{
		interactionId: text('interaction_id')
			.notNull()
			.references(() => interaction.id, { onDelete: 'cascade' }),
		contactId: text('contact_id')
			.notNull()
			.references(() => contact.id, { onDelete: 'cascade' })
	},
	(t) => [
		primaryKey({ columns: [t.interactionId, t.contactId] }),
		index('interaction_participant_contact_idx').on(t.contactId)
	]
);

// One idea for several people (docs/dev/02 §2.25.11, ADR-134); each person keeps their own `gift`.
export const giftGroup = sqliteTable('gift_group', {
	id: text('id').primaryKey(),
	householdId: text('household_id')
		.notNull()
		.references(() => household.id, { onDelete: 'cascade' }),
	createdBy: text('created_by')
		.notNull()
		.references(() => user.id),
	title: text('title').notNull(),
	note: text('note'),
	url: text('url'),
	// The shared when as noted (`src/lib/when`); each gift stores what it came to for its person.
	whenKind: text('when_kind').$type<WhenKind>(),
	whenOn: text('when_on'),
	whenAge: integer('when_age'),
	occasion: text('occasion'),
	visibility: text('visibility').$type<Visibility>().notNull().default('shared'),
	hiddenFromRecipients: integer('hidden_from_recipients').notNull().default(0),
	createdAt: integer('created_at').notNull().default(now),
	updatedAt: integer('updated_at').notNull().default(now)
});

// Presents bought ahead for nobody yet (docs/dev/02 §2.25.17): a box of `count` alike; free = count − gifts naming it, derived on read.
export const giftStockItem = sqliteTable('gift_stock_item', {
	id: text('id').primaryKey(),
	householdId: text('household_id')
		.notNull()
		.references(() => household.id, { onDelete: 'cascade' }),
	createdBy: text('created_by')
		.notNull()
		.references(() => user.id),
	visibility: text('visibility').$type<Visibility>().notNull().default('shared'),
	title: text('title').notNull(),
	note: text('note'),
	url: text('url'),
	// Per piece, in whole units of `GIFT_CURRENCY` as on a gift (§2.25.16).
	value: integer('value'),
	// 1–99, never below the gifts that name it.
	count: integer('count').notNull(),
	// The ages printed on the box (*6+*); both 1–150, `age_to` ≥ `age_from`.
	ageFrom: integer('age_from'),
	ageTo: integer('age_to'),
	// ISO YYYY-MM-DD, not after the day it was noted.
	boughtOn: text('bought_on'),
	// The shop or site, free text.
	boughtAt: text('bought_at'),
	// Where it is kept, offered from the same places as `gift.stored_at`.
	storedAt: text('stored_at'),
	// The product code as checked digits (EAN-13 or EAN-8); not unique.
	ean: text('ean'),
	// What the article is, at most 600 characters; the `note` is the household's own.
	description: text('description'),
	createdAt: integer('created_at').notNull().default(now),
	updatedAt: integer('updated_at').notNull().default(now)
});

// An idea and the gift it became are one row (docs/dev/02 §2.25); private ⇒ only the author, and `hidden_from_recipient` keeps a shared one from its member.
export const gift = sqliteTable(
	'gift',
	{
		id: text('id').primaryKey(),
		contactId: text('contact_id')
			.notNull()
			.references(() => contact.id, { onDelete: 'cascade' }),
		createdBy: text('created_by')
			.notNull()
			.references(() => user.id),
		visibility: text('visibility').$type<Visibility>().notNull().default('shared'),
		// A surprise: shared, but never shown to the member whose own person it is for.
		hiddenFromRecipient: integer('hidden_from_recipient').notNull().default(0),
		state: text('state').$type<'idea' | 'bought' | 'given' | 'received'>().notNull(),
		title: text('title').notNull(),
		note: text('note'),
		url: text('url'),
		// ISO YYYY-MM-DD; null while an idea.
		givenOn: text('given_on'),
		// A preset key (`birthday`, `christmas`, `anniversary`) or free text.
		occasion: text('occasion'),
		// When an idea is meant for (`src/lib/when`); all null for *now*.
		whenKind: text('when_kind').$type<WhenKind>(),
		whenOn: text('when_on'),
		whenAge: integer('when_age'),
		// The day somebody last answered whether a passed or *later* idea still stands.
		whenCheckedOn: text('when_checked_on'),
		// The idea it was noted with for several people (ADR-134); null for one noted alone.
		groupId: text('group_id').references(() => giftGroup.id),
		// Who gives it (ADR-140): a person, the household, or neither for *us*; no cascade, a deleted giver leaves `giver_left_name`.
		giverContactId: text('giver_contact_id').references(() => contact.id),
		giverIsHousehold: integer('giver_is_household').notNull().default(0),
		// The giver's name, kept when their record is deleted; written by that delete alone.
		giverLeftName: text('giver_left_name'),
		// Where a bought gift waits to be handed over (*Estrich, Box 3*); cleared with *Not bought yet*.
		storedAt: text('stored_at'),
		// What it was worth, in whole units of the instance's `GIFT_CURRENCY`; never converted (§2.25.16).
		value: integer('value'),
		// The stock item it was taken from (§2.25.17); no ON DELETE, unlinked before the item goes.
		stockItemId: text('stock_item_id').references(() => giftStockItem.id),
		createdAt: integer('created_at').notNull().default(now),
		updatedAt: integer('updated_at').notNull().default(now)
	},
	(t) => [
		// A person's gifts by state, and their given and received ones in story order.
		index('gift_contact_state_given_idx').on(t.contactId, t.state, t.givenOn),
		index('gift_group_idx').on(t.groupId),
		// The pieces of a stock item, for its derived counts.
		index('gift_stock_item_idx').on(t.stockItemId),
		// What one person gives, by state (the *Schenkt* tab).
		index('gift_giver_idx').on(t.giverContactId, t.state)
	]
);

// The givers beside the first (docs/dev/02 §2.25.12), in the order named; a deleted giver lets go and keeps `left_name`.
export const giftCoGiver = sqliteTable(
	'gift_co_giver',
	{
		giftId: text('gift_id')
			.notNull()
			.references(() => gift.id, { onDelete: 'cascade' }),
		position: integer('position').notNull(),
		contactId: text('contact_id').references(() => contact.id),
		leftName: text('left_name')
	},
	(t) => [
		primaryKey({ columns: [t.giftId, t.position] }),
		// What one person gives together with others (the *Schenkt* tab).
		index('gift_co_giver_contact_idx').on(t.contactId)
	]
);

// Open until ticked, then `done_at`, `done_on` and `done_by` (docs/dev/02 §2.26); private ⇒ only the author.
export const todo = sqliteTable(
	'todo',
	{
		id: text('id').primaryKey(),
		contactId: text('contact_id')
			.notNull()
			.references(() => contact.id, { onDelete: 'cascade' }),
		createdBy: text('created_by')
			.notNull()
			.references(() => user.id),
		visibility: text('visibility').$type<Visibility>().notNull().default('shared'),
		title: text('title').notNull(),
		// ISO YYYY-MM-DD; null for no day.
		dueOn: text('due_on'),
		doneAt: integer('done_at'),
		// ISO YYYY-MM-DD, the household's day it was ticked; its place in the story (§2.23).
		doneOn: text('done_on'),
		doneBy: text('done_by').references(() => user.id),
		createdAt: integer('created_at').notNull().default(now),
		updatedAt: integer('updated_at').notNull().default(now)
	},
	(t) => [
		// A person's open to-dos, and (slice 2) the household's by day.
		index('todo_contact_done_idx').on(t.contactId, t.doneAt),
		index('todo_done_due_idx').on(t.doneAt, t.dueOn),
		// A person's story pages through the done ones by (doneOn, doneAt).
		index('todo_contact_done_on_idx').on(t.contactId, t.doneOn, t.doneAt)
	]
);

// An outing idea (docs/dev/02 §2.27), *booked* once dated, then done; visibility as a gift's, a shared one may be kept from its member.
export const activityIdea = sqliteTable(
	'activity_idea',
	{
		id: text('id').primaryKey(),
		contactId: text('contact_id')
			.notNull()
			.references(() => contact.id, { onDelete: 'cascade' }),
		createdBy: text('created_by')
			.notNull()
			.references(() => user.id),
		visibility: text('visibility').$type<Visibility>().notNull().default('shared'),
		// Shared, but never shown to the member whose own person it is for.
		hiddenFromPerson: integer('hidden_from_person').notNull().default(0),
		title: text('title').notNull(),
		note: text('note'),
		url: text('url'),
		// When it is meant for (`src/lib/when`); all null for *some time*.
		whenKind: text('when_kind').$type<WhenKind>(),
		whenOn: text('when_on'),
		whenAge: integer('when_age'),
		bookedAt: integer('booked_at'),
		bookedBy: text('booked_by').references(() => user.id),
		doneAt: integer('done_at'),
		// ISO YYYY-MM-DD, the household's day it was ticked.
		doneOn: text('done_on'),
		doneBy: text('done_by').references(() => user.id),
		// The moment written about it, once there is one.
		momentId: text('moment_id').references(() => journalEntry.id, { onDelete: 'set null' }),
		createdAt: integer('created_at').notNull().default(now),
		updatedAt: integer('updated_at').notNull().default(now)
	},
	(t) => [
		// A person's open and done ideas, and the household's by when.
		index('activity_idea_contact_done_idx').on(t.contactId, t.doneAt),
		index('activity_idea_done_when_idx').on(t.doneAt, t.whenOn)
	]
);
