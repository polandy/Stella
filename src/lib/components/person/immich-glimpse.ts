import type { GlimpseScope, ImmichGlimpse } from '#lib/immich/strip.js';

// A page of a linked person's latest Immich photos, signed (docs/dev/02 §2.24.2, §2.24.3, §2.24.6); null when it could not be had, taken quietly.
export async function fetchGlimpse(
	contactId: string,
	cursor: string | null,
	/** Their photos together with someone (docs/dev/02 §2.24.8), or someone else's for their picture (docs/dev/02 §2.24.2). */
	scope: GlimpseScope = null
): Promise<ImmichGlimpse | null> {
	const params = new URLSearchParams();
	if (cursor !== null) params.set('cursor', cursor);
	if (scope !== null && 'with' in scope) params.set('with', scope.with);
	if (scope !== null && 'of' in scope) params.set('of', scope.of);
	const query = params.size === 0 ? '' : `?${params}`;
	try {
		const response = await fetch(
			`/contacts/${encodeURIComponent(contactId)}/immich/photos${query}`
		);
		return response.ok ? ((await response.json()) as ImmichGlimpse) : null;
	} catch {
		// The network went away mid-request: the page is about to say Stella is offline.
		return null;
	}
}
