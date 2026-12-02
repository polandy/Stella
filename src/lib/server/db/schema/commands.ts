import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { household, user } from './household';

// Claimed before the handler and kept with its result, so a command sent twice is applied once (docs/dev/03 §3.3); ids only, kept for good so a device offline for months cannot repeat one.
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
