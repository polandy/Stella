// Every member who sees a linked person gets the link; the base is `IMMICH_PUBLIC_URL`, not the server's address, and it opens Immich as is, so someone not signed into the key owner's account sees sign-in or nothing.

/** The person's page in Immich's web app, `{publicUrl}/people/{id}`. */
export function immichPersonUrl(publicUrl: string, personId: string): string {
	return `${publicUrl.replace(/\/+$/, '')}/people/${encodeURIComponent(personId)}`;
}

/** One photo in Immich's web app, `{publicUrl}/photos/{assetId}`. */
export function immichPhotoUrl(publicUrl: string, assetId: string): string {
	return `${publicUrl.replace(/\/+$/, '')}/photos/${encodeURIComponent(assetId)}`;
}
