import { json } from '@sveltejs/kit';

// What the API answers when it cannot reach the request (docs/dev/02 §2.16.1): a `code` a program can branch on, no sentence.

/** No token, or one that is unknown, withdrawn or past its day. */
export function unauthorized(): Response {
	return json(
		{ error: { code: 'unauthorized' } },
		{ status: 401, headers: { 'WWW-Authenticate': 'Bearer' } }
	);
}

/** A token that may only read, asking to write; or a request a browser sent from another site. */
export function forbidden(code: 'readOnlyToken' | 'foreignOrigin'): Response {
	return json({ error: { code } }, { status: 403 });
}

/** Not JSON, or a query parameter out of range. */
export function badRequest(code: 'invalidJson' | 'invalidDryRun'): Response {
	return json({ error: { code } }, { status: 400 });
}
