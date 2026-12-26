import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { activityEntry, type ActivityOf } from '../domain/activity/activity';
import type { ArchiveRepository, HouseholdSnapshot, TableRows } from '../domain/archive/archive';
import type * as schema from './schema';
import { activityLog } from './schema';

// Drizzle adapter for the ArchiveRepository port. The one read not through `access/`: an export takes the household's data out, every member's private rows included (docs/dev/04 §4.9), authorised by the admin check at the edge; raw SQL keeps the columns as stored, with the household id bound, never interpolated.

/** A table the export covers, and the SQL that narrows it to one household. */
interface Scoped {
	table: string;
	/** A WHERE clause over `t`, with `?` bound to the household id. */
	where: string;
}

/** Rows belonging to contacts of the household. */
const viaContact = (column = 'contact_id') =>
	`t.${column} IN (SELECT id FROM contact WHERE household_id = ?)`;

/** Every exported table, parents before the rows that point at them so a restore can replay; held against the schema and the restore plan by their tests. */
export const EXPORTED_TABLES: readonly Scoped[] = [
	{ table: 'household', where: 't.id = ?' },
	{ table: 'user', where: 't.household_id = ?' },
	{ table: 'relationship_type', where: 't.household_id = ?' },
	{ table: 'contact', where: 't.household_id = ?' },
	{ table: 'contact_field', where: viaContact() },
	{ table: 'home', where: 't.household_id = ?' },
	{ table: 'home_member', where: viaContact() },
	{ table: 'relationship', where: 't.household_id = ?' },
	{ table: 'note', where: viaContact() },
	{
		table: 'note_mention',
		where: `t.note_id IN (SELECT n.id FROM note n JOIN contact c ON c.id = n.contact_id WHERE c.household_id = ?)`
	},
	{ table: 'journal_entry', where: viaContact() },
	{
		table: 'journal_subject',
		where: `t.journal_entry_id IN (SELECT j.id FROM journal_entry j JOIN contact c ON c.id = j.contact_id WHERE c.household_id = ?)`
	},
	{
		table: 'journal_mention',
		where: `t.journal_entry_id IN (SELECT j.id FROM journal_entry j JOIN contact c ON c.id = j.contact_id WHERE c.household_id = ?)`
	},
	// References to Immich photos; the photos themselves stay in Immich (docs/dev/04 ADR-132).
	{
		table: 'journal_immich_photo',
		where: `t.journal_entry_id IN (SELECT j.id FROM journal_entry j JOIN contact c ON c.id = j.contact_id WHERE c.household_id = ?)`
	},
	{ table: 'interaction', where: viaContact() },
	{
		table: 'interaction_participant',
		where: `t.interaction_id IN (SELECT i.id FROM interaction i JOIN contact c ON c.id = i.contact_id WHERE c.household_id = ?)`
	},
	{ table: 'important_date', where: viaContact() },
	// One idea for several people, before the gifts that point at it (docs/dev/02 §2.25.11).
	{ table: 'gift_group', where: 't.household_id = ?' },
	// Presents bought ahead, before the gifts taken from them (docs/dev/02 §2.25.17).
	{ table: 'gift_stock_item', where: 't.household_id = ?' },
	// Ideas, given and received gifts (docs/dev/02 §2.25).
	{ table: 'gift', where: viaContact() },
	// The givers beside a gift's first (docs/dev/02 §2.25.12).
	{
		table: 'gift_co_giver',
		where: `t.gift_id IN (SELECT g.id FROM gift g JOIN contact c ON c.id = g.contact_id WHERE c.household_id = ?)`
	},
	// Who was put on or taken off the Christmas list by hand (docs/dev/02 §2.25.18).
	{ table: 'gift_occasion_person', where: 't.household_id = ?' },
	// What the household still owes a person, open or ticked (docs/dev/02 §2.26).
	{ table: 'todo', where: viaContact() },
	// What the household wants to do with a person, open, booked or done (docs/dev/02 §2.27).
	{ table: 'activity_idea', where: viaContact() },
	{ table: 'photo', where: 't.household_id = ?' },
	{ table: 'tag', where: 't.household_id = ?' },
	{ table: 'contact_tag', where: viaContact() },
	// Which Immich person a contact is; the photos themselves stay in Immich (docs/dev/02 §2.24.5).
	{ table: 'immich_link', where: viaContact() },
	// The Immich faces a member said a contact is not; left out, a restore would propose them again.
	{ table: 'immich_ignore', where: viaContact() },
	// The Immich faces ignored under *New from Immich*; left out, a restore would offer them again.
	{ table: 'immich_name_ignore', where: 't.household_id = ?' },
	// Which card of another book is whom, and which were skipped (docs/dev/02 §2.16); left out, the next import would ask about every card again.
	{ table: 'contact_source_link', where: 't.household_id = ?' },
	{ table: 'circle', where: 't.household_id = ?' },
	{
		table: 'circle_membership',
		where: `t.circle_id IN (SELECT id FROM circle WHERE household_id = ?)`
	},
	{ table: 'activity_log', where: 't.household_id = ?' },
	// The declined claims; left out, a restore would re-offer every suggestion already said no to (docs/dev/04 ADR-117).
	{ table: 'suggestion_dismissal', where: 't.household_id = ?' },
	// Applied commands; left out, a phone holding unsent items could send them twice to a restored household (docs/dev/03 §3.3).
	{ table: 'command_receipt', where: 't.household_id = ?' }
];

