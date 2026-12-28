import { describe, expect, it } from 'bun:test';
import type { LibraryPhoto } from '#lib/immich/library.js';
import {
	broughtBack,
	EMPTY_DRAFT,
	holdsNoMoreThan,
	withPicked,
	isWorthUndo,
	type JournalDraft
} from './journal-draft';

const draft = (fields: Partial<JournalDraft> = {}): JournalDraft => ({ ...EMPTY_DRAFT, ...fields });
const picture = (name: string) => new File(['x'], name, { type: 'image/png' });
const fromImmich = (id: string): LibraryPhoto => ({
	id,
	takenAt: null,
	thumbnailUrl: `/media/immich/${id}`,
	previewUrl: `/media/immich/${id}`
});

describe('holdsNoMoreThan', () => {
	const sent = draft({ title: 'Sunday', body: 'First steps' });

	it('holds no more than what was sent when it says the same, spaces and lost photos aside', () => {
		const form = draft({ title: ' Sunday', body: 'First steps\n', day: '2019-03-09' });
		expect(holdsNoMoreThan(form, { ...sent, files: [picture('a.png')] })).toBe(true);
	});

	it.each([
		['another text', { body: 'First steps, twice' }],
		['another title', { title: 'Monday' }],
		['another audience', { visibility: 'private' as const }],
		['a picture picked since', { files: [picture('b.png')] }],
		['a photo from Immich picked since', { linking: [fromImmich('i1')] }]
	])('holds more with %s', (_, since) => {
		expect(holdsNoMoreThan({ ...sent, ...since }, sent)).toBe(false);
	});
});

describe('isWorthUndo', () => {
	it.each([
		['a text', { body: 'First steps' }],
		['a title alone', { title: 'Sunday' }],
		['a photo from the device alone', { files: [picture('a.png')] }],
		['a photo from Immich alone', { linking: [fromImmich('i1')] }]
	])('offers %s back', (_, fields) => {
		expect(isWorthUndo(draft(fields))).toBe(true);
	});

	it.each([
		['nothing', {}],
		['only spaces', { title: ' ', body: ' \n ' }],
		['only another day and audience', { day: '2026-01-02', visibility: 'private' as const }]
	])('has nothing to offer back for %s', (_, fields) => {
		expect(isWorthUndo(draft(fields))).toBe(false);
	});
});

describe('broughtBack', () => {
	const held = draft({
		title: 'Sunday',
		body: 'First steps',
		day: '2026-10-04',
		visibility: 'private',
		files: [picture('a.png')],
		linking: [fromImmich('i1')]
	});

	it('brings back text, title, day, photos and audience as they were', () => {
		expect(broughtBack(held, EMPTY_DRAFT)).toEqual(held);
	});

	it('puts what was written since below the text, and its photos behind', () => {
		const later = picture('b.png');
		const back = broughtBack(
			held,
			draft({
				body: 'Written since',
				files: [later],
				linking: [fromImmich('i1'), fromImmich('i2')]
			})
		);
		expect(back.body).toBe('First steps\n\nWritten since');
		expect(back.files).toEqual([held.files[0]!, later]);
		expect(back.linking.map((photo) => photo.id)).toEqual(['i1', 'i2']);
	});

	it('takes the title and the day given since where the text brought back had none', () => {
		const back = broughtBack(
			draft({ body: 'First steps' }),
			draft({ title: 'Later', day: '2026-02-03' })
		);
		expect(back).toMatchObject({ title: 'Later', day: '2026-02-03', body: 'First steps' });
	});

	it('keeps a second title as a line above the text it headed', () => {
		const back = broughtBack(held, draft({ title: 'Monday', body: 'Written since' }));
		expect(back).toMatchObject({
			title: 'Sunday',
			body: 'First steps\n\nMonday\nWritten since'
		});
	});

	it('writes the same title once', () => {
		const back = broughtBack(held, draft({ title: 'Sunday', body: 'Written since' }));
		expect(back.body).toBe('First steps\n\nWritten since');
	});

	it('stays private when what was written since is private', () => {
		const shared = draft({ body: 'First steps' });
		const secret = draft({ body: 'Written since', visibility: 'private' });
		expect(broughtBack(shared, secret).visibility).toBe('private');
	});

	it('ignores the audience of an empty form', () => {
		const shared = draft({ body: 'First steps' });
		expect(broughtBack(shared, draft({ visibility: 'private' })).visibility).toBe('shared');
	});
});

describe('withPicked', () => {
	const ids = (photos: readonly LibraryPhoto[]) => photos.map((photo) => photo.id);

	it('adds the photos picked, after those there', () => {
		expect(ids(withPicked([fromImmich('a')], [fromImmich('b'), fromImmich('c')]))).toEqual([
			'a',
			'b',
			'c'
		]);
	});

	it('leaves out one that is picked already, or that the entry refers to', () => {
		const picked = [fromImmich('a'), fromImmich('b'), fromImmich('c')];
		expect(ids(withPicked([fromImmich('a')], picked, { referred: ['b'] }))).toEqual(['a', 'c']);
	});

	it('takes no more than fit, the first ones kept', () => {
		const picked = [fromImmich('b'), fromImmich('c')];
		expect(ids(withPicked([fromImmich('a')], picked, { limit: 2 }))).toEqual(['a', 'b']);
	});

	it('stays as it was when nothing is picked', () => {
		expect(ids(withPicked([fromImmich('a')], []))).toEqual(['a']);
	});
});
