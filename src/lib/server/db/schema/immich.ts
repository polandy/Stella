import { integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { household, user } from './household';
import { contact } from './people';

/* The household's Immich library: links and turned-down faces (docs/dev/03 §3.3). */

// Which Immich person a contact is (docs/dev/02 §2.24.2): one each way, following the contact's visibility, deleted with it and carried through a merge.
export const immichLink = sqliteTable(
	'immich_link',
	{
		contactId: text('contact_id')
			.primaryKey()
			.references(() => contact.id, { onDelete: 'cascade' }),
		/** Immich's id for the person (a UUID). Not a foreign key: it lives in another program. */
		immichPersonId: text('immich_person_id').notNull(),
		linkedBy: text('linked_by')
			.notNull()
			.references(() => user.id),
		linkedAt: integer('linked_at').notNull()
	},
	// One Immich person is one contact (docs/dev/04 ADR-096); the index, not a read, holds it when two members link one face at once.
	(t) => [uniqueIndex('immich_link_person_unique').on(t.immichPersonId)]
);

// A *Find your people* proposal turned down (docs/dev/02 §2.24.7): seen by whoever sees the contact, kept with who and when so anyone may take it back; deleted with the contact, carried through a merge.
export const immichIgnore = sqliteTable(
	'immich_ignore',
	{
		contactId: text('contact_id')
			.notNull()
			.references(() => contact.id, { onDelete: 'cascade' }),
		/** Immich's id for the person (a UUID). Not a foreign key: it lives in another program. */
		immichPersonId: text('immich_person_id').notNull(),
		ignoredBy: text('ignored_by')
			.notNull()
			.references(() => user.id),
		ignoredAt: integer('ignored_at').notNull()
	},
	(t) => [primaryKey({ columns: [t.contactId, t.immichPersonId] })]
);

// A *New from Immich* face said to be nobody (docs/dev/02 §2.24.7): no contact, so the household's; every member sees it and may take it back.
export const immichNameIgnore = sqliteTable(
	'immich_name_ignore',
	{
		householdId: text('household_id')
			.notNull()
			.references(() => household.id, { onDelete: 'cascade' }),
		/** Immich's id for the person (a UUID). Not a foreign key: it lives in another program. */
		immichPersonId: text('immich_person_id').notNull(),
		ignoredBy: text('ignored_by')
			.notNull()
			.references(() => user.id),
		ignoredAt: integer('ignored_at').notNull()
	},
	(t) => [primaryKey({ columns: [t.householdId, t.immichPersonId] })]
);
