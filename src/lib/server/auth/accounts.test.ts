import { describe, expect, it } from 'bun:test';
import { DEFAULT_LOCALE } from '../../i18n/locales';
import {
	changeBlurPrivate,
	changeLocale,
	registerFirstAdmin,
	SetupAlreadyDoneError,
	signInLocally,
	type AccountRepository,
	type AuthUser,
	type NewAdmin,
	type StoredCredentials,
	UnsupportedLocaleError
} from './accounts';
import { sequentialIds } from '../domain/testing';
import type { SessionRecord } from './session';
import { hashSessionToken } from './tokens';

function fakeRepo(seed: { user: AuthUser; passwordHash: string | null }[] = []) {
	const users = [...seed];
	let inserted: NewAdmin | null = null;
	const localeWrites: { userId: string; locale: string }[] = [];
	const blurWrites: { userId: string; on: boolean }[] = [];
	const repo: AccountRepository = {
		countUsers: async () => users.length,
		findCredentialsByEmail: async (email): Promise<StoredCredentials | null> => {
			const found = users.find((u) => u.user.email === email);
			return found ? { user: found.user, passwordHash: found.passwordHash } : null;
		},
		findById: async (id) => users.find((u) => u.user.id === id)?.user ?? null,
		insertHouseholdWithAdmin: async (data) => {
			if (users.length > 0) return false;
			inserted = data;
			users.push({ user: data.user, passwordHash: data.user.passwordHash });
			return true;
		},
		updateLocale: async (userId, locale) => {
			localeWrites.push({ userId, locale });
		},
		updateSelfContact: async () => {},
		updateBlurPrivate: async (userId, on) => {
			blurWrites.push({ userId, on });
		}
	};
	return {
		repo,
		localeWrites,
		blurWrites,
		get inserted() {
			return inserted;
		}
	};
}

const deps = (repo: AccountRepository) => ({
	accounts: repo,
	ids: sequentialIds('household-id', 'user-id'),
	hashPassword: async (pw: string) => `hashed:${pw}`,
	verifyPassword: async (hash: string, pw: string) => hash === `hashed:${pw}`,
	sessions: sessionDeps()
});

/** Sessions kept in memory; `currentHash` is what the account holds when the session is stored. */
function sessionDeps(currentHash = 'hashed:right') {
	const opened: SessionRecord[] = [];
	const unexpected = async () => {
		throw new Error('a local sign-in only stores a session for its password');
	};
	return {
		opened,
		clock: { now: () => 1_700_000_000_000 },
		generateToken: () => 'raw-token',
		sessions: {
			create: unexpected,
			createForPassword: async (session: SessionRecord, passwordHash: string) => {
				if (passwordHash !== currentHash) return false;
				opened.push(session);
				return true;
			},
			findById: unexpected,
			updateExpiry: unexpected,
			delete: unexpected
		}
	};
}

describe('registerFirstAdmin', () => {
	it('creates the household and a locked admin when no users exist', async () => {
		const f = fakeRepo();
		const admin = await registerFirstAdmin(deps(f.repo), {
			householdName: 'Pollari',
			name: 'Andy',
			email: 'andy@example.test',
			password: 'a-good-passphrase',
			locale: 'de'
		});

		expect(admin).toEqual({
			id: 'user-id',
			householdId: 'household-id',
			email: 'andy@example.test',
			name: 'Andy',
			role: 'admin',
			locale: 'de',
			selfContactId: null,
			blurPrivate: true
		});
		expect(f.inserted?.household).toEqual({ id: 'household-id', name: 'Pollari' });
		expect(f.inserted?.user.passwordHash).toBe('hashed:a-good-passphrase');
		expect(f.inserted?.user.role).toBe('admin');
		expect(f.inserted?.user.roleLocked).toBe(1); // break-glass admin
	});

	it('refuses to run once any user exists', async () => {
		const existing: AuthUser = {
			id: 'u0',
			householdId: 'h0',
			email: 'x@example.test',
			name: 'X',
			role: 'admin',
			locale: DEFAULT_LOCALE,
			selfContactId: null,
			blurPrivate: true
		};
		const f = fakeRepo([{ user: existing, passwordHash: 'hashed:x' }]);
		await expect(
			registerFirstAdmin(deps(f.repo), {
				householdName: 'H',
				name: 'N',
				email: 'n@example.test',
				password: 'pw',
				locale: DEFAULT_LOCALE
			})
		).rejects.toThrow(SetupAlreadyDoneError);
	});

	it('refuses the slower of two setups racing past the first check', async () => {
		const f = fakeRepo();
		const input = (email: string) => ({
			householdName: 'H',
			name: 'N',
			email,
			password: 'a-good-passphrase',
			locale: DEFAULT_LOCALE
		});
		const [first, second] = await Promise.allSettled([
			registerFirstAdmin(deps(f.repo), input('a@example.test')),
			registerFirstAdmin(deps(f.repo), input('b@example.test'))
		]);
		expect(first.status).toBe('fulfilled');
		expect(second.status).toBe('rejected');
		expect((second as PromiseRejectedResult).reason).toBeInstanceOf(SetupAlreadyDoneError);
	});
});

