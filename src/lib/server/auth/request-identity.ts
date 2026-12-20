import type { AuthUser } from './accounts';
import {
	API_PATH_PREFIX,
	authenticateApiToken,
	bearerTokenOf,
	type ApiAccess,
	type ApiTokenDeps
} from './api-tokens';
import { validateSessionToken, type SessionDeps } from './session';

// The cookie signs in to pages, a token to `/api/v1/` (docs/dev/04 §4.4, docs/dev/02 §2.16.1), neither on the other side, so no site steers a browser into the API and a token opens only the API.

export interface RequestIdentityDeps {
	apiTokens: ApiTokenDeps;
	sessions: SessionDeps;
	findUser(id: string): Promise<AuthUser | null>;
}

export interface RequestCredentials {
	pathname: string;
	authorization: string | null;
	sessionToken: string | undefined;
}

export interface RequestIdentity {
	user: AuthUser | null;
	/** What the signing-in token may do; null off the API or when nobody signed in. */
	apiAccess: ApiAccess | null;
	/** Where only a token counts. */
	viaApi: boolean;
	/** The page request carried a session cookie that signs nobody in any more. */
	staleSessionCookie: boolean;
	/** The session slid forward, so the cookie's own expiry must follow it. */
	refreshedSession: { expiresAt: number } | null;
}

/** By the rules in the module comment. */
export async function resolveRequestIdentity(
	deps: RequestIdentityDeps,
	credentials: RequestCredentials
): Promise<RequestIdentity> {
	if (credentials.pathname.startsWith(API_PATH_PREFIX)) {
		const bearer = bearerTokenOf(credentials.authorization);
		const token = bearer ? await authenticateApiToken(deps.apiTokens, bearer) : null;
		const user = token ? await deps.findUser(token.userId) : null;
		return {
			user,
			apiAccess: user && token ? token.access : null,
			viaApi: true,
			staleSessionCookie: false,
			refreshedSession: null
		};
	}
	if (!credentials.sessionToken)
		return {
			user: null,
			apiAccess: null,
			viaApi: false,
			staleSessionCookie: false,
			refreshedSession: null
		};
	const session = await validateSessionToken(deps.sessions, credentials.sessionToken);
	const user = session ? await deps.findUser(session.userId) : null;
	return {
		user,
		apiAccess: null,
		viaApi: false,
		staleSessionCookie: user === null,
		refreshedSession: user && session?.refreshed ? { expiresAt: session.expiresAt } : null
	};
}
