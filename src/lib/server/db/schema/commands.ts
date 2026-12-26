import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { household, user } from './household';

// Claimed before the handler and kept with its result, so a command sent twice is applied once (docs/dev/03 §3.3); ids only, pruned after 90 days (`RECEIPT_RETENTION_MS`).
export const commandReceipt = sqliteTable('command_receipt', {
	id: text('id').primaryKey(),
	householdId: text('household_id')
		.notNull()
		.references(() => household.id, { onDelete: 'cascade' }),
	memberId: text('member_id')
		.notNull()
		.references(() => user.id, { onDelete: 'cascade' }),
	type: text('type').notNull(),
	status: text('status').$type<'pending' | 'applied'>().notNull(),
	/** The handler's result as JSON, once applied. */
	result: text('result'),
	claimedAt: integer('claimed_at').notNull(),
	completedAt: integer('completed_at')
});

// One applied change set and what takes it back (docs/dev/03 §3.3); pruned after 24 hours (`CHANGE_SET_RETENTION_MS`).
export const changeSet = sqliteTable('change_set', {
	id: text('id').primaryKey(),
	householdId: text('household_id')
		.notNull()
		.references(() => household.id, { onDelete: 'cascade' }),
	memberId: text('member_id')
		.notNull()
		.references(() => user.id, { onDelete: 'cascade' }),
	createdAt: integer('created_at').notNull(),
	inverse: text('inverse').notNull(),
	undoneAt: integer('undone_at'),
	/** The moment written inside the set, `{ entryId, digest, contactId }` as JSON; null for none. */
	moment: text('moment')
});

// A change an MCP client proposed and has yet to confirm (docs/dev/03 §3.3): what each key writes and expects, for 10 minutes; once confirmed, its answer for a repeat, pruned with the change sets.
export const changeProposal = sqliteTable('change_proposal', {
	id: text('id').primaryKey(),
	householdId: text('household_id')
		.notNull()
		.references(() => household.id, { onDelete: 'cascade' }),
	memberId: text('member_id')
		.notNull()
		.references(() => user.id, { onDelete: 'cascade' }),
	createdAt: integer('created_at').notNull(),
	expiresAt: integer('expires_at').notNull(),
	/** The changes as the client sent them, proposed again when a value changed meanwhile. */
	changes: text('changes').notNull(),
	/** By key: the command or moment, the value it expects, the person it adds, whether on record. */
	items: text('items').notNull(),
	/** The answer of the first confirmation, as JSON. */
	result: text('result')
});
