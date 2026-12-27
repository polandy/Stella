/** The subset of `fetch` the deferred submit needs; injected so it can be faked. */
export type ActionFetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Thrown when the action did not remove the item — the caller brings it back on screen. */
export class ActionFailedError extends Error {
	constructor(
		action: string,
		/** The action's own status — a `fail(404)` arrives as HTTP 200 and still reads 404 here. */
		readonly status: number,
		/** The action's JSON answer, when it gave one. */
		readonly answer?: string
	) {
		super(`${action} answered ${status}`);
		this.name = 'ActionFailedError';
	}
}

/** The header SvelteKit reads to answer a form action with a JSON result instead of a page. */
export const ACTION_HEADER = 'x-sveltekit-action';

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
	if (!response.ok) {
		// A refused action answers with its status and still says why in the body.
		const why = await response.json().then(JSON.stringify, () => undefined);
		throw new ActionFailedError(action, response.status, why);
	}
	const result = (await response.json()) as { type?: string; status?: number };
	if (result.type === 'success' || result.type === 'redirect') return;
	throw new ActionFailedError(action, result.status ?? response.status, JSON.stringify(result));
}

type Refusal = { message?: unknown } | undefined;
type Refusals = { giftRowError?: Refusal; giftGroupError?: Refusal };

/** What a refused gift removal says for itself, from the action's decoded `data`; null leaves the general notice. */
export function refusalMessage(data: unknown): string | null {
	if (typeof data !== 'object' || data === null) return null;
	const { giftRowError, giftGroupError }: Refusals = data;
	const message = (giftRowError ?? giftGroupError)?.message;
	return typeof message === 'string' ? message : null;
}
