import { describe, expect, it } from 'bun:test';
import {
	postStockSuggest,
	suggestNote,
	type StockSuggestCall,
	type SuggestState
} from './stock-suggest';

type Sent = Parameters<StockSuggestCall['fetch']>[1];

/** A server whose action result is `result`; the real reader is SvelteKit's `deserialize`. */
function answering(result: unknown) {
	const calls: { url: string; init: Sent }[] = [];
	const deps: StockSuggestCall = {
		fetch: async (url, init) => {
			calls.push({ url, init });
			return new Response(JSON.stringify(result));
		},
		read: (text) => JSON.parse(text)
	};
	return { calls, deps };
}
const signal = () => new AbortController().signal;
const about = { stockItemId: 'kite' };
const card = {
	contactId: 'mia',
	stockItemId: 'kite',
	reason: 'Fits.',
	occasion: 'birthday',
	on: '2027-02-14'
};

describe('postStockSuggest', () => {
	it('posts the item, or the person, and hands the cards back', async () => {
		const suggestions = { cards: [card], leftOut: 1 };
		const { calls, deps } = answering({ type: 'success', status: 200, data: { suggestions } });
		const abort = signal();
		expect(await postStockSuggest(deps, about, abort)).toEqual({
			phase: 'done',
			cards: [card],
			leftOut: 1
		} as never);
		await postStockSuggest(deps, { contactId: 'mia' }, abort);
		expect(calls.map((call) => call.url)).toEqual(Array(2).fill('/gifts/stock?/suggest'));
		expect(calls[0]!.init.method).toBe('POST');
		expect(calls[0]!.init.headers).toEqual({ 'x-sveltekit-action': 'true' });
		expect(calls[0]!.init.signal).toBe(abort);
		expect(calls.map((call) => [...call.init.body.entries()])).toEqual([
			[['stockItemId', 'kite']],
			[['contactId', 'mia']]
		]);
	});

	it('says why it failed in the server’s words', async () => {
		const { deps } = answering({
			type: 'failure',
			status: 504,
			data: { assistantError: 'Too long.' }
		});
		expect(await postStockSuggest(deps, about, signal())).toEqual({
			phase: 'failed',
			message: 'Too long.'
		});
	});

	it.each([
		['a crash', { type: 'error', error: { message: 'boom' } }],
		['a session that ended', { type: 'redirect', status: 303, location: '/login' }],
		['a success without suggestions', { type: 'success', status: 200, data: {} }],
		['suggestions of another shape', { type: 'success', data: { suggestions: { cards: 'x' } } }]
	])('fails without words on %s', async (_, result) => {
		expect(await postStockSuggest(answering(result).deps, about, signal())).toEqual({
			phase: 'failed',
			message: null
		});
	});

	it('fails without words when the request does not get through', async () => {
		const deps: StockSuggestCall = {
			fetch: async () => {
				throw new TypeError('Failed to fetch');
			},
			read: () => {
				throw new Error('nothing to read');
			}
		};
		expect(await postStockSuggest(deps, about, signal())).toEqual({
			phase: 'failed',
			message: null
		});
	});

	it('is idle again once it was given up, whatever came back', async () => {
		const gone = new AbortController();
		gone.abort();
		const late = answering({ type: 'success', data: { suggestions: { cards: [], leftOut: 0 } } });
		expect(await postStockSuggest(late.deps, about, gone.signal)).toEqual({ phase: 'idle' });
		const thrown: StockSuggestCall = {
			fetch: async () => {
				throw gone.signal.reason;
			},
			read: () => ({ type: 'success' })
		};
		expect(await postStockSuggest(thrown, about, gone.signal)).toEqual({ phase: 'idle' });
	});
});

describe('suggestNote', () => {
	const at = (state: SuggestState, elapsed = 0) => suggestNote(state, elapsed);

	it('says that it reads, and from five seconds on for how long', () => {
		const reading: SuggestState = { phase: 'reading' };
		expect(at(reading)).toEqual({ kind: 'reading' });
		expect(at(reading, 4_999)).toEqual({ kind: 'reading' });
		expect(at(reading, 5_000)).toEqual({ kind: 'still', seconds: 5 });
		expect(at(reading, 61_900)).toEqual({ kind: 'still', seconds: 61 });
	});

	it('tells nothing found, and nothing found that fits, from cards', () => {
		const done = (cards: number, leftOut: number): SuggestState => ({
			phase: 'done',
			cards: Array(cards).fill(card),
			leftOut
		});
		expect(at(done(0, 0))).toEqual({ kind: 'none' });
		expect(at(done(0, 2))).toEqual({ kind: 'none' });
		expect(at(done(2, 0))).toBeNull();
		expect(at(done(2, 1))).toEqual({ kind: 'leftOut', count: 1 });
	});

	it('has the failure’s own words, or none of its own', () => {
		expect(at({ phase: 'failed', message: 'Too long.' })).toEqual({
			kind: 'failed',
			message: 'Too long.'
		});
		expect(at({ phase: 'failed', message: null })).toEqual({ kind: 'failed', message: null });
		expect(at({ phase: 'idle' })).toBeNull();
	});
});
