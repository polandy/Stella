import { json } from '@sveltejs/kit';

// What the API answers when it cannot reach the request (docs/dev/02 §2.16.1): a `code` a program can branch on, no sentence.

/** No token, or one that is unknown, withdrawn or past its day. */
export function unauthorized(): Response {
	return json(
		{ error: { code: 'unauthorized' } },
		{ status: 401, headers: { 'WWW-Authenticate': 'Bearer' } }
	);
}

/** Not JSON, or a query parameter out of range. */
export function badRequest(code: 'invalidJson' | 'invalidDryRun'): Response {
	return json({ error: { code } }, { status: 400 });
}
