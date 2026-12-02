import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { SystemActors } from '../domain/nextcloud/system-actor';
import type * as schema from './schema';
import { user } from './schema';

// The household's Nextcloud actor (docs/dev/02 §2.16.3): its id follows from the household, so two syncs make one; no password and an `.invalid` email, and every sign-in skips `kind = 'system'`.

export function createDrizzleSystemActors(db: BunSQLiteDatabase<typeof schema>): SystemActors {
	return {
		async nextcloud(householdId) {
			const id = `nextcloud-${householdId}`;
			db.insert(user)
				.values({
					id,
					householdId,
					email: `nextcloud@${householdId}.invalid`,
					name: 'Nextcloud',
					kind: 'system'
				})
				.onConflictDoNothing()
				.run();
			return { id, householdId };
		}
	};
}
