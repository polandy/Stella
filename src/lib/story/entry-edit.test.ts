import { describe, expect, it } from 'bun:test';
import type { LibraryPhoto } from '#lib/immich/library.js';
import { editOf, isEdited, type EditableEntry } from './entry-edit';

const ENTRY: EditableEntry = {
	id: 'e1',
	title: 'Sunday',
	bodyForEdit: 'First steps',
	subjects: [{ id: 'c1' }, { id: 'c2' }]
};
const PICK: LibraryPhoto = {
	id: 'i1',
	takenAt: null,
	thumbnailUrl: '/media/immich/i1',
	previewUrl: '/media/immich/i1'
};

describe('editOf', () => {
	it('starts from the stored text, title and people, with no photo touched', () => {
		expect(editOf(ENTRY)).toMatchObject({
			id: 'e1',
			title: 'Sunday',
			body: 'First steps',
			subjectIds: ['c1', 'c2'],
			removing: [],
			unlinking: [],
			files: [],
			linking: []
		});
	});

	it('starts an entry without a title or text on empty fields', () => {
		expect(editOf({ ...ENTRY, title: null, bodyForEdit: null })).toMatchObject({
			title: '',
			body: ''
		});
	});
});

describe('isEdited', () => {
	it('says no for an editor nobody touched', () => {
		expect(isEdited(editOf(ENTRY))).toBe(false);
	});

	it('says no when the same people stand in another order', () => {
		expect(isEdited({ ...editOf(ENTRY), subjectIds: ['c2', 'c1'] })).toBe(false);
	});

	it.each([
		['the title', { title: '' }],
		['the text', { body: 'First steps!' }],
		['a person taken off', { subjectIds: ['c1'] }],
		['a person swapped', { subjectIds: ['c1', 'c3'] }],
		['a photo marked to go', { removing: ['p1'] }],
		['an Immich photo marked to go', { unlinking: ['i9'] }],
		['a new photo', { files: [new File(['x'], 'a.png')] }],
		['a new Immich photo', { linking: [PICK] }]
	])('says yes for %s', (_, change) => {
		expect(isEdited({ ...editOf(ENTRY), ...change })).toBe(true);
	});
});
