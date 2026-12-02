import { describe, expect, it } from 'bun:test';
import { authorLabel, firstName } from './author';

describe('authorLabel', () => {
	it('marks the viewer as self, whatever their account is named', () => {
		expect(authorLabel(true, 'Markus Brunner')).toEqual({ self: true });
	});

	it('calls anyone else by the first part of their name', () => {
		expect(authorLabel(false, 'Markus Brunner')).toEqual({ self: false, name: 'Markus' });
		expect(authorLabel(false, 'Lena')).toEqual({ self: false, name: 'Lena' });
	});

	it('says nothing when the author is not a member any more', () => {
		expect(authorLabel(false, null)).toBeNull();
	});

	it('says nothing rather than an empty name for a blank account name', () => {
		expect(authorLabel(false, '   ')).toBeNull();
	});
});

describe('firstName', () => {
	it('is the first word, or null for no name', () => {
		expect(firstName('Markus Brunner')).toBe('Markus');
		expect(firstName(null)).toBeNull();
		expect(firstName('')).toBeNull();
	});
});
