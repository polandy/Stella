import type { Clock } from '../clock';
import { newExpiry, validateExpiry } from './session-policy';
import { generateSessionToken, hashSessionToken } from './tokens';

// Session use-cases over the SessionRepository port (docs/dev/08 §8.3); the edge wires the repository.

/** `id` is the SHA-256 of the token, never the raw token. */
export interface SessionRecord {
	id: string;
	userId: string;
	expiresAt: number;
	/** The OIDC sign-in's ID token, the `id_token_hint` for RP-initiated logout (docs/dev/02 §2.1); null for a local sign-in. */
	oidcIdToken: string | null;
}

/** Persistence port for sessions; a Drizzle adapter implements it. */
export interface SessionRepository {
	create(session: SessionRecord): Promise<void>;
	/** Stores the session only while `passwordHash` is still its account's password, as one change; false otherwise. */
	createForPassword(session: SessionRecord, passwordHash: string): Promise<boolean>;
	findById(id: string): Promise<SessionRecord | null>;
	updateExpiry(id: string, expiresAt: number): Promise<void>;
	delete(id: string): Promise<void>;
}

export interface SessionDeps {
	sessions: SessionRepository;
	clock: Clock;
	/** Defaults to a secure random generator. */
	generateToken?: () => string;
}

/** A session not stored yet and the raw token for its cookie; for a caller that stores it with other writes. */
export function newSession(
	deps: Pick<SessionDeps, 'clock' | 'generateToken'>,
	userId: string,
	oidcIdToken: string | null = null
): { token: string; session: SessionRecord } {
	const token = (deps.generateToken ?? generateSessionToken)();
	const session: SessionRecord = {
		id: hashSessionToken(token),
		userId,
		expiresAt: newExpiry(deps.clock.now()),
		oidcIdToken
	};
	return { token, session };
}

/** Returns the raw token for the cookie; `oidcIdToken` only for a federated sign-in. */
export async function createSession(
	deps: SessionDeps,
	userId: string,
	oidcIdToken: string | null = null
): Promise<{ token: string; session: SessionRecord }> {
	const opened = newSession(deps, userId, oidcIdToken);
	await deps.sessions.create(opened.session);
	return opened;
}

/** Expired sessions are deleted and rejected, those past halfway slid forward (and marked `refreshed`, so the cookie can follow), others returned as-is. */
export async function validateSessionToken(
	deps: SessionDeps,
	token: string
): Promise<(SessionRecord & { refreshed?: true }) | null> {
	const id = hashSessionToken(token);
	const stored = await deps.sessions.findById(id);
	if (!stored) return null;

	const decision = validateExpiry(stored, deps.clock.now());
	if (decision.status === 'expired') {
		await deps.sessions.delete(id);
		return null;
	}
	if (decision.status === 'refresh') {
		await deps.sessions.updateExpiry(id, decision.expiresAt);
		return { ...stored, expiresAt: decision.expiresAt, refreshed: true };
	}
	return stored;
}

/** Revokes the session and returns its OIDC ID token for the logout hint (docs/dev/02 §2.1); a token with no session is a no-op. */
export async function signOut(
	deps: SessionDeps,
	token: string
): Promise<{ oidcIdToken: string | null }> {
	const id = hashSessionToken(token);
	const stored = await deps.sessions.findById(id);
	await deps.sessions.delete(id);
	return { oidcIdToken: stored?.oidcIdToken ?? null };
}
