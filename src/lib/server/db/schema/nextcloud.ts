import {
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
	uniqueIndex
} from 'drizzle-orm/sqlite-core';
import type { NextcloudSource } from '../../../import-match/card';
import type { SyncConflictKind } from '../../domain/nextcloud/sync-plan';
import { household } from './household';
import { contact } from './people';

/* The household's linked Nextcloud address book (docs/dev/02 §2.16.3, docs/dev/03 §3.3). */

/** The server's sync token, so the next sync asks only for changes; lost or expired, the whole book is read again. */
export const nextcloudSync = sqliteTable(
	'nextcloud_sync',
	{
		householdId: text('household_id')
			.notNull()
			.references(() => household.id, { onDelete: 'cascade' }),
		source: text('source').$type<NextcloudSource>().notNull(),
		syncToken: text('sync_token'),
		syncedAt: integer('synced_at').notNull()
	},
	(t) => [primaryKey({ columns: [t.householdId, t.source] })]
);

/** Each card as last seen: the base a change is compared with, and the text a write-out starts from so what Stella does not keep stays; linking lives in `contact_source_link`. */
export const nextcloudCard = sqliteTable(
	'nextcloud_card',
	{
		householdId: text('household_id')
			.notNull()
			.references(() => household.id, { onDelete: 'cascade' }),
		source: text('source').$type<NextcloudSource>().notNull(),
		/** The card's path in the book, which a write goes to. */
		href: text('href').notNull(),
		/** The card's key, as `readContactCards` gives it: `contact_source_link.external_uid`. */
		uid: text('uid').notNull(),
		etag: text('etag').notNull(),
		vcard: text('vcard').notNull(),
		/** The linked person's facts when last in step with this card; a different hash is a Stella change to write out, null writes at the next sync. */
		stellaHash: text('stella_hash')
	},
	(t) => [
		primaryKey({ columns: [t.householdId, t.source, t.href] }),
		uniqueIndex('nextcloud_card_uid_unique').on(t.householdId, t.source, t.uid)
	]
);

/** A card fact differing from Stella's (docs/dev/02 §2.16.3), under *Data quality*; Stella's stays and nothing is written out until answered; one per person and fact, the newer replacing it; follows its person. */
export const nextcloudConflict = sqliteTable(
	'nextcloud_conflict',
	{
		contactId: text('contact_id')
			.notNull()
			.references(() => contact.id, { onDelete: 'cascade' }),
		kind: text('kind').$type<SyncConflictKind>().notNull(),
		householdId: text('household_id')
			.notNull()
			.references(() => household.id, { onDelete: 'cascade' }),
		source: text('source').$type<NextcloudSource>().notNull(),
		/** Stella's and the card's side as JSON: a name, a `PartialDate`, or nothing for a photo. */
		stellaValue: text('stella_value').notNull(),
		cardValue: text('card_value').notNull(),
		foundAt: integer('found_at').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.contactId, t.kind] }),
		index('nextcloud_conflict_household_idx').on(t.householdId)
	]
);
