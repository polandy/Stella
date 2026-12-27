import { eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { WhatsNewSeenStore } from '../domain/household/whats-new';
import type * as schema from './schema';
import { user } from './schema';

/** Drizzle adapter for `user.whats_new_seen` (docs/dev/09 §9.4). */
export function createDrizzleWhatsNewSeenStore(
	db: BunSQLiteDatabase<typeof schema>
): WhatsNewSeenStore {
	return {
		async read(userId) {
			const row = db
				.select({ seen: user.whatsNewSeen })
				.from(user)
				.where(eq(user.id, userId))
				.get();
			return row?.seen ?? null;
		},

		async store(userId, version) {
			db.update(user).set({ whatsNewSeen: version }).where(eq(user.id, userId)).run();
		}
	};
}
