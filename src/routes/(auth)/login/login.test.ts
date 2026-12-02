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

function servicesWith(local: boolean): AppServices {
	const auth: Pick<AuthServices, 'methods' | 'accountDeps' | 'loginThrottle'> = {
		methods: { local, oidc: true },
		loginThrottle: throttle,
		accountDeps: {
			accounts: {
				findCredentialsByEmail: async (email: string) => {
					verified.push(email);
					return null;
				}
			},
			hashPassword: async () => 'decoy-hash',
			verifyPassword: async () => false
		} as unknown as AuthServices['accountDeps']
	};
	return { auth: auth as AuthServices } as AppServices;
}

async function postLogin(services: AppServices): Promise<unknown> {
	const form = new FormData();
	form.set('email', 'ada@example.test');
	form.set('password', 'secret-password');
	const event = {
		request: new Request('http://localhost/login', { method: 'POST', body: form }),
		cookies: {} as Cookies,
		getClientAddress: () => '10.0.0.1',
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
});
