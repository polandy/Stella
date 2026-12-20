import { describe, expect, it } from 'bun:test';
import { SLOW_HINT_AFTER_MS, sortWaiting } from './waiting';

describe('sortWaiting', () => {
	it('only says it reads at first', () => {
		expect(sortWaiting(0)).toEqual({ slow: false, seconds: 0 });
		expect(sortWaiting(SLOW_HINT_AFTER_MS - 1)).toEqual({ slow: false, seconds: 4 });
	});

	it('adds the slow-model hint and the whole seconds from five seconds on', () => {
		expect(SLOW_HINT_AFTER_MS).toBe(5000);
		expect(sortWaiting(5000)).toEqual({ slow: true, seconds: 5 });
		expect(sortWaiting(67_999)).toEqual({ slow: true, seconds: 67 });
	});

	it('reads a clock that stepped back as no time at all', () => {
		expect(sortWaiting(-1200)).toEqual({ slow: false, seconds: 0 });
	});
});
