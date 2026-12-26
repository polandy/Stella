import { beforeEach, describe, expect, it } from 'bun:test';
import { isHttpError, isRedirect, type Cookies } from '@sveltejs/kit';
import { createLoginThrottle, LOGIN_LIMITS } from '#lib/server/auth/attempt-limiter.js';
import type { AuthServices } from '#lib/server/services/auth.js';
import type { AppServices } from '#lib/server/services/app-services.js';

// Sign-in methods are read off the services, so the refusal is testable without the process-wide configuration.
const { actions } = await import('./+page.server');

let verified: string[];
let throttle = createLoginThrottle({ now: () => 0 });
let headers: Record<string, string>;

// With `known`, that e-mail exists and `secret-password` is its password.
function servicesWith(local: boolean, known?: string): AppServices {
	const auth: Pick<AuthServices, 'methods' | 'accountDeps' | 'loginThrottle' | 'sessionDeps'> = {
		methods: { local, oidc: true },
		loginThrottle: throttle,
		sessionDeps: {
			clock: { now: () => 0 },
			sessions: { createForPassword: async () => true }
		} as unknown as AuthServices['sessionDeps'],
		accountDeps: {
			accounts: {
				findCredentialsByEmail: async (email: string) => {
					verified.push(email);
					return email === known ? { user: { id: 'u1' }, passwordHash: 'good' } : null;
				}
			},
			hashPassword: async () => 'decoy-hash',
			verifyPassword: async (hash: string) => hash === 'good'
		} as unknown as AuthServices['accountDeps']
	};
	return { auth: auth as AuthServices } as AppServices;
}

async function postLogin(
	services: AppServices,
	{ email = 'ada@example.test', address = '10.0.0.1' } = {}
): Promise<unknown> {
	const form = new FormData();
	form.set('email', email);
	form.set('password', 'secret-password');
	const event = {
		request: new Request('http://localhost/login', { method: 'POST', body: form }),
		cookies: { set: () => {} } as unknown as Cookies,
		getClientAddress: () => address,
		setHeaders: (h: Record<string, string>) => Object.assign(headers, h),
		locals: { services, locale: 'en' }
	};
	try {
		return await actions.default(event as unknown as Parameters<typeof actions.default>[0]);
	} catch (thrown) {
		if (isHttpError(thrown) || isRedirect(thrown)) return thrown;
		throw thrown;
	}
}

describe('POST /login', () => {
	beforeEach(() => {
		throttle = createLoginThrottle({ now: () => 0 });
		headers = {};
	});

	it('refuses with 404 and never checks a password when local sign-in is off', async () => {
		verified = [];
		const answer = await postLogin(servicesWith(false));
		expect(isHttpError(answer) && answer.status).toBe(404);
		expect(verified).toEqual([]);
	});

	it('checks the credentials when local sign-in is on', async () => {
		verified = [];
		const answer = (await postLogin(servicesWith(true))) as { status: number };
		expect(answer.status).toBe(400);
		expect(verified).toEqual(['ada@example.test']);
	});

	it('answers 429 with Retry-After once the account has failed too often, without checking the password', async () => {
		verified = [];
		const services = servicesWith(true);
		for (let i = 0; i < LOGIN_LIMITS.account; i++) await postLogin(services);
		expect(verified).toHaveLength(LOGIN_LIMITS.account);

		const answer = (await postLogin(services)) as { status: number };
		expect(answer.status).toBe(429);
		expect(headers['Retry-After']).toBe(String(LOGIN_LIMITS.windowMs / 1000));
		expect(verified).toHaveLength(LOGIN_LIMITS.account);
	});

	it('answers 429 once one address has failed too often, for an account it never tried', async () => {
		verified = [];
		const services = servicesWith(true);
		for (let i = 0; i < LOGIN_LIMITS.address; i++) {
			await postLogin(services, { email: `user${i}@example.test`, address: '10.0.0.7' });
		}
		const answer = (await postLogin(services, {
			email: 'fresh@example.test',
			address: '10.0.0.7'
		})) as { status: number };
		expect(answer.status).toBe(429);
		expect(verified).toHaveLength(LOGIN_LIMITS.address);
		// Another address is not affected.
		const other = (await postLogin(services, {
			email: 'fresh@example.test',
			address: '10.0.0.8'
		})) as { status: number };
		expect(other.status).toBe(400);
	});

	it('a successful sign-in clears the account counter, so earlier failures do not add up', async () => {
		const services = servicesWith(true, 'ada@example.test');
		const wrong = servicesWith(true);
		for (let i = 0; i < LOGIN_LIMITS.account - 1; i++) await postLogin(wrong);
		expect(isRedirect(await postLogin(services))).toBe(true);
		for (let i = 0; i < LOGIN_LIMITS.account - 1; i++) await postLogin(wrong);
		// Without the clear, eight failures would already block; now the fifth is still a plain 400.
		expect(((await postLogin(wrong)) as { status: number }).status).toBe(400);
		expect(((await postLogin(wrong)) as { status: number }).status).toBe(429);
	});
});
