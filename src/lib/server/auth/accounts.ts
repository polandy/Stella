import { isLocale, type Locale } from '../../i18n/locales';
import type { Role } from '../domain/household/role';
import type { IdGenerator } from '../id';
import { newSession, type SessionDeps, type SessionRecord } from './session';

// Account use-cases: first-run admin registration and local authentication (docs/dev/02 §2.1), over the AccountRepository port.

export type { Role };

/** The identity fields safe to carry around the app, never the password hash. */
export interface AuthUser {
	id: string;
	householdId: string;
	email: string;
	name: string;
	role: Role;
	/** Null while they have not picked one. */
	locale: Locale | null;
	/** The contact this user *is*, or null while they have not said (docs/dev/02 §2.1.3). */
	selfContactId: string | null;
	/** *Blur my private entries* (docs/dev/02 §2.10.1): on until the member turns it off. */
	blurPrivate: boolean;
}

export interface StoredCredentials {
	user: AuthUser;
	passwordHash: string | null;
}

export interface NewAdmin {
	household: { id: string; name: string };
	user: AuthUser & { roleLocked: number; passwordHash: string };
}

/** Persistence port for accounts; a Drizzle adapter implements it. */
export interface AccountRepository {
	countUsers(): Promise<number>;
	findCredentialsByEmail(email: string): Promise<StoredCredentials | null>;
	findById(id: string): Promise<AuthUser | null>;
	/** Atomically create the household and its first admin, only while no account exists; false when another setup got there first. */
	insertHouseholdWithAdmin(data: NewAdmin): Promise<boolean>;
	updateLocale(userId: string, locale: Locale): Promise<void>;
	/** Persist which contact the user is, or clear it with `null` (docs/dev/02 §2.1.3). */
	updateSelfContact(userId: string, contactId: string | null): Promise<void>;
	updateBlurPrivate(userId: string, on: boolean): Promise<void>;
}

export interface AccountDeps {
	accounts: AccountRepository;
	ids: IdGenerator;
	hashPassword: (password: string) => Promise<string>;
	verifyPassword: (hash: string, password: string) => Promise<boolean>;
}

export interface FirstAdminInput {
	householdName: string;
	name: string;
	email: string;
	password: string;
	/** The language the setup form was filled in, kept as the admin's preference. */
	locale: Locale;
}

/** Thrown when a language outside `LOCALES` is offered for a profile. */
export class UnsupportedLocaleError extends Error {
	constructor(readonly requested: string) {
		super(`Unsupported locale: ${requested}`);
		this.name = 'UnsupportedLocaleError';
	}
}

/** Change a user's language (docs/dev/02 §2.19); an unsupported one throws `UnsupportedLocaleError` rather than leaving the interface silently English. */
export async function changeLocale(
	deps: Pick<AccountDeps, 'accounts'>,
	userId: string,
	locale: string
): Promise<Locale> {
	if (!isLocale(locale)) throw new UnsupportedLocaleError(locale);
	await deps.accounts.updateLocale(userId, locale);
	return locale;
}

/** Turn *Blur my private entries* on or off (docs/dev/02 §2.10.1): the member's own display preference, nothing anyone else sees changes. */
export async function changeBlurPrivate(
	deps: Pick<AccountDeps, 'accounts'>,
	userId: string,
	on: boolean
): Promise<boolean> {
	await deps.accounts.updateBlurPrivate(userId, on);
	return on;
}

/** First-run setup asked for when an account already exists. */
export class SetupAlreadyDoneError extends Error {
	constructor() {
		super('Setup has already been completed: a user already exists.');
		this.name = 'SetupAlreadyDoneError';
	}
}

/** Create the household and its first admin while no users exist; `roleLocked`, so IdP group-sync never demotes this break-glass account (docs/dev/02 §2.1.2). */
export async function registerFirstAdmin(
	deps: AccountDeps,
	input: FirstAdminInput
): Promise<AuthUser> {
	if ((await deps.accounts.countUsers()) > 0) throw new SetupAlreadyDoneError();

	const household = { id: deps.ids.next(), name: input.householdName };
	const user: AuthUser = {
		id: deps.ids.next(),
		householdId: household.id,
		email: input.email,
		name: input.name,
		role: 'admin',
		locale: input.locale,
		selfContactId: null,
		blurPrivate: true
	};
	const passwordHash = await deps.hashPassword(input.password);

	// Hashing takes a while: a second setup may have passed the check above meanwhile.
	const inserted = await deps.accounts.insertHouseholdWithAdmin({
		household,
		user: { ...user, roleLocked: 1, passwordHash }
	});
	if (!inserted) throw new SetupAlreadyDoneError();

	return user;
}

export interface LoginInput {
	email: string;
	password: string;
}

// A real hash to verify against when there is none to check, so an unknown email costs the same time as a wrong password.
const decoyHashes = new WeakMap<AccountDeps['hashPassword'], Promise<string>>();
function decoyHash(deps: AccountDeps): Promise<string> {
	let hash = decoyHashes.get(deps.hashPassword);
	if (!hash) {
		hash = deps.hashPassword(crypto.randomUUID());
		decoyHashes.set(deps.hashPassword, hash);
	}
	return hash;
}

/** The opened session, or null for a wrong password, an unknown email, an SSO-only account, or a password removed while it was being verified (docs/dev/02 §2.1.2). */
export async function signInLocally(
	deps: AccountDeps & { sessions: SessionDeps },
	input: LoginInput
): Promise<{ token: string; session: SessionRecord } | null> {
	const credentials = await deps.accounts.findCredentialsByEmail(input.email);
	if (!credentials || credentials.passwordHash === null) {
		await deps.verifyPassword(await decoyHash(deps), input.password);
		return null;
	}
	if (!(await deps.verifyPassword(credentials.passwordHash, input.password))) return null;
	const opened = newSession(deps.sessions, credentials.user.id);
	const stored = await deps.sessions.sessions.createForPassword(
		opened.session,
		credentials.passwordHash
	);
	return stored ? opened : null;
}
