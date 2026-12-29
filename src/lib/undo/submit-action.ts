/** The subset of `fetch` the deferred submit needs; injected so it can be faked. */
export type ActionFetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Thrown when the action did not remove the item — the caller brings it back on screen. */
export class ActionFailedError extends Error {
	constructor(
		action: string,
		/** The action's own status, as its answer states it (SvelteKit sends a `fail(400)` with HTTP 400). */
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

/** `action` as the page at `address` means it, so a send that comes late still posts there. */
export function actionAt(address: string, action: string): string {
	const { pathname, search } = new URL(action, address);
	return pathname + search;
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
	const answer = await actionAnswerOf(response);
	const result = readActionAnswer(answer);
	if (response.ok && (result.type === 'success' || result.type === 'redirect')) return;
	// Only a failure the action itself sent is a refusal; the sign-in redirect read as 401 is not.
	throw new ActionFailedError(
		action,
		result.status ?? response.status,
		answer.type === 'failure' ? JSON.stringify(answer) : undefined
	);
}

/** The action result a response carries, or none when its body is not one (a proxy's error page). */
async function actionAnswerOf(
	response: Response
): Promise<{ type?: string; status?: number; location?: string }> {
	try {
		const body: unknown = await response.json();
		return typeof body === 'object' && body !== null ? body : {};
	} catch {
		return {};
	}
}
