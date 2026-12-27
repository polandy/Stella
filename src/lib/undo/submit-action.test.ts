import { describe, expect, it } from 'bun:test';
import {
	ActionFailedError,
	readActionAnswer,
	submitAction,
	type ActionFetch
} from './submit-action';

function fakeFetch(body: unknown, status = 200) {
	const calls: { url: string; init: RequestInit }[] = [];
	const fetch: ActionFetch = async (url, init) => {
		calls.push({ url: String(url), init: init ?? {} });
		return new Response(JSON.stringify(body), {
			status,
			headers: { 'content-type': 'application/json' }
		});
	};
	return { fetch, calls };
}

describe('submitAction', () => {
	it('posts the form data to the action as a SvelteKit action request that survives leaving the page', async () => {
		const { fetch, calls } = fakeFetch({ type: 'redirect', status: 303, location: '/contacts/x' });
		const body = new FormData();
		body.set('id', 'entry-1');

		await submitAction(fetch, '?/removeJournalEntry', body);

		expect(calls).toHaveLength(1);
		expect(calls[0].url).toBe('?/removeJournalEntry');
		expect(calls[0].init.method).toBe('POST');
		expect(calls[0].init.body).toBe(body);
		expect(calls[0].init.keepalive).toBe(true);
		expect(new Headers(calls[0].init.headers).get('x-sveltekit-action')).toBe('true');
	});

	it('can send a body too large to outlive the page, which keepalive would refuse', async () => {
		const { fetch, calls } = fakeFetch({ type: 'success', status: 200 });
		await submitAction(fetch, '?/cut', new FormData(), { keepalive: false });
		expect(calls[0].init.keepalive).toBe(false);
		expect(new Headers(calls[0].init.headers).get('x-sveltekit-action')).toBe('true');
	});

	it('resolves on a success result too', async () => {
		const { fetch } = fakeFetch({ type: 'success', status: 200 });
		await expect(submitAction(fetch, '?/x', new FormData())).resolves.toBeUndefined();
	});

	it('rejects with the action status when the action answered with a failure', async () => {
		const { fetch } = fakeFetch({ type: 'failure', status: 403 });
		await expect(submitAction(fetch, '?/x', new FormData())).rejects.toThrow(ActionFailedError);
		await expect(submitAction(fetch, '?/x', new FormData())).rejects.toThrow('403');
	});

	it('keeps the failure answer of a refusal SvelteKit sends with its own status, for the reason', async () => {
		const failure = { type: 'failure', status: 400, data: '[{"planRowError":1},"Moved"]' };
		const { fetch } = fakeFetch(failure, 400);
		const error = await submitAction(fetch, '?/x', new FormData()).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ActionFailedError);
		expect((error as ActionFailedError).status).toBe(400);
		expect((error as ActionFailedError).answer).toBe(JSON.stringify(failure));
	});

	it('rejects when the server did not answer with an action result at all', async () => {
		const { fetch } = fakeFetch({}, 500);
		const error = await submitAction(fetch, '?/x', new FormData()).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ActionFailedError);
		expect((error as ActionFailedError).status).toBe(500);
		expect((error as ActionFailedError).answer).toBeUndefined();
	});

	it('rejects with the HTTP status when the answer is not JSON at all', async () => {
		const fetch: ActionFetch = async () => new Response('Bad gateway', { status: 502 });
		const error = await submitAction(fetch, '?/x', new FormData()).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ActionFailedError);
		expect((error as ActionFailedError).status).toBe(502);
	});

	it('rejects with 401 when the session ended and the action sent the visitor to sign in', async () => {
		const { fetch } = fakeFetch({ type: 'redirect', status: 302, location: '/login' });
		const error = await submitAction(fetch, '?/x', new FormData()).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ActionFailedError);
		expect((error as ActionFailedError).status).toBe(401);
		// No refusal of Stella's own: nothing to read a reason from.
		expect((error as ActionFailedError).answer).toBeUndefined();
	});
});

describe('readActionAnswer', () => {
	it('reads a redirect to sign in as a failure with 401 and no data', () => {
		expect(readActionAnswer({ type: 'redirect', status: 302, location: '/login' })).toEqual({
			type: 'failure',
			status: 401,
			data: undefined
		});
	});

	it('reads a redirect to sign in with a query or a full address as a failure too', () => {
		expect(readActionAnswer({ type: 'redirect', location: '/login?next=%2F' }).type).toBe(
			'failure'
		);
		expect(readActionAnswer({ type: 'redirect', location: 'https://stella.test/login' }).type).toBe(
			'failure'
		);
	});

	it('leaves any other answer as it is, a redirect elsewhere included', () => {
		const elsewhere = { type: 'redirect', status: 303, location: '/contacts/x' };
		const lookalike = { type: 'redirect', status: 303, location: '/login-help' };
		const success = { type: 'success', status: 200 };
		const failure = { type: 'failure', status: 400, data: { journalError: 'no' } };
		expect(readActionAnswer(elsewhere)).toBe(elsewhere);
		expect(readActionAnswer(lookalike)).toBe(lookalike);
		expect(readActionAnswer(success)).toBe(success);
		expect(readActionAnswer(failure)).toBe(failure);
	});
});
