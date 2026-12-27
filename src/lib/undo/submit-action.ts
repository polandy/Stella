/** The subset of `fetch` the deferred submit needs; injected so it can be faked. */
export type ActionFetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Thrown when the action did not remove the item — the caller brings it back on screen. */
export class ActionFailedError extends Error {
	constructor(
		action: string,
		/** The action's own status — a `fail(404)` arrives as HTTP 200 and still reads 404 here. */
		readonly status: number,
		/** The action's failure answer as sent, for the caller to read the refusal's words from. */
		readonly answer?: string
	) {
		super(`${action} answered ${status}`);
		this.name = 'ActionFailedError';
	}
}

/** The header SvelteKit reads to answer a form action with a JSON result instead of a page. */
export const ACTION_HEADER = 'x-sveltekit-action';

/** Where the guards send a visitor whose session ended (src/lib/server/auth/guards.ts). */
export const SIGN_IN_PATH = '/login';

/** A save the session outlived: nothing was stored, so the caller keeps what was typed. */
export interface SignedOutAnswer {
	type: 'failure';
	status: 401;
	data: undefined;
}

/** An action's answer as the caller acts on it: a redirect to sign in is a failure (401), not a done save. */
export function readActionAnswer<T extends { type?: string; location?: string }>(
	result: T
): T | SignedOutAnswer {
	if (result.type !== 'redirect' || typeof result.location !== 'string') return result;
	const path = new URL(result.location, 'http://stella.invalid').pathname;
	return path === SIGN_IN_PATH ? { type: 'failure', status: 401, data: undefined } : result;
}

/** `keepalive` lets the request outlive the page, when removals are usually sent; browsers refuse it over 64 KB, so a picture turns it off. */
export async function submitAction(
	fetch: ActionFetch,
	action: string,
	body: FormData,
	options: { keepalive?: boolean } = {}
): Promise<void> {
	const response = await fetch(action, {
		method: 'POST',
		body,
		keepalive: options.keepalive ?? true,
		headers: { [ACTION_HEADER]: 'true' }
	});
	if (!response.ok) throw new ActionFailedError(action, response.status);
	const result = readActionAnswer(
		(await response.json()) as { type?: string; status?: number; location?: string }
	);
	if (result.type === 'success' || result.type === 'redirect') return;
	throw new ActionFailedError(
		action,
		result.status ?? response.status,
		result.type === 'failure' ? JSON.stringify(result) : undefined
	);
}
