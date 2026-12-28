import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import * as schema from '../db/schema';

/** An idea for `memberPerson`, whom another member says they are, and one for `otherPerson`, as one group both are kept from (docs/dev/02 §2.25.11). */
export function seedMemberSurprise(
	db: BunSQLiteDatabase<typeof schema>,
	{ householdId, createdBy }: { householdId: string; createdBy: string },
	[memberPerson, otherPerson]: readonly [string, string]
): void {
	db.insert(schema.user)
		.values({
			id: 'surprised',
			householdId,
			email: 'surprised@x.test',
			name: 'Surprised',
			selfContactId: memberPerson
		})
		.run();
	db.insert(schema.giftGroup)
		.values({ id: 'surprise', householdId, createdBy, title: 'Puzzle' })
		.run();
	db.insert(schema.gift)
		.values(
			[memberPerson, otherPerson].map((contactId) => ({
				id: `gift-${contactId}`,
				contactId,
				createdBy,
				state: 'idea' as const,
				title: 'Puzzle',
				groupId: 'surprise',
				hiddenFromRecipient: 1
			}))
		)
		.run();
}
