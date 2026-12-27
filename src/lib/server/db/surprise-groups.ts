import { and, asc, eq, isNotNull } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { isCurrentMemberWithOwnPerson } from '../access/query-scoping';
import { revealsSurprise, type GroupHolder } from '../domain/gifts/surprise-group';
import type * as schema from './schema';
import { gift, giftGroup, user } from './schema';

// What `revealsSurprise` is asked about a group, read for the adapters.

type Db = Pick<BunSQLiteDatabase<typeof schema>, 'select' | 'selectDistinct'>;

export function groupHolders(db: Db, householdId: string, groupId: string): GroupHolder[] {
	return db
		.select({
			id: gift.id,
			contactId: gift.contactId,
			hiddenFromRecipient: gift.hiddenFromRecipient
		})
		.from(gift)
		.innerJoin(giftGroup, eq(gift.groupId, giftGroup.id))
		.where(and(eq(giftGroup.id, groupId), eq(giftGroup.householdId, householdId)))
		.orderBy(asc(gift.id))
		.all()
		.map((row) => ({ ...row, hiddenFromRecipient: row.hiddenFromRecipient !== 0 }));
}

/** The person records current members say they are; a record belongs to one household, so no scope is needed. */
export function memberPeople(db: Db): Set<string> {
	const rows = db
		.select({ id: user.selfContactId })
		.from(user)
		.where(isCurrentMemberWithOwnPerson())
		.all();
	return new Set(rows.flatMap((row) => (row.id ? [row.id] : [])));
}

/** Whether this person's gifts going with them shows a member a hidden sibling. */
export function deletingGivesAway(db: Db, householdId: string, contactId: string): boolean {
	const members = memberPeople(db);
	if (!members.has(contactId)) return false;
	const groups = db
		.selectDistinct({ groupId: gift.groupId })
		.from(gift)
		.where(and(eq(gift.contactId, contactId), isNotNull(gift.groupId)))
		.all();
	return groups.some(({ groupId }) => {
		const before = groupHolders(db, householdId, groupId!);
		const after = before
			.filter((h) => h.contactId !== contactId)
			.map((h) => ({ ...h, grouped: true }));
		return revealsSurprise(before, after, members);
	});
}
