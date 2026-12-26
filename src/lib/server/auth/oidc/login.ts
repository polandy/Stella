import type { Clock } from '../../clock';
import type { Role } from '../accounts';
import { createSession, newSession, type SessionDeps, type SessionRecord } from '../session';
import { isAuthorized } from './authorization';
import { buildAuthorizationUrl } from './authorize-url';
import { deriveCodeChallenge, generateCodeVerifier, generateNonce, generateState } from './pkce';
import { planLogin } from './login-planner';
import type {
	ClosedCredentials,
	KnownUser,
	LoginDenial,
	OidcClaims,
	OidcPolicy,
	ProfilePatch
} from './types';

// Composes authorization, planner and PKCE with the provider and identity-store ports (docs/dev/04 §4.4).

/** The verified claims plus the ID token they came from. */
export interface TokenExchange {
	claims: OidcClaims;
	/** Kept on the session as the logout hint (docs/dev/02 §2.1). */
	idToken: string;
}

/** Provider port: everything that talks to the IdP over HTTP. */
export interface OidcProvider {
	authorizationEndpoint(): Promise<string>;
	/** The verified ID token (iss/aud/exp/nonce checked). */
	exchangeCode(params: {
		code: string;
		codeVerifier: string;
		expectedNonce: string;
	}): Promise<TokenExchange>;
	/** The provider's `end_session_endpoint`, or null when it advertises none. */
	endSessionEndpoint(): Promise<string | null>;
}

/** Identity-store port: maps OIDC identities to users and provisions or links them. */
export interface IdentityStore {
	findUserByIssuerSubject(issuer: string, subject: string): Promise<KnownUser | null>;
	findUserByEmail(email: string): Promise<KnownUser | null>;
	/** Bootstraps the household if none exists. */
	provision(data: {
		issuer: string;
		subject: string;
		email: string;
		name: string;
		role: Role;
	}): Promise<string>;
	/** As one change: links the identity, removes the password, every session and every token of the account, syncs role and profile, and opens `session`. */
	link(
		userId: string,
		data: {
			issuer: string;
			subject: string;
			email: string | null;
			role: Role | null;
			profile: ProfilePatch | null;
			at: number;
			session: SessionRecord;
		}
	): Promise<ClosedCredentials>;
	updateRoleAndProfile(
		userId: string,
		patch: { role: Role | null; profile: ProfilePatch | null }
	): Promise<void>;
	touchIdentity(issuer: string, subject: string, at: number): Promise<void>;
}

export interface OidcConfig {
	clientId: string;
	redirectUri: string;
	scopes: string;
}

/** Injectable so the authorization request is deterministic in tests. */
export interface AuthorizationRequestDeps {
	provider: Pick<OidcProvider, 'authorizationEndpoint'>;
	config: OidcConfig;
	generators?: {
		state: () => string;
		nonce: () => string;
		codeVerifier: () => string;
	};
}

export interface AuthorizationRequest {
	url: string;
	state: string;
	nonce: string;
	codeVerifier: string;
}

/** The redirect plus the one-time values to stash for the callback. */
export async function createAuthorizationRequest(
	deps: AuthorizationRequestDeps
): Promise<AuthorizationRequest> {
	const gen = deps.generators ?? {
		state: generateState,
		nonce: generateNonce,
		codeVerifier: generateCodeVerifier
	};
	const state = gen.state();
	const nonce = gen.nonce();
	const codeVerifier = gen.codeVerifier();

	const url = buildAuthorizationUrl({
		authorizationEndpoint: await deps.provider.authorizationEndpoint(),
		clientId: deps.config.clientId,
		redirectUri: deps.config.redirectUri,
		scopes: deps.config.scopes,
		state,
		nonce,
		codeChallenge: deriveCodeChallenge(codeVerifier)
	});

	return { url, state, nonce, codeVerifier };
}

export interface CompleteLoginDeps {
	provider: OidcProvider;
	identities: IdentityStore;
	policy: OidcPolicy;
	clock: Clock;
}

export interface OidcSignedIn {
	ok: true;
	userId: string;
	/** The raw session token, for the cookie. */
	token: string;
	session: SessionRecord;
	/** What a link by e-mail removed; null when nothing was linked. */
	closed: ClosedCredentials | null;
}

export type OidcLoginResult = OidcSignedIn | { ok: false; reason: LoginDenial };

/** Verify, authorize, resolve, link or provision the account, and open its session. */
export async function completeOidcLogin(
	deps: CompleteLoginDeps & { sessions: SessionDeps },
	params: { code: string; codeVerifier: string; expectedNonce: string }
): Promise<OidcLoginResult> {
	const { claims, idToken } = await deps.provider.exchangeCode(params);

	if (!isAuthorized(claims, deps.policy)) {
		return { ok: false, reason: 'not-authorized' };
	}

	const lookups = {
		existingUser: await deps.identities.findUserByIssuerSubject(claims.issuer, claims.subject),
		userByEmail: claims.email ? await deps.identities.findUserByEmail(claims.email) : null
	};

	const plan = planLogin(claims, lookups, deps.policy);

	const signIn = async (userId: string): Promise<OidcSignedIn> => ({
		ok: true,
		userId,
		...(await createSession(deps.sessions, userId, idToken)),
		closed: null
	});

	switch (plan.action) {
		case 'deny':
			return { ok: false, reason: plan.reason };

		case 'provision': {
			const userId = await deps.identities.provision({
				issuer: claims.issuer,
				subject: claims.subject,
				email: plan.profile.email,
				name: plan.profile.name,
				role: plan.role
			});
			return signIn(userId);
		}

		case 'link': {
			const opened = newSession(deps.sessions, plan.userId, idToken);
			const closed = await deps.identities.link(plan.userId, {
				issuer: claims.issuer,
				subject: claims.subject,
				email: claims.email,
				role: plan.role,
				profile: plan.profile,
				at: deps.clock.now(),
				session: opened.session
			});
			return { ok: true, userId: plan.userId, ...opened, closed };
		}

		case 'use-existing':
			await deps.identities.updateRoleAndProfile(plan.userId, {
				role: plan.role,
				profile: plan.profile
			});
			await deps.identities.touchIdentity(claims.issuer, claims.subject, deps.clock.now());
			return signIn(plan.userId);
	}
}
