import { TranslatableError } from '../../i18n/translatable';
import { phrase } from '../../i18n/phrase';
import type { Clock } from '../clock';
import type { IdGenerator } from '../id';
import { generateSessionToken, hashSessionToken } from './tokens';

// A token is its member, and signs in to `/api/v1/` only (docs/dev/02 §2.16.1); stored as SHA-256 like a session, but shown once, named, with a fixed last day.

/** Where the API lives; the only paths a token signs in to. */
export const API_PATH_PREFIX = '/api/v1/';

/** What every token starts with, so a leaked one is recognisable for what it is. */
const TOKEN_PREFIX = 'stella_';

const DAY_MS = 24 * 60 * 60 * 1000;

export const API_TOKEN_LIFETIMES_DAYS = [30, 90, 365] as const;
export type ApiTokenLifetime = (typeof API_TOKEN_LIFETIMES_DAYS)[number];

/** The lifetime the form offers first: long enough for a one-off job, short enough to lapse. */
export const API_TOKEN_DEFAULT_LIFETIME_DAYS: ApiTokenLifetime = 90;

/** The longest name a token may carry; it labels a row, it is not a note. */
export const API_TOKEN_NAME_MAX = 80;

/** The API, or only its member's calendar feed (docs/dev/02 §2.13.4); neither opens the other's door. */
export type TokenScope = 'api' | 'calendar';

/** What an API token may do (docs/dev/02 §2.16.1): `read` only reads, `full` also writes as its member. */
export const API_TOKEN_ACCESS = ['read', 'full'] as const;
export type ApiAccess = (typeof API_TOKEN_ACCESS)[number];

/** Whether a token of `access` may write; no token at all may not. */
export function mayWrite(access: ApiAccess | null | undefined): boolean {
	return access === 'full';
}

/** What the form offers first: a client that only answers questions needs no more. */
export const API_TOKEN_DEFAULT_ACCESS: ApiAccess = 'read';

/** Whom an API token signs in, and what it may do there. */
export interface ApiTokenIdentity {
	userId: string;
	access: ApiAccess;
}

/** A stored token. `tokenHash` is the SHA-256 of the secret, never the secret. */
export interface ApiTokenRecord {
	id: string;
	userId: string;
	name: string;
	tokenHash: string;
	scope: TokenScope;
	/** A calendar link only reads. */
	access: ApiAccess;
	createdAt: number;
	/** The fixed last day; null for a calendar link, which lasts until revoked. */
	expiresAt: number | null;
	lastUsedAt: number | null;
}

export interface ApiTokenSummary {
	id: string;
	name: string;
	access: ApiAccess;
	createdAt: number;
	expiresAt: number;
	lastUsedAt: number | null;
}

/** Persistence port for tokens; a Drizzle adapter implements it. */
export interface ApiTokenRepository {
	/** Inserts it only while `sessionId` is a session of the record's member, as one change; false otherwise. */
	insert(record: ApiTokenRecord, sessionId: string): Promise<boolean>;
	findByHash(tokenHash: string): Promise<ApiTokenRecord | null>;
	/** The member's tokens of one scope, newest first. */
	listForUser(userId: string, scope: TokenScope): Promise<ApiTokenRecord[]>;
	/** Deletes the token if it is this member's and of this scope; false when there was none. */
	deleteForUser(userId: string, scope: TokenScope, id: string): Promise<boolean>;
	/** Deletes every token of this scope the member holds; false when there were none. */
	deleteScopeForUser(userId: string, scope: TokenScope): Promise<boolean>;
	/** Deletes the member's tokens of the record's scope and inserts it, as one change and on `insert`'s condition; false changed nothing. */
	replaceForUser(record: ApiTokenRecord, sessionId: string): Promise<boolean>;
	touch(id: string, at: number): Promise<void>;
}

export interface ApiTokenDeps {
	tokens: ApiTokenRepository;
	clock: Clock;
	ids: IdGenerator;
	/** The random part of a new token; injectable so a test knows what it is. */
	generateSecret?: () => string;
}

/** Thrown when a token is asked for without a name to tell it by. */
export class EmptyApiTokenNameError extends TranslatableError {
	constructor() {
		super(phrase('errors.apiToken.emptyName'), 'EmptyApiTokenNameError');
	}
}

/** Who asks for a token, and the session they ask from. */
export interface TokenRequester {
	userId: string;
	sessionId: string;
}

/** Thrown when the asking session ended while the request ran, so no token outlives it (docs/dev/02 §2.1.2). */
export class SessionEndedError extends Error {
	constructor() {
		super('The session that asked for this token has ended.');
		this.name = 'SessionEndedError';
	}
}

/** The returned `token` is the only time the secret is seen; it is random, so a fast hash stores it safely. */
export async function issueRandomApiToken(
	deps: ApiTokenDeps,
	{ userId, sessionId }: TokenRequester,
	input: { name: string; lifetimeDays: ApiTokenLifetime; access: ApiAccess }
): Promise<{ id: string; token: string }> {
	const name = input.name.trim();
	if (name === '') throw new EmptyApiTokenNameError();
	const token = TOKEN_PREFIX + (deps.generateSecret ?? generateSessionToken)();
	const now = deps.clock.now();
	const id = deps.ids.next();
	const record: ApiTokenRecord = {
		id,
		userId,
		name,
		tokenHash: hashSessionToken(token),
		scope: 'api',
		access: input.access,
		createdAt: now,
		expiresAt: now + input.lifetimeDays * DAY_MS,
		lastUsedAt: null
	};
	if (!(await deps.tokens.insert(record, sessionId))) throw new SessionEndedError();
	return { id, token };
}

/** The member a token acts as and what it may do, or null when it is unknown, withdrawn or past its day. */
export async function authenticateApiToken(
	deps: ApiTokenDeps,
	token: string
): Promise<ApiTokenIdentity | null> {
	if (!token.startsWith(TOKEN_PREFIX)) return null;
	const record = await deps.tokens.findByHash(hashSessionToken(token));
	if (!record || record.scope !== 'api' || record.expiresAt === null) return null;
	const now = deps.clock.now();
	if (now >= record.expiresAt) return null;
	await deps.tokens.touch(record.id, now);
	return { userId: record.userId, access: record.access };
}

/** A member's own tokens, without anything that signs in. */
export async function listApiTokens(
	deps: ApiTokenDeps,
	userId: string
): Promise<ApiTokenSummary[]> {
	return (await deps.tokens.listForUser(userId, 'api')).flatMap(
		({ id, name, access, createdAt, expiresAt, lastUsedAt }) =>
			expiresAt === null ? [] : [{ id, name, access, createdAt, expiresAt, lastUsedAt }]
	);
}

/** False when they have no such token. */
export function revokeApiToken(deps: ApiTokenDeps, userId: string, id: string): Promise<boolean> {
	return deps.tokens.deleteForUser(userId, 'api', id);
}

/** The token in an `Authorization: Bearer …` header, or null when there is none. */
export function bearerTokenOf(header: string | null): string | null {
	const match = /^Bearer\s+(\S+)\s*$/i.exec(header ?? '');
	return match ? match[1] : null;
}