describe('signInLocally', () => {
	const user: AuthUser = {
		id: 'u1',
		householdId: 'h1',
		email: 'andy@example.test',
		name: 'Andy',
		role: 'admin',
		locale: DEFAULT_LOCALE,
		selfContactId: null,
		blurPrivate: true
	};

	it('opens a session of the account for correct credentials', async () => {
		const f = fakeRepo([{ user, passwordHash: 'hashed:right' }]);
		const sessions = sessionDeps();
		const opened = await signInLocally(
			{ ...deps(f.repo), sessions },
			{ email: user.email, password: 'right' }
		);
		expect(opened).toMatchObject({
			token: 'raw-token',
			session: { userId: 'u1', id: hashSessionToken('raw-token'), oidcIdToken: null }
		});
		expect(sessions.opened).toEqual([opened!.session]);
	});

	it('returns null when the password was removed while it was being verified', async () => {
		const f = fakeRepo([{ user, passwordHash: 'hashed:right' }]);
		const sessions = sessionDeps('hashed:another');
		expect(
			await signInLocally({ ...deps(f.repo), sessions }, { email: user.email, password: 'right' })
		).toBeNull();
		expect(sessions.opened).toEqual([]);
	});

	it('returns null for a wrong password', async () => {
		const f = fakeRepo([{ user, passwordHash: 'hashed:right' }]);
		expect(await signInLocally(deps(f.repo), { email: user.email, password: 'wrong' })).toBeNull();
	});

	it('returns null for an unknown email', async () => {
		const f = fakeRepo([{ user, passwordHash: 'hashed:right' }]);
		expect(await signInLocally(deps(f.repo), { email: 'nobody@x.test', password: 'x' })).toBeNull();
	});

	it('still verifies a hash for an unknown email and for an SSO-only user, so timing shows no account', async () => {
		const checked: string[] = [];
		const timed = (repo: AccountRepository) => ({
			...deps(repo),
			verifyPassword: async (hash: string) => {
				checked.push(hash);
				return false;
			}
		});
		const unknown = fakeRepo([{ user, passwordHash: null }]);
		await signInLocally(timed(unknown.repo), { email: 'nobody@x.test', password: 'x' });
		await signInLocally(timed(unknown.repo), { email: user.email, password: 'x' });
		expect(checked).toHaveLength(2);
		expect(checked.every((hash) => hash.startsWith('hashed:'))).toBe(true);
	});

	it('returns null for an SSO-only user with no password', async () => {
		const f = fakeRepo([{ user, passwordHash: null }]);
		expect(
			await signInLocally(deps(f.repo), { email: user.email, password: 'anything' })
		).toBeNull();
	});
});

describe('changeLocale', () => {
	const user: AuthUser = {
		id: 'u1',
		householdId: 'h1',
		email: 'andy@example.test',
		name: 'Andy',
		role: 'admin',
		locale: 'en',
		selfContactId: null,
		blurPrivate: true
	};

	it('stores a supported language and reports it back', async () => {
		const f = fakeRepo([{ user, passwordHash: null }]);
		expect(await changeLocale({ accounts: f.repo }, 'u1', 'de')).toBe('de');
		expect(f.localeWrites).toEqual([{ userId: 'u1', locale: 'de' }]);
	});

	it('refuses a language Stella does not speak, and writes nothing', async () => {
		const f = fakeRepo([{ user, passwordHash: null }]);
		await expect(changeLocale({ accounts: f.repo }, 'u1', 'fr')).rejects.toBeInstanceOf(
			UnsupportedLocaleError
		);
		expect(f.localeWrites).toEqual([]);
	});
});

describe('changeBlurPrivate', () => {
	it('stores the member’s choice either way and reports it back', async () => {
		const f = fakeRepo();
		expect(await changeBlurPrivate({ accounts: f.repo }, 'u1', false)).toBe(false);
		expect(await changeBlurPrivate({ accounts: f.repo }, 'u1', true)).toBe(true);
		expect(f.blurWrites).toEqual([
			{ userId: 'u1', on: false },
			{ userId: 'u1', on: true }
		]);
	});
});
