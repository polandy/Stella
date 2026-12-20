import { describe, expect, it } from 'bun:test';
import { OneAsk } from './one-ask';

/** A post the test answers by hand, recording each request's signal. */
function heldPost() {
	const asked: { signal: AbortSignal; answer: (text: string) => void }[] = [];
	const post = (signal: AbortSignal) =>
		new Promise<string>((answer) => asked.push({ signal, answer }));
	return { asked, post };
}

describe('OneAsk', () => {
	it('hands on the answer and is free again', async () => {
		const { asked, post } = heldPost();
		const one = new OneAsk();
		const pending = one.ask(post);
		expect(one.busy).toBe(true);
		asked[0]?.answer('sorted');
		expect(await pending).toBe('sorted');
		expect(one.busy).toBe(false);
	});

	it('starts nothing while a request is in flight', async () => {
		const { asked, post } = heldPost();
		const one = new OneAsk();
		const first = one.ask(post);
		expect(one.ask(post)).toBeNull();
		expect(asked).toHaveLength(1);
		asked[0]?.answer('first');
		expect(await first).toBe('first');
	});

	it('cancel aborts the request and drops its late answer', async () => {
		const { asked, post } = heldPost();
		const one = new OneAsk();
		const pending = one.ask(post);
		one.cancel();
		expect(asked[0]?.signal.aborted).toBe(true);
		expect(one.busy).toBe(false);
		asked[0]?.answer('late');
		expect(await pending).toBeUndefined();
	});

	it('after a cancel a new request gets only its own answer', async () => {
		const { asked, post } = heldPost();
		const one = new OneAsk();
		const stale = one.ask(post);
		one.cancel();
		const fresh = one.ask(post);
		expect(asked).toHaveLength(2);
		asked[0]?.answer('old');
		expect(await stale).toBeUndefined();
		// The stale answer did not free the fresh request.
		expect(one.busy).toBe(true);
		asked[1]?.answer('new');
		expect(await fresh).toBe('new');
	});

	it('cancel with nothing in flight changes nothing', () => {
		const one = new OneAsk();
		one.cancel();
		expect(one.busy).toBe(false);
	});
});
