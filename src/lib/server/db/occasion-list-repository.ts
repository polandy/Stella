import { and, eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { OccasionListStore } from '../domain/gifts/occasion-list';
import type * as schema from './schema';
import { giftOccasionPerson } from './schema';

// Drizzle adapter for OccasionListStore (docs/dev/02 §2.25.18); who may see a person is the use-cases' question.

export function createDrizzleOccasionListStore(
	db: BunSQLiteDatabase<typeof schema>
): OccasionListStore {
	const listOf = (householdId: string, occasion: 'christmas') =>
		and(eq(giftOccasionPerson.householdId, householdId), eq(giftOccasionPerson.occasion, occasion));

	return {
		async entries(householdId, occasion) {
			return db
				.select({ contactId: giftOccasionPerson.contactId, onList: giftOccasionPerson.onList })
				.from(giftOccasionPerson)
				.where(listOf(householdId, occasion))
				.all()
				.map((row) => ({ contactId: row.contactId, onList: row.onList === 1 }));
		},

		async set(householdId, occasion, contactId, onList, at) {
			const values = { onList: onList ? 1 : 0, updatedAt: at };
			db.insert(giftOccasionPerson)
				.values({ householdId, occasion, contactId, ...values })
				.onConflictDoUpdate({
					target: [
						giftOccasionPerson.householdId,
						giftOccasionPerson.occasion,
						giftOccasionPerson.contactId
					],
					set: values
				})
				.run();
		},

		async clear(householdId, occasion, contactId) {
			db.delete(giftOccasionPerson)
				.where(and(listOf(householdId, occasion), eq(giftOccasionPerson.contactId, contactId)))
				.run();
		}
	};
}
