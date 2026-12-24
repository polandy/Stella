import { describe, expect, it } from 'bun:test';
import { quickHits, type QuickState } from './quick-hits';

// The fetch is faked and each answer is resolved by hand, so no test waits for anything.

interface Pending {
	url: string;
	signal: AbortSignal;
	answer: (body: unknown, ok?: boolean) => void;
	fail: () => void;
}

function setup(online?: () => boolean) {
	const pending: Pending[] = [];
	const states: QuickState[] = [];
	const fakeFetch = (url: string, init?: RequestInit) =>
		new Promise<Response>((resolve, reject) => {
			const signal = init?.signal as AbortSignal;
			signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
			pending.push({
				url,
				signal,
				answer: (body, ok = true) =>
					resolve(new Response(JSON.stringify(body), { status: ok ? 200 : 500 })),
				fail: () => reject(new TypeError('network'))
			});
		});
	const hits = quickHits({
		fetch: fakeFetch,
		onChange: (s) => states.push(s),
		...(online ? { online } : {})
	});
	return { hits, pending, states, last: () => states.at(-1)! };
}

const some = (title: string) => ({
	gifts: [{ id: title, href: '/x', title, line: 'l' }],
	todos: [],
	moments: []
});
const request = (pending: Pending[], i: number): Pending => {
	const found = pending[i];
	if (!found) throw new Error(`Request ${i} was never sent.`);
	return found;
};
const flush = () => new Promise<void>((r) => queueMicrotask(r));
const settle = async () => {
	for (let i = 0; i < 5; i++) await flush();
};

describe('quickHits', () => {
	it('a short query does not fetch and goes idle with no hits', () => {
		const { hits, pending, last } = setup();
		hits.ask('k');
		expect(pending).toHaveLength(0);
		expect(last()).toEqual({ q: 'k', status: 'idle', hits: { gifts: [], todos: [], moments: [] } });
	});

	it('asks the endpoint and reports loading, then ready with the hits', async () => {
		const { hits, pending, last } = setup();
		hits.ask('kettle');
		expect(last().status).toBe('loading');
		expect(request(pending, 0).url).toBe('/search/quick?q=kettle');
		request(pending, 0).answer(some('Kettle'));
		await settle();
		expect(last()).toMatchObject({ q: 'kettle', status: 'ready' });
		expect(last().hits.gifts[0]?.title).toBe('Kettle');
	});

	it('an older answer arriving late is ignored', async () => {
		const { hits, pending, last } = setup();
		hits.ask('ke');
		hits.ask('kettle');
		request(pending, 0).answer(some('Old'));
		request(pending, 1).answer(some('New'));
		await settle();
		expect(last().q).toBe('kettle');
		expect(last().hits.gifts[0]?.title).toBe('New');
	});

	it('a new query aborts the one before', () => {
		const { hits, pending } = setup();
		hits.ask('ke');
		hits.ask('ket');
		expect(request(pending, 0).signal.aborted).toBe(true);
		expect(request(pending, 1).signal.aborted).toBe(false);
	});

	it('typing under two letters aborts the request in flight', () => {
		const { hits, pending, last } = setup();
		hits.ask('ke');
		hits.ask('k');
		expect(request(pending, 0).signal.aborted).toBe(true);
		expect(last().status).toBe('idle');
	});

	it('a failed fetch reports failed with no hits', async () => {
		const { hits, pending, last } = setup();
		hits.ask('kettle');
		request(pending, 0).fail();
		await settle();
		expect(last()).toEqual({
			q: 'kettle',
			status: 'failed',
			hits: { gifts: [], todos: [], moments: [] }
		});
	});

	it('an answer that is not ok reports failed', async () => {
		const { hits, pending, last } = setup();
		hits.ask('kettle');
		request(pending, 0).answer({}, false);
		await settle();
		expect(last().status).toBe('failed');
	});

	it('cancel aborts and stops reporting', async () => {
		const { hits, pending, states } = setup();
		hits.ask('kettle');
		const before = states.length;
		hits.cancel();
		request(pending, 0).answer(some('Late'));
		await settle();
		expect(request(pending, 0).signal.aborted).toBe(true);
		expect(states).toHaveLength(before);
	});

	it('offline nothing is sent and the state says failed', () => {
		const { hits, pending, last } = setup(() => false);
		hits.ask('kettle');
		expect(pending).toHaveLength(0);
		expect(last()).toEqual({
			q: 'kettle',
			status: 'failed',
			hits: { gifts: [], todos: [], moments: [] }
		});
	});

	it('offline a short query is idle, not failed', () => {
		const { hits, last } = setup(() => false);
		hits.ask('k');
		expect(last().status).toBe('idle');
	});

	it('online again, the next keystroke is sent', () => {
		let online = false;
		const { hits, pending } = setup(() => online);
		hits.ask('kettle');
		online = true;
		hits.ask('kettles');
		expect(pending).toHaveLength(1);
	});
});
