import { integer, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';
import type { Relation } from '../../../suggestions/types';
import { now } from './columns';
import { household, user } from './household';

/** Declined claims (docs/dev/04 ADR-117), keyed by the claim, never the rule, so the answer holds when another rule reaches the pair; household-wide, it only limits what Stella offers, and deleting the row brings it back. */
export const suggestionDismissal = sqliteTable(
	'suggestion_dismissal',
	{
		id: text('id').primaryKey(),
		householdId: text('household_id')
			.notNull()
			.references(() => household.id, { onDelete: 'cascade' }),
		/** A relationship claim's relation, `last_name` for a declined surname, or `same_address` for a *Not the same* (docs/dev/03 §3.9). */
		relation: text('relation').$type<Relation | 'last_name' | 'same_address'>().notNull(),
		/** The two contact ids sorted and space-separated, so either end names the row; for `last_name` the id and folded surname, for `same_address` the ids comma-joined and the folded line. */
		pairKey: text('pair_key').notNull(),
		dismissedBy: text('dismissed_by')
			.notNull()
			.references(() => user.id),
		dismissedAt: integer('dismissed_at').notNull().default(now)
	},
	(t) => [unique('suggestion_dismissal_claim').on(t.householdId, t.relation, t.pairKey)]
);
