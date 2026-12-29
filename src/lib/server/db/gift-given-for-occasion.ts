import { and, desc, eq, gte } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { giftBrowsableBy } from '../access/query-scoping';
import type { GiftRepository } from '../domain/gifts/gifts';
import { withCoGivers } from './gift-co-givers';
import { columnsFor } from './gift-columns';
import { giftOf } from './gift-repository';
import type * as schema from './schema';
import { contact, gift } from './schema';

/** `GiftRepository.listGivenForOccasionVisibleTo` over `db`. */
export const givenForOccasionIn =
	(db: BunSQLiteDatabase<typeof schema>): GiftRepository['listGivenForOccasionVisibleTo'] =>
	async (viewer, occasion, since) =>
		withCoGivers(
			db,
			viewer,
			db
				.select({ ...columnsFor(viewer), contactName: contact.displayName })
				.from(gift)
				.innerJoin(contact, eq(gift.contactId, contact.id))
				.where(
					and(
						eq(gift.state, 'given'),
						eq(gift.occasion, occasion),
						gte(gift.givenOn, since),
						giftBrowsableBy(viewer, gift)
					)
				)
				.orderBy(desc(gift.givenOn), desc(gift.createdAt))
				.all()
				.map(giftOf)
		);
