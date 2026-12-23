import { describe, expect, it } from 'bun:test';
import { refusalOf } from './refusal';

// A refused answer is said above the list (docs/dev/design/screens/coming-up.md).

describe('refusalOf', () => {
	it('says what a refused tick, outing answer or mute answered', () => {
		expect(refusalOf({ todoTickError: 'No tick' })).toBe('No tick');
		expect(refusalOf({ planTickError: 'No done' })).toBe('No done');
		expect(refusalOf({ planRowError: { message: 'No answer' } })).toBe('No answer');
		expect(refusalOf({ dateError: 'No mute' })).toBe('No mute');
	});

	it('says nothing without an answer or a refusal in it', () => {
		expect(refusalOf(null)).toBeNull();
		expect(refusalOf({})).toBeNull();
		expect(refusalOf({ planRowError: null })).toBeNull();
	});
});
