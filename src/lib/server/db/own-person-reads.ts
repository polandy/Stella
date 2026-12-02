import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { isMemberAccount } from '../access/query-scoping';
import type { OwnPersonReads } from '../domain/shared/idea-on-person';
import type * as schema from './schema';
import { user } from './schema';

// Drizzle adapter for the OwnPersonReads port: whose current member's own person this is, which keeps a surprise (docs/dev/03 §3.7).

export function createDrizzleOwnPersonReads(db: BunSQLiteDatabase<typeof schema>): OwnPersonReads {
	return {
		async memberWhoseOwnPerson(householdId, contactId) {
			const row = db
				.select({ id: user.id })
				.from(user)
				.where(
					and(
						eq(user.householdId, householdId),
						eq(user.selfContactId, contactId),
						isNull(user.removedAt),
						isMemberAccount()
					)
				)
				.get();
			return row?.id ?? null;
		},

		async membersOwnPeople(householdId) {
			const rows = db
				.select({ memberId: user.id, contactId: user.selfContactId })
				.from(user)
				.where(
					and(
						eq(user.householdId, householdId),
						isNotNull(user.selfContactId),
						isNull(user.removedAt),
						isMemberAccount()
					)
				)
				.all();
			return rows.flatMap(({ memberId, contactId }) =>
				contactId === null ? [] : [{ memberId, contactId }]
			);
		}
	};
}
