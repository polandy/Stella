import { describe, expect, it } from 'bun:test';
import { takeFiles } from './take-files.js';

/** A file field as the browser behaves: writing `''` to `value` empties `files` in place. */
function fileField(picked: File[]) {
	const files = [...picked];
	return {
		files,
		set value(next: string) {
			if (next === '') files.length = 0;
		}
	};
}

describe('takeFiles', () => {
	const kite = new File(['k'], 'kite.png');
	const drum = new File(['d'], 'drum.png');

	it('hands over every picked file and empties the field, so the same file picked again fires', () => {
		const field = fileField([kite, drum]);
		expect(takeFiles(field)).toEqual([kite, drum]);
		expect(field.files).toEqual([]);
	});

	it('hands over nothing for a field without a file list', () => {
		expect(takeFiles({ files: null, value: '' })).toEqual([]);
	});
});
