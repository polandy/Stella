import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { household } from './household';
import { contact } from './people';
import type { ListedOccasion } from '../../domain/gifts/occasion-list';

// Who the household put on an occasion's gift list by hand, or took off it (docs/dev/03 §gift_occasion_person).
export const giftOccasionPerson = sqliteTable(
	'gift_occasion_person',
	{
		householdId: text('household_id')
			.notNull()
			.references(() => household.id, { onDelete: 'cascade' }),
		occasion: text('occasion').$type<ListedOccasion>().notNull(),
		contactId: text('contact_id')
			.notNull()
			.references(() => contact.id, { onDelete: 'cascade' }),
		onList: integer('on_list').notNull(),
		updatedAt: integer('updated_at').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.householdId, t.occasion, t.contactId] }),
		index('gift_occasion_person_household_idx').on(t.householdId, t.occasion),
		check('gift_occasion_person_occasion', sql`${t.occasion} in ('christmas')`),
		check('gift_occasion_person_on_list', sql`${t.onList} in (0, 1)`)
	]
);
