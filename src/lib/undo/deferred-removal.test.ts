import { describe, expect, it } from 'bun:test';
import { deferredRemoval, removeThroughAction } from './deferred-removal';
import { createPendingRemovals, type Scheduler } from './pending-removals';
import type { ActionFetch } from './submit-action';
import type { PendingSink } from '../sync/pending-work';

// The undo window is the reader's time with nothing sent, so only the commit is reported to the activity indicator.

/** Writes down everything both sides were told, in one list, so order can be asserted. */
function trail(): {
	calls: string[];
	sink: PendingSink;
	fetch: ActionFetch;
	reload: () => Promise<void>;
} {
	const calls: string[] = [];
	return {
		calls,
		sink: {
			begin: () => void calls.push('begin'),
			end: () => void calls.push('end')
		},
		fetch: async (url) => {
			calls.push(`post ${url}`);
			return new Response(JSON.stringify({ type: 'success', status: 200 }), {
				headers: { 'content-type': 'application/json' }
			});
		},
		reload: async () => void calls.push('reload')
	};
}

/** A fetch that answers every post the same way, and counts the posts. */
function answering(status: number, result: unknown) {
	const posts: string[] = [];
	const fetch: ActionFetch = async (url) => {
		posts.push(url);
		return new Response(JSON.stringify(result), {
			status,
			headers: { 'content-type': 'application/json' }
		});
	};
	return { posts, fetch };
}

/** How SvelteKit answers an action that threw `error(404)`, and one that returned `fail(404)`. */
const thrownNotFound = () => answering(404, { type: 'error', error: { message: 'Not found' } });
const failedNotFound = () => answering(404, { type: 'failure', status: 404, data: '[]' });

/** A timer that never fires: these windows close only by `flush`, as when the page is left. */
const stillClock: Scheduler = { setTimeout: () => 0, clearTimeout: () => {} };

/** The undo store as the app shell builds it, with each reported failure written down. */
function store() {
	const failures: string[] = [];
	const removals = createPendingRemovals({
		scheduler: stillClock,
		onCommitFailed: (removal) => failures.push(removal.key)
	});
	return { removals, failures };
}

const address = 'http://stella.test/contacts/c1';

const request = (body = new FormData()) => ({
	kind: 'date' as const,
	id: 'date-1',
	label: 'Date removed',
	action: '?/removeDate',
	body
});

