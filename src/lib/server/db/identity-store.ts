import { and, eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { isMemberAccount } from '../access/query-scoping';
import type { Role } from '../auth/accounts';
import type { IdentityStore } from '../auth/oidc/login';
import type { IdGenerator } from '../id';
import type * as schema from './schema';
import {
	household as householdTable,
	identity as identityTable,
	user as userTable
} from './schema';

// Drizzle adapter for the OIDC IdentityStore port (docs/dev/02 §2.1.2): with no household yet, the first SSO user bootstraps it as admin.

export function createDrizzleIdentityStore(
	db: BunSQLiteDatabase<typeof schema>,
	ids: IdGenerator,
	provider: string
): IdentityStore {
	return {
		async findUserByIssuerSubject(issuer, subject) {
			const row = db
				.select({ id: userTable.id, removedAt: userTable.removedAt })
				.from(identityTable)
				.innerJoin(userTable, eq(identityTable.userId, userTable.id))
				.where(and(eq(identityTable.issuer, issuer), eq(identityTable.subject, subject)))
				.get();
			return row ? { id: row.id, removed: row.removedAt !== null } : null;
		},

		async findUserByEmail(email) {
			const row = db
				.select({ id: userTable.id, removedAt: userTable.removedAt })
				.from(userTable)
				.where(and(eq(userTable.email, email), isMemberAccount()))
				.get();
			return row ? { id: row.id, removed: row.removedAt !== null } : null;
		},

		async provision({ issuer, subject, email, name, role }) {
			return db.transaction((tx) => {
				const existingHousehold = tx
					.select({ id: householdTable.id })
					.from(householdTable)
					.limit(1)
					.get();

				let householdId: string;
				let effectiveRole: Role = role;
				if (!existingHousehold) {
					householdId = ids.next();
					tx.insert(householdTable).values({ id: householdId, name: 'Household' }).run();
					effectiveRole = 'admin';
				} else {
					householdId = existingHousehold.id;
				}

				const userId = ids.next();
				tx.insert(userTable)
					.values({ id: userId, householdId, email, name, role: effectiveRole, passwordHash: null })
					.run();
				tx.insert(identityTable)
					.values({ id: ids.next(), userId, provider, issuer, subject, emailAtLink: email })
					.run();
				return userId;
			});
		},

		async linkIdentity(userId, { issuer, subject, email }) {
			db.insert(identityTable)
				.values({ id: ids.next(), userId, provider, issuer, subject, emailAtLink: email })
				.run();
		},

		async updateRoleAndProfile(userId, { role, profile }) {
			if (role) {
				db.update(userTable)
					.set({ role })
					.where(and(eq(userTable.id, userId), eq(userTable.roleLocked, 0)))
					.run();
			}
			if (profile) {
				db.update(userTable)
					.set({ name: profile.name, email: profile.email })
					.where(eq(userTable.id, userId))
					.run();
			}
		},

		async touchIdentity(issuer, subject, at) {
			db.update(identityTable)
				.set({ lastLoginAt: at })
				.where(and(eq(identityTable.issuer, issuer), eq(identityTable.subject, subject)))
				.run();
		}
	};
}
