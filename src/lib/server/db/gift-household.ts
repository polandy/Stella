import { and, eq, exists, inArray } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type * as schema from './schema';
import { contact, gift } from './schema';
import { groupHolders } from './surprise-groups';

// A gift belongs to its person's household; SQLite's UPDATE and DELETE take no join, so the person's id is looked up in a subquery.
export function inHousehold(
	db: Pick<BunSQLiteDatabase<typeof schema>, 'select'>,
	householdId: string
) {
	return inArray(
		gift.contactId,
		db.select({ id: contact.id }).from(contact).where(eq(contact.householdId, householdId))
	);
}

// The person a gift is (now) for is one of the household's too (*Für jemand anderen…*).
function personInHousehold(
	db: Pick<BunSQLiteDatabase<typeof schema>, 'select'>,
	householdId: string,
	contactId: string
) {
	return exists(
		db
			.select({ id: contact.id })
			.from(contact)
			.where(and(eq(contact.id, contactId), eq(contact.householdId, householdId)))
	);
}

/** The gift is the household's, and so is the person it is for from now on. */
export const movedWithin = (
	db: Pick<BunSQLiteDatabase<typeof schema>, 'select'>,
	householdId: string,
	contactId: string
) => and(inHousehold(db, householdId), personInHousehold(db, householdId, contactId));

/** The repository's read of everyone in a group, visible or not (`givesSurpriseAway`). */
export const recipientReads = (
	db: Pick<BunSQLiteDatabase<typeof schema>, 'select' | 'selectDistinct'>
) => ({
	listRecipientsOf: async (householdId: string, groupId: string) =>
		groupHolders(db, householdId, groupId)
});
