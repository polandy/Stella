import { describe, expect, it } from 'bun:test';
import type { CodeAnswer } from './code-form';
import { createCodeLookup, LOOKUP_DELAY_MS, removalHolds } from './code-lookup';

const CODE = '4002051741938';
const OTHER = '4005556264469';
const UNKNOWN: CodeAnswer = { status: 'unknown' };

/** A timer the test runs, and requests the test answers. */
function harness(
	before: (code: string) => Promise<void> = async () => {},
	timing: { delayMs?: number; timeoutMs?: number } = {}
) {
	const timers = new Map<number, { run: () => void; ms: number }>();
	const requests: { url: string; signal: AbortSignal; answer: (r: Response | Error) => void }[] =
		[];
	const answers: (CodeAnswer | null)[] = [];
	const failures: unknown[] = [];
	const revisions: boolean[] = [];
	let handle = 0;
	const lookup = createCodeLookup(
		{
			scheduler: {
				setTimeout: (run, ms) => (timers.set(++handle, { run, ms }), handle),
				clearTimeout: (id) => void timers.delete(id as number)
			},
			fetch: (url, { signal }) =>
				new Promise<Response>((resolve, reject) => {
					requests.push({
						url,
						signal,
						answer: (r) => (r instanceof Error ? reject(r) : resolve(r))
					});
				}),
			before,
			report: (error) => failures.push(error),
			...timing
		},
		(answer, revisesFields) => (answers.push(answer), revisions.push(revisesFields))
	);
	const settle = async () => {
		for (let turn = 0; turn < 10; turn++) await Promise.resolve();
	};
	const fire = async () => {
		for (const [id, timer] of [...timers]) {
			timers.delete(id);
			timer.run();
		}
		await settle();
	};
	const ask = (text: string, over: { isPrivate?: boolean; online?: boolean } = {}) =>
		lookup.ask({ text, isPrivate: false, online: true, ...over });
	return { lookup, ask, fire, settle, timers, requests, answers, failures, revisions };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('createCodeLookup', () => {
	it('waits as long as it is told to, not at all for a code already whole', () => {
		const h = harness(undefined, { delayMs: 0 });
		h.ask(CODE);
		expect([...h.timers.values()].map((t) => t.ms)).toEqual([0]);
	});

	it('gives a request up after its time limit and says so', async () => {
		const h = harness(undefined, { delayMs: 0, timeoutMs: 10_000 });
		h.ask(CODE);
		await h.fire();
		expect([...h.timers.values()].map((t) => t.ms)).toEqual([10_000]);
		await h.fire();
		expect(h.requests[0]!.signal.aborted).toBe(true);
		expect(h.answers.at(-1)).toEqual({ status: 'unavailable' });
		expect(h.failures).toHaveLength(1);
		// A late answer changes nothing.
		h.requests[0]!.answer(json(UNKNOWN));
		await h.settle();
		expect(h.answers.at(-1)).toEqual({ status: 'unavailable' });
	});

	it('leaves no time limit behind an answer in time', async () => {
		const h = harness(undefined, { delayMs: 0, timeoutMs: 10_000 });
		h.ask(CODE);
		await h.fire();
		h.requests[0]!.answer(json(UNKNOWN));
		await h.settle();
		expect(h.timers.size).toBe(0);
		expect(h.failures).toEqual([]);
	});

	it('asks once, after the delay from the last keystroke', async () => {
		const h = harness();
		h.ask('4002051741938');
		h.ask('400205174193');
		h.ask('40020517 41938');
		expect([...h.timers.values()].map((t) => t.ms)).toEqual([LOOKUP_DELAY_MS]);
		expect(LOOKUP_DELAY_MS).toBe(400);
		expect(h.requests).toHaveLength(0);
		await h.fire();
		expect(h.requests.map((r) => r.url)).toEqual([`/api/stock/lookup?code=${CODE}`]);
		h.requests[0]!.answer(json(UNKNOWN));
		await h.settle();
		expect(h.answers.at(-1)).toEqual(UNKNOWN);
	});

	it('does not ask again for the same code typed differently', async () => {
		const h = harness();
		h.ask(CODE);
		await h.fire();
		h.ask(`${CODE} `);
		expect(h.timers.size).toBe(0);
		expect(h.requests[0]!.signal.aborted).toBe(false);
	});

	it('asks with private=1 when the item is to be private', async () => {
		const h = harness();
		h.ask(CODE, { isPrivate: true });
		await h.fire();
		expect(h.requests[0]!.url).toBe(`/api/stock/lookup?code=${CODE}&private=1`);
	});

	it('asks nothing for no code, a bad code or without a connection', async () => {
		const h = harness();
		h.ask('');
		h.ask('4002051741939');
		h.ask(CODE, { online: false });
		await h.fire();
		expect(h.requests).toHaveLength(0);
		h.ask(CODE);
		await h.fire();
		expect(h.requests).toHaveLength(1);
	});

	it('takes the answer back and aborts the request when the code changes', async () => {
		const h = harness();
		h.ask(CODE);
		await h.fire();
		h.ask(OTHER);
		expect(h.requests[0]!.signal.aborted).toBe(true);
		h.requests[0]!.answer(json(UNKNOWN));
		await h.settle();
		expect(h.answers.filter((a) => a !== null)).toEqual([]);
		expect(h.answers.at(-1)).toBeNull();
		expect(h.failures).toEqual([]);
	});

	it('says unavailable, and reports why, when the request fails or is refused', async () => {
		for (const reply of [new Error('offline'), json({ error: {} }, 401)]) {
			const h = harness();
			h.ask(CODE);
			await h.fire();
			h.requests[0]!.answer(reply);
			await h.settle();
			expect(h.answers.at(-1)).toEqual({ status: 'unavailable' });
			expect(h.failures).toHaveLength(1);
		}
	});

	it('asks only once what stands in the way is done, and not at all if stopped meanwhile', async () => {
		let release = () => {};
		const seen: string[] = [];
		const h = harness((code) => {
			seen.push(code);
			return new Promise<void>((resolve) => (release = resolve));
		});
		h.ask(CODE);
		await h.fire();
		expect(seen).toEqual([CODE]);
		expect(h.requests).toHaveLength(0);
		h.lookup.stop();
		release();
		await h.settle();
		expect(h.requests).toHaveLength(0);
	});

	it('revises the fields when the code changes, not when only the question about it does', async () => {
		const h = harness();
		h.ask(CODE);
		h.ask(CODE, { isPrivate: true });
		h.ask(OTHER, { isPrivate: true });
		h.ask('', { isPrivate: true });
		expect(h.revisions).toEqual([true, false, true, true]);
	});

	it('revises the fields with an answer, not with a request that failed', async () => {
		const h = harness();
		h.ask(CODE);
		await h.fire();
		h.requests[0]!.answer(json(UNKNOWN));
		await h.settle();
		expect([h.answers.at(-1), h.revisions.at(-1)]).toEqual([UNKNOWN, true]);
		h.ask(CODE, { isPrivate: true });
		await h.fire();
		h.requests[1]!.answer(new Error('offline'));
		await h.settle();
		expect([h.answers.at(-1), h.revisions.at(-1)]).toEqual([{ status: 'unavailable' }, false]);
	});

	it('keeps the answer when only the connection goes', async () => {
		const h = harness();
		h.ask(CODE);
		await h.fire();
		h.requests[0]!.answer(json(UNKNOWN));
		await h.settle();
		h.ask(CODE, { online: false });
		expect(h.answers.at(-1)).toEqual(UNKNOWN);
	});

	it('asks the same code again after a failed request or a question put offline', async () => {
		const h = harness();
		h.ask(CODE);
		await h.fire();
		h.requests[0]!.answer(new Error('offline'));
		await h.settle();
		h.ask(CODE);
		await h.fire();
		expect(h.requests).toHaveLength(2);
		h.ask(CODE, { isPrivate: true, online: false });
		h.ask(CODE, { isPrivate: true });
		await h.fire();
		expect(h.requests).toHaveLength(3);
	});

	it('takes a failed code back once the field no longer holds one', async () => {
		const h = harness();
		h.ask(CODE);
		h.ask(CODE, { isPrivate: true, online: false });
		h.ask('', { isPrivate: true, online: false });
		expect(h.answers.at(-1)).toBeNull();
		expect(h.revisions.at(-1)).toBe(true);
	});

	it('asks anew after a stop', async () => {
		const h = harness();
		h.ask(CODE);
		h.lookup.stop();
		expect(h.timers.size).toBe(0);
		h.ask(CODE);
		expect(h.timers.size).toBe(1);
	});
});

describe('removalHolds', () => {
	const items = [
		{ id: 's1', ean: CODE },
		{ id: 's2', ean: null }
	];

	it('is true while a box with the code waits out its Undo window', () => {
		expect(removalHolds(items, CODE, (id) => id === 's1')).toBe(true);
	});

	it('is false for another box leaving, another code, or none leaving', () => {
		expect(removalHolds(items, CODE, (id) => id === 's2')).toBe(false);
		expect(removalHolds(items, OTHER, () => true)).toBe(false);
		expect(removalHolds(items, CODE, () => false)).toBe(false);
	});
});
