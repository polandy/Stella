import { describe, expect, it } from 'bun:test';
import { heldAnswer, type Holder } from './held-answer';

/** The enhance callback's argument; the tests build only the parts `heldAnswer` reads. */
type EnhanceEvent = Parameters<ReturnType<typeof heldAnswer>>[0];

// The answer must not be sent on press, or *Undo* undoes a write, and the row is not gone until the send succeeded.

/** A holder that records what it was handed, so a test can run the window by hand. */
function recordingHolder() {
	const held: Parameters<Holder['remove']>[0][] = [];
	const holder: Holder = { remove: (removal) => void held.push(removal) };
	return { holder, held };
}

/** A `fetch` that records its calls and answers the way a form action does. */
function fakeFetch(answer: { ok: boolean; body?: unknown }) {
	const calls: { url: string; body: FormData }[] = [];
	const fetch = async (url: string, init?: RequestInit) => {
		calls.push({ url, body: init!.body as FormData });
		return {
			ok: answer.ok,
			status: answer.ok ? 200 : 500,
			json: async () => answer.body ?? { type: 'success' }
		} as Response;
	};
	return { fetch, calls };
}

/** The lifecycle callbacks a case does not care about. */
const noCallbacks = () => ({ onSending: () => {}, onCommitted: () => {}, onFailed: () => {} });

const submitEvent = (action: string, body: Record<string, string>) => {
	const formData = new FormData();
	for (const [name, value] of Object.entries(body)) formData.set(name, value);
	let cancelled = false;
	return {
		event: {
			action: new URL(`http://stella.test${action}`),
			formData,
			cancel: () => void (cancelled = true)
		},
		wasCancelled: () => cancelled
	};
};

const asEvent = (event: object) => event as unknown as EnhanceEvent;

describe('heldAnswer', () => {
	it('hands the toast the offer it was given, and none when it has none', () => {
		const { holder, held } = recordingHolder();
		const offer = { label: 'Change day', accept: () => {} };
		const submit = (extra: { offer?: typeof offer }) =>
			heldAnswer(
				{ holder, fetch: fakeFetch({ ok: true }).fetch },
				{ key: 'gift:1', label: 'Given', ...noCallbacks(), ...extra }
			)(asEvent(submitEvent('/gifts?/markGiftGiven', {}).event));
		submit({ offer });
		submit({});
		expect(held.map((removal) => removal.offer)).toEqual([offer, undefined]);
	});

	it('sends nothing when the button is pressed', async () => {
		const { holder, held } = recordingHolder();
		const { fetch, calls } = fakeFetch({ ok: true });
		const { event, wasCancelled } = submitEvent('/settings/relationships?/dismissSuggestion', {
			relation: 'parent'
		});

		heldAnswer(
			{ holder, fetch },
			{ key: 'suggestion:parent|a b', label: 'Declined', ...noCallbacks() }
		)(asEvent(event));

		expect(wasCancelled()).toBe(true);
		// Held, not sent: the positive control is that the removal *was* recorded.
		expect(held).toHaveLength(1);
		expect(held[0]!.key).toBe('suggestion:parent|a b');
		expect(calls).toHaveLength(0);
	});

	it('posts to the same action the form named, once the window closes', async () => {
		const { holder, held } = recordingHolder();
		const { fetch, calls } = fakeFetch({ ok: true });
		let committed = 0;
		const { event } = submitEvent(
			'/settings/relationships?review&after=k&/addProposedRelationship',
			{
				toId: 'lisa'
			}
		);

		heldAnswer(
			{ holder, fetch },
			{ key: 'k', label: 'Added', ...noCallbacks(), onCommitted: () => (committed += 1) }
		)(asEvent(event));
		await held[0]!.commit();

		expect(calls).toHaveLength(1);
		expect(calls[0]!.url).toBe('/settings/relationships?review&after=k&/addProposedRelationship');
		expect(calls[0]!.body.get('toId')).toBe('lisa');
		expect(committed).toBe(1);
	});

	// A 409 is a real answer: the row must come back, so it must never have been declared gone.
	it('does not call the claim gone when the send failed', async () => {
		const { holder, held } = recordingHolder();
		const { fetch } = fakeFetch({ ok: false });
		let committed = 0;
		const { event } = submitEvent('/x?/dismissSuggestion', {});

		heldAnswer(
			{ holder, fetch },
			{ key: 'k', label: 'Declined', ...noCallbacks(), onCommitted: () => (committed += 1) }
		)(asEvent(event));

		await expect(held[0]!.commit()).rejects.toThrow();
		expect(committed).toBe(0);
	});

	// The store stops calling it pending before the request returns, so the sending mark must be set before anything is awaited, or the row reappeared as open.
	it('says the answer is on its way before it awaits the request', async () => {
		const { holder, held } = recordingHolder();
		let release = () => {};
		const inFlight = new Promise<Response>((resolve) => {
			release = () =>
				resolve({ ok: true, status: 200, json: async () => ({ type: 'success' }) } as Response);
		});
		const order: string[] = [];
		const { event } = submitEvent('/x?/dismissSuggestion', {});

		heldAnswer(
			{ holder, fetch: () => inFlight },
			{
				key: 'k',
				label: 'Declined',
				onSending: () => void order.push('sending'),
				onCommitted: () => void order.push('committed'),
				onFailed: () => void order.push('failed')
			}
		)(asEvent(event));

		const commit = held[0]!.commit();
		// Nothing awaited yet: the mark is already set, so no observer can mistake this for an undo.
		expect(order).toEqual(['sending']);
		release();
		await commit;
		expect(order).toEqual(['sending', 'committed']);
	});

	it('puts the claim back where the list can see it when the send failed', async () => {
		const { holder, held } = recordingHolder();
		const { fetch } = fakeFetch({ ok: false });
		const order: string[] = [];
		const { event } = submitEvent('/x?/dismissSuggestion', {});

		heldAnswer(
			{ holder, fetch },
			{
				key: 'k',
				label: 'Declined',
				onSending: () => void order.push('sending'),
				onCommitted: () => void order.push('committed'),
				onFailed: (error) => void order.push(`failed: ${String(error)}`)
			}
		)(asEvent(event));

		await expect(held[0]!.commit()).rejects.toThrow();
		expect(order).toEqual([
			'sending',
			'failed: ActionFailedError: /x?/dismissSuggestion answered 500'
		]);
	});
});
