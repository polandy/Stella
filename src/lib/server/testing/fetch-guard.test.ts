import { describe, expect, it } from 'bun:test';
import { createFetchGuard } from './fetch-guard';

const real = () => {};
const stub = () => {};

describe('the fetch guard', () => {
	it('lets a test that left `fetch` alone pass', () => {
		const scope = { fetch: real };
		expect(createFetchGuard(scope)).not.toThrow();
		expect(scope.fetch).toBe(real);
	});

	it('fails a test that left `fetch` replaced, and puts the real one back', () => {
		const scope = { fetch: real };
		const check = createFetchGuard(scope);
		scope.fetch = stub;
		expect(check).toThrow('this test left globalThis.fetch replaced');
		expect(scope.fetch).toBe(real);
		expect(check).not.toThrow();
	});
});
