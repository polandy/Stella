import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import {
	acceptInvitation,
	createInvitation,
	EmailTakenError,
	INVITATION_TTL_MS,
	InvitationUnusableError,
	invitationState,
	listOpenInvitations,
	revokeInvitation,
	type InvitationDeps
} from '../auth/invitations';
import { fixedClock, sequentialIds, type FixedClock } from '../domain/testing/index.js';
import { ADMIN, H, H2, removalDb } from '../domain/testing/removal-db';
import { createDrizzleInvitationRepository } from './invitation-repository';
import * as schema from './schema';

const NOW = 1_760_000_000_000;
const JOIN = {
	name: 'Zoe',
	email: 'zoe@x.test',
	password: 'a-good-passphrase',
	locale: 'de'
} as const;

let db: ReturnType<typeof removalDb>['db'];
let clock: FixedClock;
let deps: InvitationDeps;
const inviter = { id: ADMIN, householdId: H };

beforeEach(() => {
	({ db } = removalDb());
	clock = fixedClock(NOW);
	deps = {
		invitations: createDrizzleInvitationRepository(db),
		hashPassword: async (pw) => `hashed:${pw}`,
		clock,
		ids: sequentialIds('inv-1', 'new-user', 'inv-2', 'new-user-2')
	};
});

describe('an invitation link', () => {
	it('is stored only as a hash and expires after the TTL', async () => {
		const { token, expiresAt } = await createInvitation(deps, inviter);

		expect(expiresAt).toBe(NOW + INVITATION_TTL_MS);
		const [row] = db.select().from(schema.invitation).all();
		expect(row?.tokenHash).not.toBe(token);
		expect(JSON.stringify(row)).not.toContain(token);
		expect(await invitationState(deps, token)).toBe('open');
	});

	it('creates a member of the inviter household who can then be found by email', async () => {
		const { token } = await createInvitation(deps, inviter);
		const user = await acceptInvitation(deps, token, JOIN);

		expect(user).toMatchObject({ id: 'new-user', householdId: H, role: 'member', locale: 'de' });
		const stored = db.select().from(schema.user).where(eq(schema.user.id, 'new-user')).get();
		expect(stored).toMatchObject({
			householdId: H,
			email: 'zoe@x.test',
			passwordHash: 'hashed:a-good-passphrase',
			role: 'member',
			localePref: 'de'
		});
	});

	it('works once: a second use is refused and makes no account', async () => {
		const { token } = await createInvitation(deps, inviter);
		await acceptInvitation(deps, token, JOIN);

		expect(await invitationState(deps, token)).toBe('used');
		await expect(
			acceptInvitation(deps, token, { ...JOIN, email: 'other@x.test' })
		).rejects.toBeInstanceOf(InvitationUnusableError);
		expect(
			db.select().from(schema.user).where(eq(schema.user.email, 'other@x.test')).all()
		).toEqual([]);
	});

	it('stops working at its expiry instant, not a moment before', async () => {
		const { token } = await createInvitation(deps, inviter);

		clock.advance(INVITATION_TTL_MS - 1);
		expect(await invitationState(deps, token)).toBe('open');
		clock.advance(1);
		expect(await invitationState(deps, token)).toBe('expired');
		await expect(acceptInvitation(deps, token, JOIN)).rejects.toBeInstanceOf(
			InvitationUnusableError
		);
		expect(await listOpenInvitations(deps, H)).toEqual([]);
	});

	it('is gone once revoked, and a link of another household cannot be revoked', async () => {
		const { token } = await createInvitation(deps, inviter);
		const [{ id }] = await listOpenInvitations(deps, H);

		expect(await revokeInvitation(deps, H2, id)).toBe(false);
		expect(await invitationState(deps, token)).toBe('open');
		expect(await revokeInvitation(deps, H, id)).toBe(true);
		expect(await invitationState(deps, token)).toBe('unknown');
		await expect(acceptInvitation(deps, token, JOIN)).rejects.toBeInstanceOf(
			InvitationUnusableError
		);
		expect(await revokeInvitation(deps, H, id)).toBe(false);
	});

	it('cannot revoke a link that was already used', async () => {
		const { token } = await createInvitation(deps, inviter);
		const [{ id }] = await listOpenInvitations(deps, H);
		await acceptInvitation(deps, token, JOIN);

		expect(await revokeInvitation(deps, H, id)).toBe(false);
		expect(await invitationState(deps, token)).toBe('used');
	});

	it('refuses an unknown token', async () => {
		expect(await invitationState(deps, 'f'.repeat(48))).toBe('unknown');
		await expect(acceptInvitation(deps, 'f'.repeat(48), JOIN)).rejects.toBeInstanceOf(
			InvitationUnusableError
		);
	});

	it('keeps the link good when the email already has an account', async () => {
		const { token } = await createInvitation(deps, inviter);

		await expect(
			acceptInvitation(deps, token, { ...JOIN, email: 'andy@x.test' })
		).rejects.toBeInstanceOf(EmailTakenError);
		expect(await invitationState(deps, token)).toBe('open');
		await acceptInvitation(deps, token, JOIN);
		expect(await invitationState(deps, token)).toBe('used');
	});

	it('lists open links newest first with who made them', async () => {
		await createInvitation(deps, inviter);
		clock.advance(1000);
		await createInvitation(deps, inviter);

		const open = await listOpenInvitations(deps, H);
		expect(open.map((o) => o.id)).toEqual(['new-user', 'inv-1']);
		expect(open[0]).toMatchObject({ createdByName: 'Andy', createdAt: NOW + 1000 });
		expect(await listOpenInvitations(deps, H2)).toEqual([]);
	});
});