describe('deferredRemoval', () => {
	it('names the item the way the list around it does, and says what the toast says', () => {
		const { address, fetch, reload } = trail();
		const removal = deferredRemoval(request(), { address, fetch, reload });

		expect(removal.key).toBe('date:date-1');
		expect(removal.label).toBe('Date removed');
	});

	it('reports nothing while the undo window is open', async () => {
		const { calls, sink, fetch, reload } = trail();
		const removal = deferredRemoval(request(), { address, fetch, reload, pending: sink });

		// Built, held, and offered as Undo — the server has not been told anything yet.
		expect(calls).toEqual([]);

		// The sink is real and heard when the window closes, so the silence above is meaningful.
		await removal.commit();
		expect(calls).toContain('begin');
	});

	it('counts the removal from the request until the screen behind it has caught up', async () => {
		const { calls, sink, fetch, reload } = trail();

		await deferredRemoval(request(), { address, fetch, reload, pending: sink }).commit();

		expect(calls).toEqual(['begin', 'post /contacts/c1?/removeDate', 'reload', 'end']);
	});

	it('posts to the page it was pressed on, however late the send comes', async () => {
		const { calls, fetch, reload } = trail();
		let shown = 'http://stella.test/contacts/c1?tab=gifts';
		const removal = deferredRemoval(request(), { address: shown, fetch, reload });

		// A Back moves the address before the router has stepped forward again.
		shown = 'http://stella.test/contacts';
		await removal.commit();

		expect(calls[0]).toBe('post /contacts/c1?/removeDate');
	});

	it('sends the form data the button carried', async () => {
		const sent: FormData[] = [];
		const body = new FormData();
		body.set('dateId', 'date-1');
		const fetch: ActionFetch = async (_url, init) => {
			sent.push(init?.body as FormData);
			return new Response(JSON.stringify({ type: 'success', status: 200 }), {
				headers: { 'content-type': 'application/json' }
			});
		};

		await deferredRemoval(request(body), { address, fetch, reload: async () => {} }).commit();

		expect(sent).toEqual([body]);
	});

	it('removes without counting when no section asked to be told', async () => {
		const { calls, fetch, reload } = trail();

		await deferredRemoval(request(), { address, fetch, reload }).commit();

		expect(calls).toEqual(['post /contacts/c1?/removeDate', 'reload']);
	});

	it('stops counting when the removal fails, and lets the failure through', async () => {
		const { calls, sink, reload } = trail();
		const fetch: ActionFetch = async () => {
			calls.push('post');
			return new Response('nope', { status: 500 });
		};

		const commit = deferredRemoval(request(), { address, fetch, reload, pending: sink }).commit();

		await expect(commit).rejects.toThrow();
		// The failure reaches the store, which brings the row back, and the count must not stay standing.
		expect(calls).toEqual(['begin', 'post', 'end']);
	});

	it('counts an item already gone as removed: the screen catches up and nothing failed', async () => {
		for (const { fetch } of [thrownNotFound(), failedNotFound()]) {
			const calls: string[] = [];
			const { removals, failures } = store();
			removals.remove(
				deferredRemoval(request(), { address, fetch, reload: async () => void calls.push('reload') })
			);

			await removals.flush();

			// Another tab removed it first: the row stays away, no "could not remove it".
			expect(failures).toEqual([]);
			expect(calls).toEqual(['reload']);
			expect(removals.isPending('date:date-1')).toBe(false);
		}
	});

	it('still brings the row back and says so when the server failed', async () => {
		const reloads: string[] = [];
		const broken = answering(500, { type: 'error', error: { message: 'Internal Error' } });
		const offline: ActionFetch = async () => {
			throw new TypeError('Failed to fetch');
		};

		for (const fetch of [broken.fetch, offline]) {
			const { removals, failures } = store();
			removals.remove(
				deferredRemoval(request(), { address, fetch, reload: async () => void reloads.push('reload') })
			);
			await removals.flush();
			expect(failures).toEqual(['date:date-1']);
		}
		expect(reloads).toEqual([]);
	});

	it('reloads on a refusal that carries its answer, and hands that answer on for the reason', async () => {
		const reloads: string[] = [];
		const refused = answering(400, { type: 'failure', status: 400, data: '[{"a":1},"b"]' });
		const errors: unknown[] = [];
		const removals = createPendingRemovals({
			scheduler: stillClock,
			onCommitFailed: (_removal, error) => errors.push(error)
		});
		removals.remove(
			deferredRemoval(request(), {
				address,
				fetch: refused.fetch,
				reload: async () => void reloads.push('reload')
			})
		);
		await removals.flush();

		expect(reloads).toEqual(['reload']);
		expect(errors).toHaveLength(1);
		expect(errors[0]).toMatchObject({ status: 400, answer: expect.stringContaining('"failure"') });
	});

	it('does not reload when the session ended, so the row comes back on the page it was on', async () => {
		const reloads: string[] = [];
		const signedOut = answering(200, { type: 'redirect', status: 302, location: '/login' });
		const errors: unknown[] = [];
		const removals = createPendingRemovals({
			scheduler: stillClock,
			onCommitFailed: (_removal, error) => errors.push(error)
		});
		removals.remove(
			deferredRemoval(request(), {
				address,
				fetch: signedOut.fetch,
				reload: async () => void reloads.push('reload')
			})
		);
		await removals.flush();

		expect(reloads).toEqual([]);
		expect(errors).toHaveLength(1);
		expect(errors[0]).toMatchObject({ status: 401, answer: undefined });
	});

	it('sends nothing for a removal taken back before its window closed', async () => {
		const { posts, fetch } = thrownNotFound();
		const { removals, failures } = store();
		removals.remove(deferredRemoval(request(), { address, fetch, reload: async () => {} }));

		removals.undo('date:date-1');
		await removals.flush();

		expect(posts).toEqual([]);
		expect(failures).toEqual([]);
		expect(removals.isPending('date:date-1')).toBe(false);
	});
});

describe('removeThroughAction', () => {
	it('resolves when the action removed the item, or found it already gone', async () => {
		const removed = answering(200, { type: 'redirect', status: 303, location: '/contacts/x' });
		for (const { fetch } of [removed, thrownNotFound(), failedNotFound()]) {
			await expect(removeThroughAction(fetch, '?/remove', new FormData())).resolves.toBe(undefined);
		}
	});

	it('rejects any other refusal, so the row comes back', async () => {
		for (const { fetch } of [
			answering(200, { type: 'failure', status: 403 }),
			answering(200, { type: 'failure', status: 400 }),
			answering(500, {})
		]) {
			await expect(removeThroughAction(fetch, '?/remove', new FormData())).rejects.toThrow();
		}
	});
});
