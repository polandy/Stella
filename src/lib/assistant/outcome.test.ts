import { describe, expect, it } from 'bun:test';
import { sortOutcomeOf } from './outcome';

const sorted = {
	intent: 'moment' as const,
	people: [],
	proposals: [],
	notYet: [],
	unread: 0,
	names: {},
	context: {}
};

describe('sortOutcomeOf', () => {
	it('hands over what the action sorted out', () => {
		expect(sortOutcomeOf({ type: 'success', data: { sorted } })).toEqual({
			kind: 'sorted',
			sorted
		});
	});

	it('passes on the words of a refusal', () => {
		expect(sortOutcomeOf({ type: 'failure', data: { assistantError: 'Not reachable.' } })).toEqual({
			kind: 'failed',
			message: 'Not reachable.'
		});
	});

	it('fails without words for anything else', () => {
		for (const result of [
			{ type: 'error' },
			{ type: 'redirect' },
			{ type: 'success', data: {} },
			{ type: 'success', data: { sorted: { people: [] } } },
			{ type: 'success', data: { sorted: { ...sorted, notYet: undefined } } },
			{ type: 'failure', data: { assistantError: 7 } }
		])
			expect(sortOutcomeOf(result)).toEqual({ kind: 'failed', message: null });
	});
});