/** Tables an export deliberately leaves out, and why, as data so the completeness test can name them. */
export const EXCLUDED_TABLES: Readonly<Record<string, string>> = {
	change_proposal:
		'a change an MCP client has yet to confirm, gone after 10 minutes, or 24 hours once confirmed; of no use in a backup',
	change_set: 'the undo of an applied change set, deleted after 24 hours and of no use in a backup',
	session: 'live logins; a restored archive should not resurrect somebody’s browser session',
	invitation:
		'a pending invite is a live token, not household memory — and its hash has no business in a file that gets copied around',
	identity: 'the link to the identity provider, which belongs to that provider and not to us',
	api_token:
		'a live credential, like a session: a restored archive must not hand a script its way back in',
	nextcloud_sync:
		'where the last sync of the linked Nextcloud book stopped; a restored household reads the book afresh',
	nextcloud_card:
		'a copy of the linked Nextcloud book, which stays the place those cards live; the next sync reads them again',
	nextcloud_conflict:
		'what a sync asked about, which the next sync asks again from the book itself',
	entry_tag:
		'the tags on journal entries are read from their text, which the archive carries; a restore reads them again',
	journal_entry_tag:
		'which entry carries which tag, read again from the text like the tags themselves'
};

/** Columns that never leave the server, whatever table they are on. */
const SECRET_COLUMNS: Readonly<Record<string, readonly string[]>> = {
	user: ['password_hash', 'totp_secret']
};

function stripSecrets(table: string, rows: TableRows): TableRows {
	const secrets = SECRET_COLUMNS[table];
	if (!secrets) return rows;
	return rows.map((row) => {
		const copy = { ...row };
		for (const column of secrets) delete copy[column];
		return copy;
	});
}

export function createDrizzleArchiveRepository(
	db: BunSQLiteDatabase<typeof schema>,
	sqlite: import('bun:sqlite').Database
): ArchiveRepository {
	return {
		async readHousehold(householdId: string): Promise<HouseholdSnapshot> {
			const tables: Record<string, TableRows> = {};
			for (const { table, where } of EXPORTED_TABLES) {
				const rows = sqlite
					.query(`SELECT t.* FROM "${table}" t WHERE ${where}`)
					.all(householdId) as TableRows;
				tables[table] = stripSecrets(table, rows);
			}

			const householdName = (tables.household[0]?.name as string | undefined) ?? 'household';

			// Every rendition of every photo: a backup must bring thumbnails and group views back without the image pipeline.
			const paths = new Set<string>();
			for (const row of tables.photo) {
				for (const key of ['file_path', 'thumb_path', 'view_path']) {
					const value = row[key];
					if (typeof value === 'string' && value.length > 0) paths.add(value);
				}
			}

			return { householdName, tables, mediaPaths: [...paths] };
		},

		async recordExport(entry: ActivityOf<'archive.exported'>): Promise<void> {
			db.insert(activityLog).values(activityEntry(entry)).run();
		}
	};
}
