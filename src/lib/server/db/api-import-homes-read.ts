import { and, eq, inArray } from 'drizzle-orm';
import { contactVisibleTo } from '../access/query-scoping';
import type { Viewer } from '../access/visibility';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { KnownHome } from '../domain/import/api/plan';
import type * as schema from './schema';
import { contact, home, homeMember } from './schema';

// The import API's home reads (docs/dev/02 §2.16.1), beside its adapter in `api-import-repository.ts`.

/** SQLite takes a limited number of bound values per statement; ids are looked up in batches. */
const ID_BATCH = 400;

export function inBatches<T>(ids: readonly string[], read: (batch: string[]) => T[]): T[] {
	const rows: T[] = [];
	for (let at = 0; at < ids.length; at += ID_BATCH)
		rows.push(...read(ids.slice(at, at + ID_BATCH)));
	return rows;
}

/** The homes each of `contactIds` (people the member may see) lives in; of the derived `homeIds` already stored, the lines of those reached through a visible member, and the ids of the rest. */
export function readImportHomes(
	db: BunSQLiteDatabase<typeof schema>,
	viewer: Viewer,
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
			.innerJoin(homeMember, eq(homeMember.homeId, home.id))
			.innerJoin(contact, eq(contact.id, homeMember.contactId))
			.where(
				and(
					inArray(home.id, batch),
					eq(home.householdId, viewer.householdId),
					contactVisibleTo(viewer)
				)
			)
			.all()
	);
	const derivedHomes = new Map(derivedRows.map((h) => [h.id, h.value]));
	// Past the scope on purpose, ids only: a home out of reach is refused like a taken id.
	const hiddenHomeIds = inBatches(homeIds, (batch) =>
		db.select({ id: home.id }).from(home).where(inArray(home.id, batch)).all()
	)
		.map((h) => h.id)
		.filter((id) => !derivedHomes.has(id));
	return { homesOf, derivedHomes, hiddenHomeIds };
}
