import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { createTranslator } from '#lib/i18n/translate.js';
import type { AuthUser } from '#lib/server/auth/accounts.js';
import { createDrizzleInvitationRepository } from '#lib/server/db/invitation-repository.js';
import { createDrizzleMemberAccountRepository } from '#lib/server/db/member-account-repository.js';
import * as schema from '#lib/server/db/schema/index.js';
import { fixedClock, sequentialIds } from '#lib/server/domain/testing/index.js';
import {
	ADMIN,
	AUTHOR,
	H,
	MEMBER as MIA,
	removalDb
} from '#lib/server/domain/testing/removal-db.js';
import { answerOf, formOf, routeEvent, type FakeServices } from '#lib/server/testing/index.js';
import { actions, load } from './+page.server';

const inviting = (user: AuthUser) =>
	answerOf(actions.invite(routeEvent({ services, user, url: '/settings/members' })));

const revoking = (user: AuthUser, invitationId: string) =>
	answerOf(
		actions.revoke(
			routeEvent({ services, user, url: '/settings/members', form: formOf({ invitationId }) })
		)
	);

// `remove` is an admin's, never on themselves, a member already gone read as done; `restore` likewise (docs/dev/02 §2.1).

const NOW = 1_760_000_000_000;
const en = createTranslator('en');

const asUser = (id: string, name: string, role: AuthUser['role']): AuthUser => ({
	id,
	householdId: H,
	email: `${id}@x.test`,
	name,
	role,
	locale: null,
	selfContactId: null,
	blurPrivate: true
});
const andy = asUser(ADMIN, 'Andy', 'admin');
const mia = asUser(MIA, 'Mia', 'member');

let services: FakeServices;
let localSignIn = true;
let db: ReturnType<typeof removalDb>['db'];

beforeEach(() => {
	({ db } = removalDb());
	localSignIn = true;
	services = {
		auth: {
			get methods() {
				return { local: localSignIn, oidc: false };
			},
			invitationDeps: {
				invitations: createDrizzleInvitationRepository(db),
				hashPassword: async (pw) => pw,
				clock: fixedClock(NOW),
				ids: sequentialIds('inv-1', 'inv-2')
			}
		},
		household: {
			memberAccountDeps: {
				accounts: createDrizzleMemberAccountRepository(db),
				ids: sequentialIds('log-1', 'log-2'),
				clock: fixedClock(NOW)
			}
		}
	};
});

const removing = (user: AuthUser, memberId: string) =>
	answerOf(
		actions.remove(
			routeEvent({ services, user, url: '/settings/members', form: formOf({ memberId }) })
		)
	);

const restoring = (user: AuthUser, memberId: string) =>
	answerOf(
		actions.restore(
			routeEvent({ services, user, url: '/settings/members', form: formOf({ memberId }) })
		)
	);

describe('load', () => {
	it('lists the members for a member, the viewer first, with nothing to remove', async () => {
		const answer = await answerOf(load(routeEvent({ services, user: mia })));

		expect(answer).toMatchObject({
			kind: 'data',
			data: { isAdmin: false, former: [], previews: {}, restorePreviews: {} }
		});
		const data = (answer as { data: { current: { name: string }[] } }).data;
		expect(data.current.map((m) => m.name)).toEqual(['Mia', 'Andy', 'Nina']);
	});

	it('gives an admin what removing each other member would leave behind', async () => {
		const answer = await answerOf(load(routeEvent({ services, user: andy })));

		const data = (answer as { data: { previews: Record<string, { name: string }> } }).data;
		expect(Object.keys(data.previews).sort()).toEqual([AUTHOR, MIA].sort());
		expect(data.previews[AUTHOR]).toMatchObject({ name: 'Nina', privateRecords: 0 });
	});

	it('gives an admin what restoring each former member would bring back, a member nothing', async () => {
		await removing(andy, AUTHOR);

		const forAndy = await answerOf(load(routeEvent({ services, user: andy })));
		const forMia = await answerOf(load(routeEvent({ services, user: mia })));

		const restorePreviews = (a: unknown) =>
			(a as { data: { restorePreviews: Record<string, { name: string }> } }).data.restorePreviews;
		expect(Object.keys(restorePreviews(forAndy))).toEqual([AUTHOR]);
		expect(restorePreviews(forAndy)[AUTHOR]).toMatchObject({ name: 'Nina', privateRecords: 0 });
		expect(restorePreviews(forMia)).toEqual({});
	});
});

