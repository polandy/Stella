import { describe, expect, it } from 'bun:test';
import { ActionFailedError, refusalMessage, submitAction, type ActionFetch } from './submit-action';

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

	it('rejects when the server did not answer with an action result at all', async () => {
		const { fetch } = fakeFetch({}, 500);
		await expect(submitAction(fetch, '?/x', new FormData())).rejects.toThrow(ActionFailedError);
	});
});

describe('refusalMessage', () => {
	it('keeps the raw answer of a refused action on the error', async () => {
		const { fetch } = fakeFetch({ type: 'failure', status: 400, data: '[]' });
		const error = await submitAction(fetch, '?/removeGift', new FormData()).catch((e) => e);
		expect(error).toBeInstanceOf(ActionFailedError);
		expect(JSON.parse(error.answer)).toEqual({ type: 'failure', status: 400, data: '[]' });
	});

	it('keeps it too when the refusal is the HTTP status', async () => {
		const refused = { type: 'failure', status: 400, data: '[]' };
		const { fetch } = fakeFetch(refused, 400);
		const error = await submitAction(fetch, '?/removeGift', new FormData()).catch((e) => e);
		expect(error.status).toBe(400);
		expect(JSON.parse(error.answer)).toEqual(refused);
	});

	it('carries no answer for a failed request without JSON', async () => {
		const fetch: ActionFetch = async () => new Response('Bad gateway', { status: 502 });
		const error = await submitAction(fetch, '?/removeGift', new FormData()).catch((e) => e);
		expect(error).toBeInstanceOf(ActionFailedError);
		expect(error.answer).toBeUndefined();
	});

	it('reads what a gift or group refusal says', () => {
		expect(refusalMessage({ giftRowError: { giftId: 'g', message: 'Stays.' } })).toBe('Stays.');
		expect(refusalMessage({ giftGroupError: { groupId: 'gg', message: 'Kept.' } })).toBe('Kept.');
	});

	it('is silent for any other answer', () => {
		expect(refusalMessage(undefined)).toBeNull();
		expect(refusalMessage({ error: 'Nope' })).toBeNull();
		expect(refusalMessage({ giftRowError: { giftId: 'g' } })).toBeNull();
	});
});
