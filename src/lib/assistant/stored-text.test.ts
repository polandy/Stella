import { describe, expect, it } from 'bun:test';
import { handlesIn, shownText, spokenText, storedText } from './stored-text';

const people = [
	{ id: 'lea', displayName: 'Lea Muster', firstName: 'Lea', lastName: 'Muster' },
	{ id: 'lea2', displayName: 'Lea Muster', firstName: 'Lea', lastName: 'Muster' }
];
const stored = 'Mit @{contact:lea} und @{contact:lea2} bei @{contact:hidden}';
const handles = handlesIn(stored, people);

describe('a stored text and its mentions', () => {
	it('shows each as its handle, one the member does not see as it is stored', () => {
		expect(shownText(stored, handles)).toBe('Mit @LeaMuster und @LeaMuster bei @{contact:hidden}');
		expect(shownText('Kino')).toBe('Kino');
	});

	it('is spoken of by the names', () => {
		expect(spokenText(stored, handles)).toBe('Mit Lea Muster und Lea Muster bei @{contact:hidden}');
	});

	it('comes back as stored, two namesakes in their order', () => {
		expect(storedText(shownText(stored, handles), handles)).toBe(stored);
	});

	it('names nobody by part of a longer handle or an address', () => {
		const other = '@LeaMusterfrau, x@LeaMuster';
		expect(storedText(other, handles)).toBe(other);
	});
});
