import { describe, expect, it } from 'bun:test';
import { refusedDeleteOf, refusedMergeOf, type PersonForm } from './types';

const formWith = (data: object) => data as PersonForm;

describe('what a refused action left for its step', () => {
	it('reads why a delete was refused, and no merge from it', () => {
		const form = formWith({ deleteError: 'It stays.' });
		expect(refusedDeleteOf(form)).toBe('It stays.');
		expect(refusedMergeOf(form)).toBeNull();
	});

	it('reads whom a refused merge named, and no delete from it', () => {
		const form = formWith({ mergeError: 'No.', mergedId: 'ben' });
		expect(refusedMergeOf(form)).toBe('ben');
		expect(refusedDeleteOf(form)).toBeNull();
	});

	it('finds nothing without an answer, or where the reason is no text', () => {
		expect(refusedDeleteOf(null)).toBeNull();
		expect(refusedDeleteOf(formWith({ deleteError: undefined }))).toBeNull();
	});
});
