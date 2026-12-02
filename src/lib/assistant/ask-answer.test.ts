import { describe, expect, it } from 'bun:test';
import { askOutcomeOf, lookedUpParts, type AskAnswer } from './ask-answer';

const answer: AskAnswer = {
	text: 'A fondue set.',
	sources: [
		{ kind: 'gift', label: 'A fondue set', person: 'Lea', href: '/contacts/c1', private: false }
	],
	lookedUp: [{ tool: 'person', argument: 'Lea' }]
};

describe('askOutcomeOf', () => {
	it('reads the answer the action sent', () => {
		expect(askOutcomeOf({ type: 'success', data: { answer } })).toEqual({
			kind: 'answered',
			answer
		});
	});

	it('reads no answer to an empty question as none', () => {
		expect(askOutcomeOf({ type: 'success', data: { answer: null } })).toEqual({
			kind: 'answered',
			answer: null
		});
	});

	it('takes the server’s words for a failure, and none for anything else', () => {
		expect(askOutcomeOf({ type: 'failure', data: { assistantError: 'Not reachable.' } })).toEqual({
			kind: 'failed',
			message: 'Not reachable.'
		});
		expect(askOutcomeOf({ type: 'failure', data: {} })).toEqual({ kind: 'failed', message: null });
		expect(askOutcomeOf({ type: 'redirect' })).toEqual({ kind: 'failed', message: null });
		expect(askOutcomeOf({ type: 'success', data: { answer: { text: 'x' } } })).toEqual({
			kind: 'failed',
			message: null
		});
	});
});

describe('lookedUpParts', () => {
	it('words each lookup in the reader’s language, in order', () => {
		const words = {
			person: (name: string) => name,
			upcoming: (days: number) => `the next ${days} days`,
			search: (text: string) => `“${text}”`
		};
		expect(
			lookedUpParts(
				[
					{ tool: 'person', argument: 'Lea' },
					{ tool: 'upcoming', argument: '14' },
					{ tool: 'search', argument: 'fondue' }
				],
				words
			)
		).toEqual(['Lea', 'the next 14 days', '“fondue”']);
	});
});
