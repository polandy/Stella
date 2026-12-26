import { and, eq, inArray } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { KnownHome } from '../domain/import/api/plan';
import type * as schema from './schema';
import { home, homeMember } from './schema';

// The import API's home reads (docs/dev/02 §2.16.1), beside its adapter in `api-import-repository.ts`.

/** SQLite takes a limited number of bound values per statement; ids are looked up in batches. */
const ID_BATCH = 400;

export function inBatches<T>(ids: readonly string[], read: (batch: string[]) => T[]): T[] {
	const rows: T[] = [];
	for (let at = 0; at < ids.length; at += ID_BATCH)
		rows.push(...read(ids.slice(at, at + ID_BATCH)));
	return rows;
}

/** The homes each of `contactIds` (people the member may see) lives in, and which of the derived `homeIds` the household already holds, by their line. */
export function readImportHomes(
	db: BunSQLiteDatabase<typeof schema>,
	householdId: string,
	contactIds: readonly string[],
	homeIds: readonly string[]
) {
	const homeRows = inBatches(contactIds, (batch) =>
		db
			.select({
				contactId: homeMember.contactId,
				id: home.id,
				label: home.label,
				value: home.value
			})
			.from(homeMember)
			.innerJoin(home, eq(home.id, homeMember.homeId))
			.where(inArray(homeMember.contactId, batch))
			.all()
	);
	const homesOf = new Map<string, KnownHome[]>();
	for (const { contactId, ...lived } of homeRows) {
		homesOf.set(contactId, [...(homesOf.get(contactId) ?? []), lived]);
	}
	const derivedRows = inBatches(homeIds, (batch) =>
		db
			.select({ id: home.id, value: home.value })
			.from(home)
			.where(and(inArray(home.id, batch), eq(home.householdId, householdId)))
			.all()
	);
	const derivedHomes = new Map(derivedRows.map((h) => [h.id, h.value]));
	return { homesOf, derivedHomes };
}
