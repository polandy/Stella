import { describe, expect, it, spyOn } from 'bun:test';
import { createUpcitemdbSource, readUpcitemdbAnswer, upcitemdbUrl } from './upcitemdb';

// Answers recorded 2026-12-28, shortened.
const hit: unknown = JSON.parse(
	'{"code":"OK","total":1,"offset":0,"items":[{"ean":"4005556264469","title":"Ravensburger Das Verrückte Labyrinth","description":"","brand":"Ravensburger","model":"","category":"Toys & Games > Toys > Building Toys","images":[],"offers":[]}]}'
);
const miss = { code: 'OK', total: 0, offset: 0, items: [] };
const tooFast = { code: 'TOO_FAST', message: 'Please slow down!' };

const LABYRINTH = {
	title: 'Ravensburger Das Verrückte Labyrinth',
	brand: 'Ravensburger',
	source: 'upcitemdb',
	pictures: [],
	description: null
} as const;

/** Answers with what the test planted and records how it was called. */
function stubFetch(response: Response) {
	const calls: Array<{ url: string; headers: Headers; signal: RequestInit['signal'] }> = [];
	const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
		calls.push({ url: String(input), headers: new Headers(init?.headers), signal: init?.signal });
		return response;
	}) as typeof globalThis.fetch;
	return { fetch, calls };
}

const uno = {
	title: 'Uno',
	brand: null,
	source: 'upcitemdb',
	pictures: [],
	description: null
} as const;

describe('readUpcitemdbAnswer', () => {
	it('reads the first item', () => {
		expect(readUpcitemdbAnswer(hit)).toEqual(LABYRINTH);
	});

	it('keeps the first three https pictures', () => {
		const images = [
			'http://a.example/1.jpg',
			'https://b.example/2.jpg',
			7,
			'https://c.example/3.jpg',
			'https://d.example/4.jpg',
			'https://e.example/5.jpg'
		];
		expect(readUpcitemdbAnswer({ items: [{ title: 'Uno', brand: 'Mattel', images }] })).toEqual({
			...uno,
			brand: 'Mattel',
			pictures: ['https://b.example/2.jpg', 'https://c.example/3.jpg', 'https://d.example/4.jpg']
		});
	});

	it.each([
		[{ title: 'Uno', images: 'x' }, uno],
		[
			{ title: 'Uno', description: ' The classic card game.<br>For 2 to 10 players. ' },
			{ ...uno, description: 'The classic card game. For 2 to 10 players.' }
		],
		[{ title: 'Uno', description: 42 }, uno],
		[
			{ title: 'Uno', brand: ' Mattel ' },
			{ ...uno, brand: 'Mattel' }
		],
		[{ title: 'Uno', description: '<br>' }, uno],
		[
			{ title: ' Lego Duplo 10914 ', brand: '' },
			{ ...uno, title: 'Lego Duplo 10914' }
		]
	])('reads the item %p', (item, expected) => {
		expect(readUpcitemdbAnswer({ items: [item] })).toEqual(expected);
	});

	it.each([
		[miss],
		[{ items: [{ title: 42 }] }],
		[{ items: [{ title: '  ' }] }],
		[{ items: 'x' }],
		[{ items: null }],
		[{ items: [null] }],
		[null],
		['text']
	])('finds nothing in %p', (answer) => {
		expect(readUpcitemdbAnswer(answer)).toBeNull();
	});
});

describe('createUpcitemdbSource', () => {
	const lookUp = (fetch: typeof globalThis.fetch) =>
		createUpcitemdbSource({ version: '0.1.37', fetch })('4005556264469');

	it('asks the free lookup, naming itself', async () => {
		expect(upcitemdbUrl('0746775036744')).toBe(
			'https://api.upcitemdb.com/prod/trial/lookup?upc=0746775036744'
		);
		const { fetch, calls } = stubFetch(new Response(JSON.stringify(hit)));

		expect(await lookUp(fetch)).toEqual(LABYRINTH);
		expect(calls[0]?.url).toBe(upcitemdbUrl('4005556264469'));
		expect(calls[0]?.headers.get('user-agent')).toBe('Stella/0.1.37');
		expect(calls[0]?.headers.get('accept')).toBe('application/json');
		expect(calls[0]?.signal).toBeInstanceOf(AbortSignal);
	});

	it('refuses an answer over 64 kB', async () => {
		const { fetch } = stubFetch(new Response(JSON.stringify(hit) + ' '.repeat(64 * 1024)));

		await expect(lookUp(fetch)).rejects.toThrow('more than');
	});

	it('waits 4 seconds for the answer', async () => {
		const timeout = spyOn(AbortSignal, 'timeout');
		try {
			await lookUp(stubFetch(new Response(JSON.stringify(miss))).fetch);

			expect(timeout.mock.calls).toEqual([[4_000]]);
		} finally {
			timeout.mockRestore();
		}
	});

	it('takes an answer of exactly 64 kB', async () => {
		const text = JSON.stringify(miss);
		const { fetch } = stubFetch(new Response(text + ' '.repeat(64 * 1024 - text.length)));

		expect(await lookUp(fetch)).toBeNull();
	});

	it('rejects when the service refuses', async () => {
		const { fetch } = stubFetch(new Response(JSON.stringify(tooFast), { status: 429 }));

		await expect(lookUp(fetch)).rejects.toThrow('upcitemdb answered 429');
	});
});
