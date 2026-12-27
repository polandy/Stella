import { and, count, eq, isNull } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Locale } from '../../i18n/locales';
import { isMemberAccount } from '../access/query-scoping';
import type { AccountRepository, AuthUser, StoredCredentials } from '../auth/accounts';
import type * as schema from './schema';
import { household as householdTable, user as userTable } from './schema';

// Drizzle adapter for the auth AccountRepository port. A removed member (docs/dev/02 §2.1) is found on neither sign-in path: a surviving session or token signs nobody in, and their password fails like a wrong one.

const toAuthUser = (row: {
	id: string;
	householdId: string;
	email: string;
	name: string;
	role: 'admin' | 'member';
	localePref: Locale | null;
	selfContactId: string | null;
	blurPrivate: number;
}): AuthUser => ({
	id: row.id,
	householdId: row.householdId,
	email: row.email,
	name: row.name,
	role: row.role,
	locale: row.localePref,
	selfContactId: row.selfContactId,
	blurPrivate: row.blurPrivate !== 0
});

/** `runningVersion` is the version a new account has nothing to catch up on (docs/dev/09 §9.4). */
export function createDrizzleAccountRepository(
	db: BunSQLiteDatabase<typeof schema>,
	runningVersion: () => string | null = () => null
): AccountRepository {
	return {
		async countUsers() {
			const row = db.select({ value: count() }).from(userTable).where(isMemberAccount()).get();
			return row?.value ?? 0;
		},

		async findCredentialsByEmail(email: string): Promise<StoredCredentials | null> {
			const row = db
				.select({
					id: userTable.id,
					householdId: userTable.householdId,
					email: userTable.email,
					name: userTable.name,
					role: userTable.role,
					localePref: userTable.localePref,
					selfContactId: userTable.selfContactId,
					blurPrivate: userTable.blurPrivate,
					passwordHash: userTable.passwordHash
				})
				.from(userTable)
				.where(and(eq(userTable.email, email), isNull(userTable.removedAt), isMemberAccount()))
				.get();
			if (!row) return null;
			return { user: toAuthUser(row), passwordHash: row.passwordHash };
		},

		async findById(id: string): Promise<AuthUser | null> {
			const row = db
				.select({
					id: userTable.id,
					householdId: userTable.householdId,
					email: userTable.email,
					name: userTable.name,
					role: userTable.role,
					localePref: userTable.localePref,
					selfContactId: userTable.selfContactId,
					blurPrivate: userTable.blurPrivate
				})
				.from(userTable)
				.where(and(eq(userTable.id, id), isNull(userTable.removedAt), isMemberAccount()))
				.get();
			return row ? toAuthUser(row) : null;
		},

		async insertHouseholdWithAdmin(data) {
			// Check and insert share one synchronous bun:sqlite transaction, so a second setup that passed the route's check finds the first here.
			return db.transaction((tx) => {
				const existing = tx
					.select({ id: userTable.id })
					.from(userTable)
					.where(isMemberAccount())
					.limit(1)
					.get();
				if (existing) return false;
				tx.insert(householdTable)
					.values({ id: data.household.id, name: data.household.name })
					.run();
				tx.insert(userTable)
					.values({
						id: data.user.id,
						householdId: data.user.householdId,
						email: data.user.email,
						name: data.user.name,
						passwordHash: data.user.passwordHash,
						role: data.user.role,
						roleLocked: data.user.roleLocked,
						localePref: data.user.locale,
						whatsNewSeen: runningVersion()
					})
					.run();
				return true;
			});
		},

		async updateLocale(userId: string, locale: Locale) {
			db.update(userTable).set({ localePref: locale }).where(eq(userTable.id, userId)).run();
		},

		async updateSelfContact(userId: string, contactId: string | null) {
			db.update(userTable).set({ selfContactId: contactId }).where(eq(userTable.id, userId)).run();
		},

		async updateBlurPrivate(userId: string, on: boolean) {
			db.update(userTable)
				.set({ blurPrivate: on ? 1 : 0 })
				.where(eq(userTable.id, userId))
				.run();
		}
	};
}
