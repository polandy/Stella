import { describe, expect, it } from 'bun:test';
import { logged } from './logged';

const CODE = '4002051741938';

async function failing(error: Error) {
	const lines: string[] = [];
	const source = logged(
		'dnb',
		async () => {
			throw error;
		},
		(line) => lines.push(line)
	);
	await expect(source(CODE)).rejects.toBe(error);
	return lines;
}

describe('logged', () => {
	it('names the source and the status of a refused request', async () => {
		expect(await failing(new Error('dnb answered 429'))).toEqual([
			'product lookup failed: dnb answered 429'
		]);
	});

	it('keeps any other message, which may name the code, out of the log', async () => {
		const error = new TypeError(`Unable to connect: https://example.test/${CODE}`);
		expect(await failing(error)).toEqual(['product lookup failed: dnb TypeError']);
	});

	it('passes a hit and a miss through, logging nothing', async () => {
		const lines: string[] = [];
		const source = logged(
			'dnb',
			async () => null,
			(line) => lines.push(line)
		);
		expect(await source(CODE)).toBeNull();
		expect(lines).toEqual([]);
	});
});
