import { describe, expect, it } from 'bun:test';
import type { AssistantSummary } from './settings';
import { SLOW_HINT_AFTER_MS, limitSecondsOf, waitingOf } from './waiting';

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

describe('limitSecondsOf', () => {
	const http = (timeoutSeconds: number): AssistantSummary => ({
		mode: 'http',
		url: 'http://model.local',
		model: 'm',
		key: null,
		temperature: null,
		reasoningEffort: null,
		timeoutSeconds
	});
	const table: [string, AssistantSummary | null, number][] = [
		['a configured limit of 90', http(90), 90],
		['a configured limit of 25', http(25), 25],
		['the demo', { mode: 'demo' }, 60],
		['no assistant', null, 60]
	];
	for (const [name, summary, seconds] of table)
		it(`${name}: ${seconds} s`, () => expect(limitSecondsOf(summary, 60)).toBe(seconds));
});
