import type { Config } from '@sveltejs/kit/vite';

type CspDirectives = NonNullable<NonNullable<Config['csp']>['directives']>;

// SvelteKit adds a nonce per inline script (docs/dev/04 §4.7); styles stay `unsafe-inline`, since transitions, `style=` and the print sheet write them and a style cannot run code; everything else is Stella's origin.
export const CSP_DIRECTIVES: CspDirectives = {
	'default-src': ['self'],
	'script-src': ['self', 'wasm-unsafe-eval'],
	'style-src': ['self', 'unsafe-inline'],
	// `data:` for the map's drawn badges, `blob:` for pictures being cropped, shared or exported.
	'img-src': ['self', 'data:', 'blob:'],
	'object-src': ['none'],
	'base-uri': ['self'],
	'frame-ancestors': ['none']
};

/** Known only at run time: sign-out may redirect to the IdP's end-session endpoint, and browsers hold that redirect to the policy. */
export function formActionDirective(identityProvider: string | null): string {
	return identityProvider
		? `form-action 'self' ${new URL(identityProvider).origin}`
		: `form-action 'self'`;
}
