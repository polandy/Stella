import type { SQLQueryBindings } from 'bun:sqlite';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import {
	localizedActivityEntry,
	type ActivityOf,
	type ActivityWording
} from '../domain/activity/activity';
import type { RestoreCounts, RestoreRepository } from '../domain/archive/import';
import {
	ForeignHouseholdError,
	type RestorePlan,
	type RestoreTarget
} from '../domain/archive/restore';
import { EXPORTED_TABLES } from './archive-repository';
import { hashtagsIn } from '../../hashtags/hashtags';
import type { IdGenerator } from '../id';
import { writeEntryTags } from './entry-tags';
import type * as schema from './schema';
import { activityLog } from './schema';

// Drizzle adapter for the RestoreRepository port (docs/dev/02 §2.15), no use-case per record, private rows included (docs/dev/04 §4.9): authorised by the edge's admin check, scoped by the plan's household; table and column names are checked, every value bound, and an unknown name fails the import.

/** The tables a plan may write — the same list the export reads, and nothing else. */
const RESTORABLE_TABLES = new Set(EXPORTED_TABLES.map((t) => t.table));

/** SQLite takes a limited number of bound values per statement; ids are checked in batches. */
const ID_BATCH = 400;

class UnknownTableError extends Error {
	constructor(table: string) {
		super(`"${table}" is not a table an archive may write.`);
		this.name = 'UnknownTableError';
	}
}

class UnknownColumnError extends Error {
	constructor(table: string, column: string) {
		super(`"${table}" has no column "${column}".`);
		this.name = 'UnknownColumnError';
	}
}

type Row = Record<string, unknown>;

/** A foreign key of a table onto one of its own columns. */
interface SelfLink {
	column: string;
	parentColumn: string;
}

/** A self-linked table's rows, each after the batch rows it points at; a row pointing outside waits for nothing, and a cycle is kept last in order, skipped by the insert check. */
function parentsFirst(rows: Row[], selfLinks: SelfLink[]): Row[] {
	if (selfLinks.length === 0) return rows;

	const batchValues = new Map(
		selfLinks.map((link) => [link, new Set(rows.map((row) => row[link.parentColumn]))])
	);
	const placedValues = new Map(selfLinks.map((link) => [link, new Set<unknown>()]));
	const ready = (row: Row): boolean =>
		selfLinks.every((link) => {
			const value = row[link.column];
			if (value === null || value === undefined) return true;
			return placedValues.get(link)!.has(value) || !batchValues.get(link)!.has(value);
		});

	const ordered: Row[] = [];
	let waiting = rows;
	while (waiting.length > 0) {
		const next = new Set(waiting.filter(ready));
		if (next.size === 0) break;
		for (const row of next) {
			ordered.push(row);
			for (const link of selfLinks) placedValues.get(link)!.add(row[link.parentColumn]);
		}
		waiting = waiting.filter((row) => !next.has(row));
	}
	return [...ordered, ...waiting];
}

