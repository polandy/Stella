import { and, eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { SessionRecord, SessionRepository } from '../auth/session';
import type * as schema from './schema';
import { session as sessionTable, user as userTable } from './schema';

// Drizzle adapter for the auth SessionRepository port over `session`.

export function createDrizzleSessionRepository(
	db: BunSQLiteDatabase<typeof schema>
): SessionRepository {
	return {
		async create(session: SessionRecord) {
			db.insert(sessionTable)
				.values({
					id: session.id,
					userId: session.userId,
					expiresAt: session.expiresAt,
					oidcIdToken: session.oidcIdToken
				})
				.run();
		},

		async createForPassword(session: SessionRecord, passwordHash: string) {
			return db.transaction((tx) => {
				const current = tx
					.select({ id: userTable.id })
					.from(userTable)
					.where(and(eq(userTable.id, session.userId), eq(userTable.passwordHash, passwordHash)))
					.get();
				if (!current) return false;
				tx.insert(sessionTable).values(session).run();
				return true;
			});
		},

		async findById(id: string) {
			const row = db
				.select({
					id: sessionTable.id,
					userId: sessionTable.userId,
					expiresAt: sessionTable.expiresAt,
					oidcIdToken: sessionTable.oidcIdToken
				})
				.from(sessionTable)
				.where(eq(sessionTable.id, id))
				.get();
			return row ?? null;
		},

		async updateExpiry(id: string, expiresAt: number) {
			db.update(sessionTable).set({ expiresAt }).where(eq(sessionTable.id, id)).run();
		},

		async delete(id: string) {
			db.delete(sessionTable).where(eq(sessionTable.id, id)).run();
		}
	};
}
