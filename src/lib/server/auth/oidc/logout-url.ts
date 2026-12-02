// RP-initiated logout (docs/dev/02 §2.1): the URL to bounce the browser through, or null to sign out locally.

export interface EndSessionUrlParams {
	/** From discovery; null when the provider advertises no logout endpoint. */
	endSessionEndpoint: string | null;
	/** The ID token of the sign-in behind this session; null for a local sign-in. */
	idToken: string | null;
	clientId: string;
	/** Where the provider returns the browser after signing out. */
	postLogoutRedirectUri: string;
}

/** Null when there is no provider round-trip to make. */
export function buildEndSessionUrl(params: EndSessionUrlParams): string | null {
	if (!params.endSessionEndpoint || !params.idToken) return null;

	let url: URL;
	try {
		url = new URL(params.endSessionEndpoint);
	} catch {
		return null;
	}

	url.searchParams.set('id_token_hint', params.idToken);
	url.searchParams.set('post_logout_redirect_uri', params.postLogoutRedirectUri);
	url.searchParams.set('client_id', params.clientId);
	return url.toString();
}