export function createDrizzleRestoreRepository(
	db: BunSQLiteDatabase<typeof schema>,
	sqlite: import('bun:sqlite').Database,
	wording: ActivityWording,
	ids: IdGenerator
): RestoreRepository {
	const columnsOf = (table: string): Set<string> =>
		new Set(
			(sqlite.query(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((c) => c.name)
		);

	const countOf = (table: string): number =>
		(sqlite.query(`SELECT count(*) AS n FROM "${table}"`).get() as { n: number }).n;

	/** The foreign keys a table has, as the database itself declares them. */
	const linksOf = (table: string): { column: string; parent: string; parentColumn: string }[] =>
		(
			sqlite.query(`PRAGMA foreign_key_list("${table}")`).all() as {
				table: string;
				from: string;
				to: string | null;
			}[]
		).map((fk) => ({ column: fk.from, parent: fk.table, parentColumn: fk.to ?? 'id' }));

	/** Ids this server holds for a *different* household; restoring those would hang the archive off another household, so the import stops. */
	const foreignIds = (table: string, ids: string[], householdId: string): string[] => {
		const found: string[] = [];
		for (let at = 0; at < ids.length; at += ID_BATCH) {
			const batch = ids.slice(at, at + ID_BATCH);
			const rows = sqlite
				.query(
					`SELECT id FROM "${table}" WHERE household_id <> ? AND id IN (${batch.map(() => '?').join(',')})`
				)
				.all(householdId, ...batch) as { id: string }[];
			found.push(...rows.map((row) => row.id));
		}
		return found;
	};

	return {
		async readTarget(
			householdId: string
		): Promise<Omit<RestoreTarget, 'householdId' | 'actorId' | 'locale'>> {
			const members = sqlite
				.query('SELECT id FROM "user" WHERE household_id = ?')
				.all(householdId) as { id: string }[];
			// Both the built-in types (household_id is null) and the household's own.
			const types = sqlite
				.query(
					'SELECT id, symmetric FROM "relationship_type" WHERE household_id IS NULL OR household_id = ?'
				)
				.all(householdId) as { id: string; symmetric: number }[];
			const tags = sqlite
				.query('SELECT id, name FROM "tag" WHERE household_id = ?')
				.all(householdId) as { id: string; name: string }[];
			// Every id, as a person here by that id keeps their own birthday (docs/dev/02 §2.15).
			const people = sqlite
				.query<
					{
						id: string;
						birth_date: string | null;
						birth_date_precision: 'full' | 'month_day' | 'year';
						birth_year_estimate: string | null;
					},
					[]
				>('SELECT id, birth_date, birth_date_precision, birth_year_estimate FROM "contact"')
				.all();
			const dated = Map.groupBy(
				sqlite
					.query<{ id: string; contact_id: string }, []>(
						'SELECT id, contact_id FROM "important_date"'
					)
					.all(),
				(row) => row.contact_id
			);

			return {
				memberIds: members.map((m) => m.id),
				birthdays: new Map(
					people.map((p) => [
						p.id,
						{
							birthDate: p.birth_date,
							birthDatePrecision: p.birth_date_precision,
							birthYearEstimate: p.birth_year_estimate,
							dateIds: (dated.get(p.id) ?? []).map((row) => row.id)
						}
					])
				),
				relationshipTypeIds: types.map((t) => t.id),
				symmetricTypeIds: types.filter((t) => t.symmetric === 1).map((t) => t.id),
				tags
			};
		},

		async applyRestore(
			plan: RestorePlan,
			trail: (counts: RestoreCounts) => ActivityOf<'archive.restored'>
		): Promise<RestoreCounts> {
			const householdId = plan.householdId;

			return sqlite.transaction((): RestoreCounts => {
				const counts: RestoreCounts = {};

				for (const { table, rows } of plan.tables) {
					if (!RESTORABLE_TABLES.has(table)) throw new UnknownTableError(table);
					if (rows.length === 0) continue;

					const known = columnsOf(table);
					const columns = Object.keys(rows[0]);
					for (const column of columns) {
						if (!known.has(column)) throw new UnknownColumnError(table, column);
					}

					// A table keyed by the household (a declined face, an answered card) has no id to clash: written into this household by key.
					if (known.has('household_id') && known.has('id')) {
						const clash = foreignIds(
							table,
							rows.map((row) => String(row.id)),
							householdId
						);
						if (clash.length > 0) throw new ForeignHouseholdError(table, clash[0]);
					}

					// A row goes in only once everything it points at is there, checked just before each insert so a taken journal slot skips its mentions and photos and a nested circle sees parents written earlier.
					const links = linksOf(table).filter((link) => columns.includes(link.column));
					const exists = new Map(
						links.map((link) => [
							link.column,
							sqlite.query(
								`SELECT 1 FROM "${link.parent}" WHERE "${link.parentColumn}" = ? LIMIT 1`
							)
						])
					);
					const isWritable = (row: Row): boolean =>
						links.every((link) => {
							const value = row[link.column];
							if (value === null || value === undefined) return true;
							return exists.get(link.column)!.get(value as SQLQueryBindings) !== null;
						});

					const before = countOf(table);
					// "Or ignore": a row already here by id or a uniqueness rule (a tag's name, a journal day slot) is left as it is.
					const insert = sqlite.query(
						`INSERT OR IGNORE INTO "${table}" (${columns.map((c) => `"${c}"`).join(',')}) VALUES (${columns.map(() => '?').join(',')})`
					);
					const selfLinks = links.filter((link) => link.parent === table);
					let withoutParent = 0;
					for (const row of parentsFirst(rows, selfLinks)) {
						if (!isWritable(row)) {
							withoutParent++;
							continue;
						}
						insert.run(...(columns.map((column) => row[column]) as SQLQueryBindings[]));
					}
					const added = countOf(table) - before;
					// Told apart: the report reads `skipped` as "already here", and a row with nothing to hang on is lost, not present (SV-09).
					counts[table] = { added, skipped: rows.length - added - withoutParent, withoutParent };
				}

				// An entry's tags are its text's (docs/dev/02 §2.20.2), so each is read again: one here by id keeps its own, one skipped for a taken slot is not there.
				const entries = plan.tables.find((t) => t.table === 'journal_entry')?.rows ?? [];
				const bodyOf = sqlite.query('SELECT body FROM journal_entry WHERE id = ?');
				for (const entry of entries) {
					const id = String(entry.id);
					const row = bodyOf.get(id) as { body: string } | null;
					if (row) writeEntryTags(db, ids, id, hashtagsIn(row.body));
				}

				// The log line lands with the rows or not at all (ADR-048).
				db.insert(activityLog)
					.values(localizedActivityEntry(trail(counts), wording))
					.run();

				return counts;
			})();
		}
	};
}
