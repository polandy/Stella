import { eq, sql } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { alias } from 'drizzle-orm/sqlite-core';
import type { KinshipGraph, KinPerson } from '../../kinship/kinship';
import { kinshipGraphOf } from '../../kinship/graph-of';
import { contactVisibleTo, relationshipVisibleTo } from '../access/query-scoping';
import type { Viewer } from '../access/visibility';
import type { KinshipGraphReads } from '../domain/relationships/suggestion-review';
import type * as schema from './schema';
import { contact, relationship, relationshipType } from './schema';

/** The birth date the kinship rules read: a birthday row that names a year, else the profile's (docs/dev/02 §2.13.2). */
// Table names are spelled out: Drizzle drops them from a column in a join-less select.
export const kinshipBirthDate = sql<string | null>`coalesce((
	select "date" from "important_date"
	where "important_date"."contact_id" = "contact"."id" and "kind" = 'birthday' and "date" not like '--%'
	order by "updated_at" desc limit 1
), "contact"."birth_date")`;

// The one read behind the kinship engine (docs/dev/02 §2.4.1), so the person page and the explorer never disagree; scoped before inference to visible contacts and links with both ends visible.
export function loadKinshipGraph(
	db: BunSQLiteDatabase<typeof schema>,
	viewer: Viewer
): KinshipGraph {
	const people: KinPerson[] = db
		.select({
			id: contact.id,
			displayName: contact.displayName,
			gender: contact.gender,
			birthDate: kinshipBirthDate,
			isDeceased: contact.isDeceased,
			deathDate: contact.deathDate
		})
		.from(contact)
		.where(contactVisibleTo(viewer))
		.all()
		.map((person) => ({ ...person, isDeceased: person.isDeceased === 1 }));

	const fromC = alias(contact, 'from_c');
	const toC = alias(contact, 'to_c');
	const rows = db
		.select({
			fromId: relationship.fromContactId,
			toId: relationship.toContactId,
			key: relationshipType.key,
			status: relationship.status,
			sinceDate: relationship.sinceDate,
			untilDate: relationship.untilDate,
			parentKind: relationship.parentKind
		})
		.from(relationship)
		.innerJoin(relationshipType, eq(relationship.typeId, relationshipType.id))
		.innerJoin(fromC, eq(relationship.fromContactId, fromC.id))
		.innerJoin(toC, eq(relationship.toContactId, toC.id))
		.where(relationshipVisibleTo(viewer, fromC, toC))
		.all();

	return kinshipGraphOf(people, rows);
}

/** Drizzle adapter for the `KinshipGraphReads` port: `loadKinshipGraph` itself. */
export function createDrizzleKinshipGraphReads(
	db: BunSQLiteDatabase<typeof schema>
): KinshipGraphReads {
	return { loadKinshipGraphVisibleTo: async (viewer: Viewer) => loadKinshipGraph(db, viewer) };
}
