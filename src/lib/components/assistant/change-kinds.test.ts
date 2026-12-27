import { describe, expect, it } from 'bun:test';
import { KINDS, RECORD_NOUNS } from './change-kinds';

describe('the rows of own words, a description and a gender', () => {
	it('carry their own icon and name', () => {
		expect(KINDS['journal.edit']).toEqual({ icon: 'journal', data: 'journal' });
		expect(KINDS['journal.remove']).toEqual({ icon: 'journal', data: 'journal' });
		expect(KINDS['note.edit']).toEqual({ icon: 'note', data: 'note' });
		expect(KINDS['description.set']).toEqual({ icon: 'write', data: 'description' });
		expect(KINDS['gender.set']).toEqual({ icon: 'rename', data: 'gender' });
	});

	it('look for a moment or a note, which the sentence for none found names', () => {
		expect(RECORD_NOUNS['journal.edit']).toBe('moment');
		expect(RECORD_NOUNS['journal.remove']).toBe('moment');
		expect(RECORD_NOUNS['note.edit']).toBe('note');
	});
});