describe('remove', () => {
	it('removes the member, and the page lists them among the former members', async () => {
		expect(await removing(andy, AUTHOR)).toEqual({ kind: 'data', data: { removed: AUTHOR } });

		const after = await answerOf(load(routeEvent({ services, user: andy })));
		const data = (after as { data: { former: { id: string }[] } }).data;
		expect(data.former.map((m) => m.id)).toEqual([AUTHOR]);
	});

	it('refuses a member with the admin-only 403, removing nobody', async () => {
		expect(await removing(mia, AUTHOR)).toEqual({
			kind: 'error',
			status: 403,
			message: en('errors.admin.only')
		});
		expect(
			db.select().from(schema.user).where(eq(schema.user.id, AUTHOR)).get()?.removedAt
		).toBeNull();
	});

	it('refuses an admin removing themselves, in their language', async () => {
		expect(await removing(andy, ADMIN)).toEqual({
			kind: 'fail',
			status: 400,
			data: { error: en('errors.member.notYourself') }
		});
	});

	it('answers a member already removed with 404, which the page reads as done', async () => {
		await removing(andy, AUTHOR);
		expect(await removing(andy, AUTHOR)).toEqual({
			kind: 'fail',
			status: 404,
			data: { removed: AUTHOR }
		});
	});

	it('refuses a form the page would never post', async () => {
		const answer = await answerOf(
			actions.remove(routeEvent({ services, user: andy, form: formOf({}) }))
		);
		expect(answer).toEqual({
			kind: 'fail',
			status: 400,
			data: { error: en('errors.form.checkAndRetry') }
		});
	});
});

describe('restore', () => {
	it('restores the former member, and the page lists them among the current members', async () => {
		await removing(andy, AUTHOR);

		expect(await restoring(andy, AUTHOR)).toEqual({ kind: 'data', data: { restored: AUTHOR } });

		const after = await answerOf(load(routeEvent({ services, user: andy })));
		const data = (after as { data: { current: { id: string }[]; former: unknown[] } }).data;
		expect(data.current.map((m) => m.id)).toContain(AUTHOR);
		expect(data.former).toEqual([]);
	});

	it('refuses a member with the admin-only 403, restoring nobody', async () => {
		await removing(andy, AUTHOR);
		expect(await restoring(mia, AUTHOR)).toEqual({
			kind: 'error',
			status: 403,
			message: en('errors.admin.only')
		});
		expect(db.select().from(schema.user).where(eq(schema.user.id, AUTHOR)).get()?.removedAt).toBe(
			NOW
		);
	});

	it('answers a member already back with 404, which the page reads as done', async () => {
		expect(await restoring(andy, AUTHOR)).toEqual({
			kind: 'fail',
			status: 404,
			data: { restored: AUTHOR }
		});
	});

	it('refuses a form the page would never post', async () => {
		const answer = await answerOf(
			actions.restore(routeEvent({ services, user: andy, form: formOf({}) }))
		);
		expect(answer).toEqual({
			kind: 'fail',
			status: 400,
			data: { error: en('errors.form.checkAndRetry') }
		});
	});
});

describe('invite', () => {
	const openIds = async (user: AuthUser) =>
		(
			(await answerOf(load(routeEvent({ services, user })))) as {
				data: { invitations: { id: string }[] };
			}
		).data.invitations.map((i) => i.id);

	it('makes a link that expires in a week and lists it for admins only', async () => {
		const answer = await inviting(andy);

		expect(answer).toMatchObject({
			kind: 'data',
			data: { invited: { expiresAt: NOW + 604_800_000 } }
		});
		const path = (answer as { data: { invited: { path: string } } }).data.invited.path;
		expect(path).toMatch(/^\/invite\/[0-9a-f]{48}$/);
		expect(await openIds(andy)).toEqual(['inv-1']);
		expect(await openIds(mia)).toEqual([]);
	});

	it('refuses a member with the admin-only 403, making no link', async () => {
		expect(await inviting(mia)).toEqual({
			kind: 'error',
			status: 403,
			message: en('errors.admin.only')
		});
		expect(db.select().from(schema.invitation).all()).toEqual([]);
	});

	it('answers 404 while local sign-in is off, and offers no invite then', async () => {
		localSignIn = false;

		expect(await inviting(andy)).toMatchObject({ kind: 'error', status: 404 });
		const data = (
			(await answerOf(load(routeEvent({ services, user: andy })))) as {
				data: { inviteEnabled: boolean };
			}
		).data;
		expect(data.inviteEnabled).toBe(false);
	});
});

describe('revoke', () => {
	it('revokes an open link; revoking it again reads as done with 404', async () => {
		await inviting(andy);

		expect(await revoking(andy, 'inv-1')).toEqual({ kind: 'data', data: { revoked: 'inv-1' } });
		expect(db.select().from(schema.invitation).all()).toEqual([]);
		expect(await revoking(andy, 'inv-1')).toEqual({
			kind: 'fail',
			status: 404,
			data: { revoked: 'inv-1' }
		});
	});

	it('refuses a member with the admin-only 403, keeping the link', async () => {
		await inviting(andy);

		expect(await revoking(mia, 'inv-1')).toEqual({
			kind: 'error',
			status: 403,
			message: en('errors.admin.only')
		});
		expect(db.select().from(schema.invitation).all()).toHaveLength(1);
	});

	it('refuses a form the page would never post', async () => {
		const answer = await answerOf(
			actions.revoke(routeEvent({ services, user: andy, form: formOf({}) }))
		);
		expect(answer).toEqual({
			kind: 'fail',
			status: 400,
			data: { error: en('errors.form.checkAndRetry') }
		});
	});
});
