import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type * as schema from '../db/schema';
import { gift, giftStockItem, photo } from '../db/schema';

// The parity fixture's stock items (docs/dev/02 §2.25.17), each named for who may not see it and why; a piece is a gift naming it.

/** The code the items hidden from somebody carry: adding it must never reach one of them. */
export const HIDDEN_STOCK_CODE = '4002051741938';

/** The fixture's households and members, handed in so this file need not import the fixture back. */
export interface ParityIds {
	H1: string;
	H2: string;
	U1: string;
	U2: string;
	U3: string;
}

/** Seeds the stock items and their pieces onto the fixture's people. */
export function seedStockParity(
	db: BunSQLiteDatabase<typeof schema>,
	{ H1, H2, U1, U2, U3 }: ParityIds
): void {
	db.insert(giftStockItem)
		.values([
			{ id: 'st-shared', householdId: H1, createdBy: U1, title: 'shared', count: 2 },
			{ id: 'st-shared-u2', householdId: H1, createdBy: U2, title: 'theirs', count: 1 },
			{
				id: 'st-priv-u1',
				householdId: H1,
				createdBy: U1,
				visibility: 'private',
				title: 'p',
				count: 1,
				ean: HIDDEN_STOCK_CODE
			},
			{
				id: 'st-foreign',
				householdId: H2,
				createdBy: U3,
				title: 'foreign',
				count: 1,
				ean: HIDDEN_STOCK_CODE
			},
			// One piece of two kept from user 2: they see a box of one.
			{ id: 'st-partly-surprise-u2', householdId: H1, createdBy: U1, title: 'half', count: 2 },
			// Its only piece kept from user 2: they do not see the box at all.
			{
				id: 'st-surprise-u2',
				householdId: H1,
				createdBy: U1,
				title: 'all',
				count: 1,
				ean: HIDDEN_STOCK_CODE
			},
			// Its only piece on user 1's private person: user 2 does not see it.
			{ id: 'st-on-priv-u1', householdId: H1, createdBy: U1, title: 'priv piece', count: 1 },
			// Two pieces, one open to all: user 2 sees one of two.
			{ id: 'st-mixed', householdId: H1, createdBy: U1, title: 'mixed', count: 2 }
		])
		.run();
	// A picture each, `sp-<item>`; its own columns say shared, so only the item can hide it.
	db.insert(photo)
		.values(
			db
				.select()
				.from(giftStockItem)
				.all()
				.map(({ id, householdId, createdBy }) => ({
					id: `sp-${id}`,
					householdId,
					createdBy,
					giftStockItemId: id,
					filePath: `sp-${id}.jpg`,
					thumbPath: `sp-${id}.jpg`,
					mime: 'image/jpeg'
				}))
		)
		.run();
	db.insert(gift)
		.values([
			{
				id: 'g-stock-surprise-half',
				contactId: 'c-self-u2',
				createdBy: U1,
				hiddenFromRecipient: 1,
				stockItemId: 'st-partly-surprise-u2',
				state: 'bought',
				title: 'half'
			},
			{
				id: 'g-stock-surprise-all',
				contactId: 'c-self-u2',
				createdBy: U1,
				hiddenFromRecipient: 1,
				stockItemId: 'st-surprise-u2',
				state: 'bought',
				title: 'all'
			},
			{
				id: 'g-stock-on-priv-u1',
				contactId: 'c-priv-u1',
				createdBy: U1,
				stockItemId: 'st-on-priv-u1',
				state: 'bought',
				title: 'priv piece'
			},
			{
				id: 'g-stock-mixed-open',
				contactId: 'c-shared',
				createdBy: U1,
				stockItemId: 'st-mixed',
				state: 'given',
				givenOn: '2026-10-08',
				title: 'mixed'
			},
			{
				id: 'g-stock-mixed-private',
				contactId: 'c-shared',
				createdBy: U1,
				visibility: 'private',
				stockItemId: 'st-mixed',
				state: 'bought',
				title: 'mixed'
			}
		])
		.run();
}
