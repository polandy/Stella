import { describe, expect, it } from 'bun:test';
import { refusalMessage } from './refusal';

describe('refusalMessage', () => {
	it('reads a row error carrying a message', () => {
		expect(refusalMessage({ planRowError: { planId: 'p1', message: 'On another day' } })).toBe(
			'On another day'
		);
	});
	it('reads why a gift or a group of ideas stays', () => {
		expect(refusalMessage({ giftRowError: { giftId: 'g', message: 'Stays.' } })).toBe('Stays.');
		expect(refusalMessage({ giftGroupError: { groupId: 'gg', message: 'Kept.' } })).toBe('Kept.');
	});
	it('reads a plain text error', () => {
		expect(refusalMessage({ planTickError: 'Moved' })).toBe('Moved');
	});
	it('says nothing for data without an error key, empty or not an object', () => {
		expect(refusalMessage({ other: 'x' })).toBeNull();
		expect(refusalMessage({ planRowError: { planId: 'p1' } })).toBeNull();
		expect(refusalMessage(undefined)).toBeNull();
		expect(refusalMessage('[]')).toBeNull();
	});
});
