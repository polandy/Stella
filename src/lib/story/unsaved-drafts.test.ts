import { describe, expect, it } from 'bun:test';
import type { LibraryPhoto } from '#lib/immich/library.js';
import { EMPTY_DRAFT, type JournalDraft } from './journal-draft';
import { unsavedDrafts, type DraftStorage } from './unsaved-drafts';

const TODAY = '2050-06-15';
const YESTERDAY = '2050-06-14';
const PHOTO = new File(['x'], 'a.png', { type: 'image/png' });

function storageOf(kept = new Map<string, string>()): DraftStorage {
	return {
		getItem: (key) => kept.get(key) ?? null,
		setItem: (key, value) => void kept.set(key, value),
		removeItem: (key) => void kept.delete(key),
		keys: () => [...kept.keys()]
	};
}

const BLOCKED: DraftStorage = {
	getItem: () => {
		throw new Error('blocked');
	},
	setItem: () => {
		throw new Error('blocked');
	},
	removeItem: () => {
		throw new Error('blocked');
	},
	keys: () => {
		throw new Error('blocked');
	}
};

const written = (over: Partial<JournalDraft> = {}): JournalDraft => ({
	...EMPTY_DRAFT,
	body: 'Across the garden',
	...over
});

describe('the moment left unsaved on a journal page (docs/dev/02 §2.20)', () => {
	it('comes back with text, people, title, day and audience', () => {
		const draft = written({
			title: 'First steps',
			body: 'With @{contact:01LENA} in the garden',
			day: '2019-03-09',
			visibility: 'private'
		});
		const storage = storageOf();
		unsavedDrafts(storage, 'anna').keep('lena', draft, { today: TODAY, hadPhotos: false });
		expect(unsavedDrafts(storage, 'anna').read('lena', TODAY)).toEqual({
			draft,
			hadPhotos: false
		});
	});

	it('stays on the day it was written about, and follows today only on that day', () => {
		const drafts = unsavedDrafts(storageOf(), 'anna');
		drafts.keep('lena', written(), { today: YESTERDAY, hadPhotos: false });
		expect(drafts.read('lena', YESTERDAY)?.draft.day).toBeNull();
		expect(drafts.read('lena', TODAY)?.draft.day).toBe(YESTERDAY);
	});

	it('never comes back on a day still to come', () => {
		const drafts = unsavedDrafts(storageOf(), 'anna');
		drafts.keep('lena', written(), { today: TODAY, hadPhotos: false });
		expect(drafts.read('lena', YESTERDAY)?.draft.day).toBeNull();
	});

	it.each([
		['a picture from the device', { files: [PHOTO] }],
		['a photo from Immich', { linking: [{ id: 'asset' } as LibraryPhoto] }]
	])('leaves out %s and remembers there was one', (_, photos) => {
		const drafts = unsavedDrafts(storageOf(), 'anna');
		drafts.keep('lena', written(photos), { today: TODAY, hadPhotos: false });
		expect(drafts.read('lena', TODAY)).toEqual({ draft: written(), hadPhotos: true });
	});

	it('still remembers the photos it lost before', () => {
		const drafts = unsavedDrafts(storageOf(), 'anna');
		drafts.keep('lena', written(), { today: TODAY, hadPhotos: true });
		expect(drafts.read('lena', TODAY)?.hadPhotos).toBe(true);
	});

	it('is kept with a title alone', () => {
		const drafts = unsavedDrafts(storageOf(), 'anna');
		drafts.keep(
			'lena',
			{ ...EMPTY_DRAFT, title: 'First steps' },
			{ today: TODAY, hadPhotos: false }
		);
		expect(drafts.read('lena', TODAY)?.draft.title).toBe('First steps');
	});

	it.each([
		['nothing', {}],
		['only spaces', { title: ' ', body: '\n ' }],
		['only a day and an audience', { day: '2019-03-09', visibility: 'private' as const }],
		['only a picture', { files: [PHOTO] }]
	])('is gone once the form holds %s', (_, left) => {
		const drafts = unsavedDrafts(storageOf(), 'anna');
		drafts.keep('lena', written(), { today: TODAY, hadPhotos: false });
		drafts.keep('lena', { ...EMPTY_DRAFT, ...left }, { today: TODAY, hadPhotos: false });
		expect(drafts.read('lena', TODAY)).toBeNull();
	});

	it('belongs to one member and one journal', () => {
		const storage = storageOf();
		unsavedDrafts(storage, 'anna').keep('lena', written(), { today: TODAY, hadPhotos: false });
		expect(unsavedDrafts(storage, 'beat').read('lena', TODAY)).toBeNull();
		expect(unsavedDrafts(storage, 'anna').read('otto', TODAY)).toBeNull();
		expect(unsavedDrafts(storage, 'anna').read('lena', TODAY)?.draft.body).toBe(
			'Across the garden'
		);
	});

	it('is gone on its own, the member’s others kept', () => {
		const drafts = unsavedDrafts(storageOf(), 'anna');
		for (const id of ['lena', 'otto'])
			drafts.keep(id, written({ title: id }), { today: TODAY, hadPhotos: false });
		drafts.keep('lena', EMPTY_DRAFT, { today: TODAY, hadPhotos: false });
		expect(drafts.read('lena', TODAY)).toBeNull();
		expect(drafts.read('otto', TODAY)?.draft.title).toBe('otto');
	});

	it('all go at sign-out, but nobody else’s and nothing else on the device', () => {
		const kept = new Map([['stella.opened.anna', '[]']]);
		const storage = storageOf(kept);
		// A longer id starting the same is another member.
		for (const member of ['anna', 'anna2'])
			for (const id of ['lena', 'otto'])
				unsavedDrafts(storage, member).keep(id, written(), { today: TODAY, hadPhotos: false });
		unsavedDrafts(storage, 'anna').forgetAll();
		expect(unsavedDrafts(storage, 'anna').read('lena', TODAY)).toBeNull();
		expect(unsavedDrafts(storage, 'anna').read('otto', TODAY)).toBeNull();
		expect(unsavedDrafts(storage, 'anna2').read('lena', TODAY)).not.toBeNull();
		expect(unsavedDrafts(storage, 'anna2').read('otto', TODAY)).not.toBeNull();
		expect(kept.get('stella.opened.anna')).toBe('[]');
	});

	it('holds a refused one aside from the form’s own writes until it is taken', () => {
		const drafts = unsavedDrafts(storageOf(), 'anna');
		drafts.setAside('lena', written({ body: 'Refused' }), { today: TODAY, hadPhotos: true });
		drafts.keep('lena', written(), { today: TODAY, hadPhotos: false });
		drafts.keep('lena', EMPTY_DRAFT, { today: TODAY, hadPhotos: false });
		expect(drafts.takeSetAside('lena', TODAY)).toEqual({
			draft: written({ body: 'Refused' }),
			hadPhotos: true
		});
		expect(drafts.takeSetAside('lena', TODAY)).toBeNull();
		expect(drafts.read('lena', TODAY)).toBeNull();
	});

	it('reads one set aside above what was started since, once', () => {
		const storage = storageOf();
		const drafts = unsavedDrafts(storage, 'anna');
		drafts.setAside('lena', written({ body: 'Refused' }), { today: TODAY, hadPhotos: false });
		drafts.keep('lena', written({ body: 'Newer' }), { today: TODAY, hadPhotos: true });
		const both = { draft: written({ body: 'Refused\n\nNewer' }), hadPhotos: true };
		expect(drafts.read('lena', TODAY)).toEqual(both);
		expect(drafts.read('lena', TODAY)).toEqual(both);
		expect(drafts.takeSetAside('lena', TODAY)).toBeNull();
	});

	it('keeps both of two set aside, the later above', () => {
		const drafts = unsavedDrafts(storageOf(), 'anna');
		for (const body of ['First', 'Second'])
			drafts.setAside('lena', written({ body }), { today: TODAY, hadPhotos: false });
		expect(drafts.read('lena', TODAY)?.draft.body).toBe('Second\n\nFirst');
	});

	describe('the draft of a save', () => {
		const now = { today: TODAY, hadPhotos: false };

		it('stands apart from the form’s, whatever is written or set aside meanwhile', () => {
			const storage = storageOf();
			const drafts = unsavedDrafts(storage, 'anna');
			drafts.keep('lena', written({ body: 'Sent' }), now);
			const end = drafts.startSave('lena', 's1', written({ body: 'Sent' }), now);
			expect(drafts.read('lena', TODAY)).toBeNull();
			drafts.keep('lena', written({ body: 'Newer' }), now);
			drafts.setAside('lena', written({ body: 'Refused' }), now);
			expect(drafts.read('lena', TODAY)?.draft.body).toBe('Refused\n\nNewer');
			end();
			expect(drafts.takeSave(drafts.saveName('lena', 's1'), TODAY)).toBeNull();
			expect(drafts.read('lena', TODAY)?.draft.body).toBe('Refused\n\nNewer');
			drafts.keep('lena', EMPTY_DRAFT, now);
			expect(storage.keys()).toEqual([]);
		});

		it('is found by its journal and taken once', () => {
			const drafts = unsavedDrafts(storageOf(), 'anna');
			drafts.startSave('lena', 's2', written({ body: 'Second' }), now);
			drafts.startSave('lena', 's1', written({ body: 'First', files: [PHOTO] }), now);
			expect(drafts.saves('otto')).toEqual([]);
			const [first, second, ...more] = drafts.saves('lena');
			expect(more).toEqual([]);
			expect(first).toBe(drafts.saveName('lena', 's1'));
			expect(drafts.takeSave(first!, TODAY)).toEqual({
				draft: written({ body: 'First' }),
				hadPhotos: true
			});
			expect(drafts.takeSave(first!, TODAY)).toBeNull();
			expect(drafts.saves('lena')).toEqual([second!]);
		});

		it('goes at sign-out too', () => {
			const storage = storageOf();
			const drafts = unsavedDrafts(storage, 'anna');
			drafts.startSave('lena', 's1', written(), now);
			drafts.forgetAll();
			expect(storage.keys()).toEqual([]);
		});
	});

	it('removes one set aside at sign-out', () => {
		const storage = storageOf();
		unsavedDrafts(storage, 'anna').setAside('lena', written(), {
			today: TODAY,
			hadPhotos: false
		});
		unsavedDrafts(storage, 'anna').forgetAll();
		expect(storage.keys()).toEqual([]);
	});

	it.each(['no json', '{}', '{"title":"","body":"x","day":"soon","visibility":"shared"}', 'null'])(
		'reads %s as none',
		(stored) => {
			const storage = storageOf();
			unsavedDrafts(storage, 'anna').keep('lena', written(), { today: TODAY, hadPhotos: false });
			const [key] = storage.keys();
			storage.setItem(key!, stored);
			expect(unsavedDrafts(storage, 'anna').read('lena', TODAY)).toBeNull();
		}
	);

	it('leaves the form usable where the browser blocks its storage', () => {
		const drafts = unsavedDrafts(BLOCKED, 'anna');
		expect(() => {
			drafts.keep('lena', written(), { today: TODAY, hadPhotos: false });
			drafts.startSave('lena', 's1', written(), { today: TODAY, hadPhotos: false })();
			drafts.forgetAll();
		}).not.toThrow();
		expect(drafts.read('lena', TODAY)).toBeNull();
		expect(drafts.saves('lena')).toEqual([]);
	});
});
