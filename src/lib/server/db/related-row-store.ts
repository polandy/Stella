import { and, eq, or, sql } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { alias } from 'drizzle-orm/sqlite-core';
import {
	circleColumnsVisibleTo,
	contactVisibleTo,
	membershipVisibleTo,
	relationshipVisibleTo
} from '../access/query-scoping';
import type { Viewer } from '../access/visibility';
import type { RelatedRowStore } from '../domain/change-sets/link-inverses';
import type * as schema from './schema';
import { circle, circleMembership, contact, contactTag, relationship, tag } from './schema';

// Links, memberships and tags carried as whole rows, for taking a change set back (docs/dev/02 §2.28.5); every read and write asks `access/` first.

export function createDrizzleRelatedRowStore(
	db: BunSQLiteDatabase<typeof schema>
): RelatedRowStore {
	const seesContact = (viewer: Viewer, id: string) =>
		db
			.select({ id: contact.id })
			.from(contact)
			.where(and(eq(contact.id, id), contactVisibleTo(viewer)))
			.get() !== undefined;
	return {
		async linkRow(viewer, id) {
			const fromC = alias(contact, 'from_c');
			const toC = alias(contact, 'to_c');
			const found = db
				.select({ row: relationship })
				.from(relationship)
				.innerJoin(fromC, eq(relationship.fromContactId, fromC.id))
				.innerJoin(toC, eq(relationship.toContactId, toC.id))
				.where(and(eq(relationship.id, id), relationshipVisibleTo(viewer, fromC, toC)))
				.get();
			if (!found) return null;
			const { note, ...row } = found.row;
			return { ...row, description: note };
		},

		async putLink(viewer, { description, ...row }) {
			if (![row.fromContactId, row.toContactId].every((id) => seesContact(viewer, id))) return;
			const values = { ...row, note: description };
			db.insert(relationship)
				.values(values)
				.onConflictDoUpdate({ target: relationship.id, set: values })
				.run();
		},

		async membershipRow(viewer, circleId, contactId) {
			const found = db
				.select({ row: circleMembership })
				.from(circleMembership)
				.innerJoin(circle, eq(circleMembership.circleId, circle.id))
				.innerJoin(contact, eq(circleMembership.contactId, contact.id))
				.where(
					and(
						eq(circleMembership.circleId, circleId),
						eq(circleMembership.contactId, contactId),
						membershipVisibleTo(viewer, circle, contact)
					)
				)
				.get();
			return found?.row ?? null;
		},

		async putMembership(viewer, row) {
			const seen = db
				.select({ id: circle.id })
				.from(circle)
				.where(and(eq(circle.id, row.circleId), circleColumnsVisibleTo(viewer, circle)))
				.get();
			if (!seen || !seesContact(viewer, row.contactId)) return false;
			db.insert(circleMembership).values(row).run();
			return true;
		},

		async carriedTag(viewer, contactId, tagId) {
			if (!seesContact(viewer, contactId)) return null;
			const found = db
				.select({ row: tag })
				.from(contactTag)
				.innerJoin(tag, eq(contactTag.tagId, tag.id))
				.where(
					and(
						eq(contactTag.contactId, contactId),
						eq(contactTag.tagId, tagId),
						eq(tag.householdId, viewer.householdId)
					)
				)
				.get();
			return found?.row ?? null;
		},

		async putTag(viewer, contactId, row) {
			if (!seesContact(viewer, contactId)) return;
			const byName = sql`lower(${tag.name}) = ${row.name.toLowerCase()}`;
			const there = db
				.select({ id: tag.id })
				.from(tag)
				.where(and(eq(tag.householdId, viewer.householdId), or(eq(tag.id, row.id), byName)))
				.orderBy(sql`${tag.id} = ${row.id} desc`)
				.get();
			if (!there) db.insert(tag).values(row).run();
			const tagId = there?.id ?? row.id;
			db.insert(contactTag).values({ contactId, tagId }).onConflictDoNothing().run();
		}
	};
}
