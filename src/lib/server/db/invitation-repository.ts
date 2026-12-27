import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { InvitationRepository } from '../auth/invitations';
import type * as schema from './schema';
import { invitation, user } from './schema';

// Drizzle adapter for the invitation port (docs/dev/02 §2.1): a revoked link is deleted, so it reads as one that never was.

const isEmailTaken = (error: unknown): boolean =>
	error instanceof Error &&
	'code' in error &&
	error.code === 'SQLITE_CONSTRAINT_UNIQUE' &&
	error.message.includes('user.email');

/** `runningVersion` is the version a new account has nothing to catch up on (docs/dev/09 §9.4). */
export function createDrizzleInvitationRepository(
	db: BunSQLiteDatabase<typeof schema>,
	runningVersion: () => string | null = () => null
): InvitationRepository {
	return {
		async insert(row) {
			db.insert(invitation).values(row).run();
		},

		async listOpen(householdId, now) {
			return db
				.select({
					id: invitation.id,
					expiresAt: invitation.expiresAt,
					createdAt: invitation.createdAt,
					createdByName: user.name
				})
				.from(invitation)
				.innerJoin(user, eq(user.id, invitation.createdBy))
				.where(
					and(
						eq(invitation.householdId, householdId),
						isNull(invitation.acceptedAt),
						gt(invitation.expiresAt, now)
					)
				)
				.orderBy(desc(invitation.createdAt), invitation.id)
				.all();
		},

		async revoke(householdId, id) {
			return (
				db
					.delete(invitation)
					.where(
						and(
							eq(invitation.id, id),
							eq(invitation.householdId, householdId),
							isNull(invitation.acceptedAt)
						)
					)
					.returning({ id: invitation.id })
					.all().length > 0
			);
		},

		async findByTokenHash(tokenHash) {
			const row = db
				.select({
					id: invitation.id,
					householdId: invitation.householdId,
					role: invitation.role,
					expiresAt: invitation.expiresAt,
					acceptedAt: invitation.acceptedAt
				})
				.from(invitation)
				.where(eq(invitation.tokenHash, tokenHash))
				.get();
			return row ?? null;
		},

		async accept(tokenHash, now, account) {
			try {
				return db.transaction((tx) => {
					const claimed = tx
						.update(invitation)
						.set({ acceptedAt: now })
						.where(
							and(
								eq(invitation.tokenHash, tokenHash),
								isNull(invitation.acceptedAt),
								gt(invitation.expiresAt, now)
							)
						)
						.returning({ householdId: invitation.householdId, role: invitation.role })
						.get();
					if (!claimed) return { status: 'unusable' as const };
					tx.insert(user)
						.values({
							id: account.id,
							householdId: claimed.householdId,
							email: account.email,
							name: account.name,
							passwordHash: account.passwordHash,
							role: claimed.role,
							localePref: account.locale,
							whatsNewSeen: runningVersion()
						})
						.run();
					return { status: 'accepted' as const, ...claimed };
				});
			} catch (error) {
				// The throw rolled the claim back, so the link is still good for another email.
				if (isEmailTaken(error)) return { status: 'email-taken' };
				throw error;
			}
		}
	};
}
