import { and, eq, isNotNull } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { isMemberAccount } from '../access/query-scoping';
import type { Role } from '../auth/accounts';
import type { IdentityStore } from '../auth/oidc/login';
import type { ProfilePatch } from '../auth/oidc/types';
import type { IdGenerator } from '../id';
import type * as schema from './schema';
import {
	apiToken as apiTokenTable,
	household as householdTable,
	identity as identityTable,
	session as sessionTable,
	user as userTable
} from './schema';

// Drizzle adapter for the OIDC IdentityStore port (docs/dev/02 §2.1.2): with no household yet, the first SSO user bootstraps it as admin.

type Writer = Pick<BunSQLiteDatabase<typeof schema>, 'update'>;

function applyRoleAndProfile(
	db: Writer,
	userId: string,
	{ role, profile }: { role: Role | null; profile: ProfilePatch | null }
): void {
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
}

/** `runningVersion` is the version a new account has nothing to catch up on (docs/dev/09 §9.4). */
export function createDrizzleIdentityStore(
	db: BunSQLiteDatabase<typeof schema>,
	ids: IdGenerator,
	provider: string,
	runningVersion: () => string | null = () => null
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
					.values({
						id: userId,
						householdId,
						email,
						name,
						role: effectiveRole,
						passwordHash: null,
						whatsNewSeen: runningVersion()
					})
					.run();
				tx.insert(identityTable)
					.values({ id: ids.next(), userId, provider, issuer, subject, emailAtLink: email })
					.run();
				return userId;
			});
		},

		async link(userId, { issuer, subject, email, role, profile, at, session }) {
			return db.transaction((tx) => {
				tx.insert(identityTable)
					.values({
						id: ids.next(),
						userId,
						provider,
						issuer,
						subject,
						emailAtLink: email,
						lastLoginAt: at
					})
					.run();
				const passwords = tx
					.update(userTable)
					.set({ passwordHash: null })
					.where(and(eq(userTable.id, userId), isNotNull(userTable.passwordHash)))
					.returning({ id: userTable.id })
					.all();
				const sessions = tx
					.delete(sessionTable)
					.where(eq(sessionTable.userId, userId))
					.returning({ id: sessionTable.id })
					.all();
				const tokens = tx
					.delete(apiTokenTable)
					.where(eq(apiTokenTable.userId, userId))
					.returning({ scope: apiTokenTable.scope })
					.all();
				applyRoleAndProfile(tx, userId, { role, profile });
				tx.insert(sessionTable).values(session).run();
				const calendarLinks = tokens.filter((token) => token.scope === 'calendar').length;
				return {
					passwords: passwords.length,
					sessions: sessions.length,
					apiTokens: tokens.length - calendarLinks,
					calendarLinks
				};
			});
		},

		async updateRoleAndProfile(userId, patch) {
			applyRoleAndProfile(db, userId, patch);
		},

		async touchIdentity(issuer, subject, at) {
			db.update(identityTable)
				.set({ lastLoginAt: at })
				.where(and(eq(identityTable.issuer, issuer), eq(identityTable.subject, subject)))
				.run();
		}
	};
}
