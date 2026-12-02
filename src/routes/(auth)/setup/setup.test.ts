import { beforeEach, describe, expect, it } from 'bun:test';
import { isRedirect, type Cookies } from '@sveltejs/kit';
import { createSetupAttempts, LOGIN_LIMITS } from '#lib/server/auth/attempt-limiter.js';
import type { AppServices } from '#lib/server/services/app-services.js';

const token = 's3cret-token';
let registered = 0;
let headers: Record<string, string>;

const { actions } = await import('./+page.server');

let nowMs = 0;
const services = {
	auth: {
		setupAttempts: createSetupAttempts({ now: () => nowMs }),
		setupToken: token,
		accountDeps: {
			accounts: {
				countUsers: async () => 0,
				insertHouseholdWithAdmin: async () => {
					registered += 1;
					return true;
				}
			},
			ids: { next: () => 'id' },
			hashPassword: async () => 'hash'
		},
		sessionDeps: {
			clock: { now: () => 0 },
			sessions: { create: async () => {} }
		}
	}
} as unknown as AppServices;

async function postSetup(given: string | null, address = '10.0.0.1'): Promise<{ status?: number }> {
	const form = new FormData();
	form.set('householdName', 'Pollari');
	form.set('name', 'Andy');
	form.set('email', 'andy@example.test');
	form.set('password', 'a-good-passphrase');
	if (given !== null) form.set('setupToken', given);
	const event = {
		request: new Request('http://localhost/setup', { method: 'POST', body: form }),
		cookies: { set: () => {} } as unknown as Cookies,
		getClientAddress: () => address,
		setHeaders: (h: Record<string, string>) => Object.assign(headers, h),
		locals: { services, locale: 'en' }
	};
	try {
		return (await actions.default(event as unknown as Parameters<typeof actions.default>[0])) as {
			status?: number;
		};
	} catch (thrown) {
		if (isRedirect(thrown)) return { status: thrown.status };
		throw thrown;
	}
}

describe('POST /setup with a setup token configured', () => {
	beforeEach(() => {
		registered = 0;
		headers = {};
	});

	it('creates the admin with the right token', async () => {
		expect((await postSetup(token, '10.0.0.5')).status).toBe(303);
		expect(registered).toBe(1);
	});

	it('refuses a missing and a wrong token with 403 and creates nothing', async () => {
		expect((await postSetup(null)).status).toBe(403);
		expect((await postSetup('wrong')).status).toBe(403);
		expect(registered).toBe(0);
	});

	it('answers 429 with Retry-After after too many wrong tokens from one address, even for the right one', async () => {
		for (let i = 0; i < LOGIN_LIMITS.address; i++) await postSetup('wrong', '10.0.0.9');
		expect((await postSetup(token, '10.0.0.9')).status).toBe(429);
		expect(Number(headers['Retry-After'])).toBeGreaterThan(0);
		expect(Number(headers['Retry-After'])).toBeLessThanOrEqual(LOGIN_LIMITS.windowMs / 1000);
		expect(registered).toBe(0);
	});

	it('lets the address try again once the window has passed', async () => {
		for (let i = 0; i < LOGIN_LIMITS.address; i++) await postSetup('wrong', '10.0.0.8');
		expect((await postSetup(token, '10.0.0.8')).status).toBe(429);
		nowMs += LOGIN_LIMITS.windowMs;
		expect((await postSetup(token, '10.0.0.8')).status).toBe(303);
		expect(registered).toBe(1);
	});
});

describe('setup load', () => {
	const load = async (setupToken: string) => {
		const { load } = await import('./+page.server');
		const locals = {
			user: null,
			services: { auth: { setupToken, accounts: { countUsers: async () => 0 } } }
		};
		return load({ locals } as unknown as Parameters<typeof load>[0]);
	};

	it('asks for the token only when one is configured', async () => {
		expect(await load('s3cret')).toEqual({ tokenRequired: true });
		expect(await load('')).toEqual({ tokenRequired: false });
	});
});
