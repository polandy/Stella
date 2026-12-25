import { describe, expect, it } from 'bun:test';
import { SLOW_HINT_AFTER_MS, waitingOf } from './waiting';

describe('waitingOf', () => {
	const table: [string, number, number, boolean][] = [
		['at the start', 0, 60, false],
		['a moment before five seconds', SLOW_HINT_AFTER_MS - 1, 60, false],
		['at five seconds', SLOW_HINT_AFTER_MS, 60, true],
		['long after', 67_999, 60, true],
		['a clock that stepped back', -1200, 60, false],
		['before five seconds, another limit', 4999, 25, false],
		['after five seconds, another limit', 5000, 25, true]
	];
	for (const [name, elapsed, limit, slow] of table)
		it(`${name}: slow ${slow}, limit ${limit}`, () =>
			expect(waitingOf(elapsed, limit)).toEqual({ slow, limit }));

	it('waits five seconds before it says anything', () => expect(SLOW_HINT_AFTER_MS).toBe(5000));
});
