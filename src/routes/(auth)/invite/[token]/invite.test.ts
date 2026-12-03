import { beforeEach, describe, expect, it } from 'bun:test';
import type { Cookies } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { SESSION_COOKIE } from '#lib/server/auth/cookies.js';
import { createTranslator } from '#lib/i18n/translate.js';
import {
	createInvitation,
	INVITATION_TTL_MS,
	type InvitationDeps
} from '#lib/server/auth/invitations.js';
import { createDrizzleInvitationRepository } from '#lib/server/db/invitation-repository.js';
import * as schema from '#lib/server/db/schema/index.js';
import { fixedClock, sequentialIds, type FixedClock } from '#lib/server/domain/testing/index.js';
import { ADMIN, H, removalDb } from '#lib/server/domain/testing/removal-db.js';
import { answerOf, formOf, routeEvent, type FakeServices } from '#lib/server/testing/index.js';
import { actions, load } from './+page.server';

// The link is the credential: open, it makes an account and signs it in; expired, used, revoked or unknown it makes nothing (docs/dev/02 §2.1).

const NOW = 1_760_000_000_000;
const en = createTranslator('en');
const GOOD = { name: 'Zoe', email: 'zoe@x.test', password: 'a-good-passphrase' };

let db: ReturnType<typeof removalDb>['db'];
let clock: FixedClock;
let invitationDeps: InvitationDeps;
let services: FakeServices;
let localSignIn: boolean;
let sessions: string[];
let cookieNames: string[];

beforeEach(() => {
	({ db } = removalDb());
	clock = fixedClock(NOW);
	localSignIn = true;
	sessions = [];
	cookieNames = [];
	invitationDeps = {
		invitations: createDrizzleInvitationRepository(db),
		hashPassword: async (pw) => `hashed:${pw}`,
		clock,
		ids: sequentialIds('inv-1', 'zoe', 'inv-2', 'zoe-2')
	};
	services = {
		auth: {
			get methods() {
				return { local: localSignIn, oidc: false };
			},
			invitationDeps,
			sessionDeps: {
				clock,
				sessions: {
					create: async (row: { userId: string }) => void sessions.push(row.userId)
				}
			} as never
		}
	};
});

const link = async () =>
	(await createInvitation(invitationDeps, { id: ADMIN, householdId: H })).token;
const stateOf = async (token: string) =>
	(
		(await answerOf(load(routeEvent({ services, user: null, params: { token } })))) as {
			data: { state: string };
		}
	).data.state;
const join = (token: string, fields: Record<string, string> = GOOD) =>
	answerOf(
		actions.default({
			...routeEvent<Parameters<typeof actions.default>[0]>({
				services,
				user: null,
				params: { token },
				form: formOf(fields)
			}),
			cookies: { set: (name: string) => void cookieNames.push(name) } as unknown as Cookies
		})
	);

describe('load', () => {
	it('tells an open link from an expired, used or unknown one', async () => {
		const token = await link();
		expect(await stateOf(token)).toBe('open');
		clock.advance(INVITATION_TTL_MS);
		expect(await stateOf(token)).toBe('expired');
		expect(await stateOf('0'.repeat(48))).toBe('unknown');
	});

	it('sends someone already signed in to the app', async () => {
		const token = await link();
		const answer = await answerOf(load(routeEvent({ services, params: { token } })));
		expect(answer).toMatchObject({ kind: 'redirect', location: '/' });
	});

	it('answers 404 while local sign-in is off', async () => {
		localSignIn = false;
		expect(
			await answerOf(load(routeEvent({ services, user: null, params: { token: await link() } })))
		).toMatchObject({ kind: 'error', status: 404 });
	});
});

describe('joining', () => {
	it('creates the member, signs them in and goes to the app', async () => {
		const token = await link();

		expect(await join(token)).toMatchObject({ kind: 'redirect', status: 303, location: '/' });
		expect(sessions).toEqual(['zoe']);
		expect(cookieNames).toEqual([SESSION_COOKIE]);
		expect(db.select().from(schema.user).where(eq(schema.user.id, 'zoe')).get()).toMatchObject({
			householdId: H,
			email: 'zoe@x.test',
			role: 'member'
		});
	});

	it('refuses the same link a second time, making no second account', async () => {
		const token = await link();
		await join(token);

		expect(await join(token, { ...GOOD, email: 'zoe2@x.test' })).toEqual({
			kind: 'fail',
			status: 410,
			data: { error: en('auth.invite.unusable') }
		});
		expect(db.select().from(schema.user).where(eq(schema.user.email, 'zoe2@x.test')).all()).toEqual(
			[]
		);
	});

	it('refuses an expired link', async () => {
		const token = await link();
		clock.advance(INVITATION_TTL_MS);

		expect(await join(token)).toMatchObject({ kind: 'fail', status: 410 });
		expect(sessions).toEqual([]);
	});

	it('refuses a revoked link', async () => {
		const token = await link();
		db.delete(schema.invitation).run();

		expect(await join(token)).toMatchObject({ kind: 'fail', status: 410 });
		expect(sessions).toEqual([]);
	});

	it('says an email already in use, keeping the link good', async () => {
		const token = await link();

		expect(await join(token, { ...GOOD, email: 'andy@x.test' })).toEqual({
			kind: 'fail',
			status: 409,
			data: { error: en('auth.invite.emailTaken') }
		});
		expect(await join(token)).toMatchObject({ kind: 'redirect' });
	});

	it('names what is wrong with the form, claiming nothing', async () => {
		const token = await link();

		expect(await join(token, { ...GOOD, password: 'short' })).toEqual({
			kind: 'fail',
			status: 400,
			data: { error: en('auth.setup.needPassword') }
		});
		expect(await join(token, { ...GOOD, name: '  ' })).toEqual({
			kind: 'fail',
			status: 400,
			data: { error: en('auth.setup.needName') }
		});
		expect(await stateOf(token)).toBe('open');
	});

	it('answers 404 while local sign-in is off', async () => {
		localSignIn = false;
		expect(await join(await link())).toMatchObject({ kind: 'error', status: 404 });
	});
});
