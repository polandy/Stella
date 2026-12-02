import { buildEndSessionUrl } from './logout-url';
import type { OidcProvider } from './login';

// Sign-out always succeeds locally (docs/dev/02 §2.1); this only decides whether to bounce through the provider too, and every failure degrades to local.

/** Registered at the provider as the post-logout redirect URI (docs/dev/07). */
export const SIGNED_OUT_PATH = '/login?signedOut=1';

export interface RpLogoutDeps {
	provider: Pick<OidcProvider, 'endSessionEndpoint'>;
	/** Honours OIDC_RP_LOGOUT; false keeps sign-out local even for a federated session. */
	enabled: boolean;
	clientId: string;
	postLogoutRedirectUri: string;
}

/** Null when the sign-out stays local. */
export async function planRpLogout(
	deps: RpLogoutDeps,
	idToken: string | null
): Promise<string | null> {
	if (!deps.enabled || !idToken) return null;

	let endSessionEndpoint: string | null;
	try {
		endSessionEndpoint = await deps.provider.endSessionEndpoint();
	} catch (error) {
		// The local session is already gone; an unreachable provider must not break sign-out.
		console.error('OIDC discovery failed during logout; signing out locally only.', error);
		return null;
	}

	return buildEndSessionUrl({
		endSessionEndpoint,
		idToken,
		clientId: deps.clientId,
		postLogoutRedirectUri: deps.postLogoutRedirectUri
	});
}
