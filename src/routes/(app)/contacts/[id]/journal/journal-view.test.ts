import { describe, expect, it } from 'bun:test';
import { mentionToken } from '#lib/mentions/mentions.js';
import type { JournalEntry } from '#lib/server/domain/journal/journal.js';
import { someJournalEntry } from '#lib/server/domain/testing/index.js';
import type { Remover } from '#lib/server/access/visibility.js';
import type { SubjectFace } from '#lib/story/subjects.js';
import type { EntryImmichPhoto } from '#lib/immich/library.js';
import { activeTagsFor, journalEntriesFor, ownMomentsAlone } from './journal-view';

const VIEWER = 'u1';

const entry = (id: string, fields: Partial<JournalEntry> = {}) =>
	someJournalEntry(id, { createdBy: VIEWER, updatedAt: 2000, ...fields });

const MEMBERS = new Map([
	[VIEWER, 'Member'],
	['u2', 'Ben Brunner']
]);

/** The entries over `names` and `photos`, by the household above. */
function view(
	entries: JournalEntry[],
	{
		photos = [],
		immichPhotos = new Map(),
		names = [],
		remover = { id: VIEWER, householdId: 'h1', isAdmin: false },
		tags = []
	}: {
		remover?: Remover;
		tags?: readonly string[];
		photos?: { id: string; journalEntryId: string }[];
		immichPhotos?: Map<string, EntryImmichPhoto[]>;
		names?: SubjectFace[];
	} = {}
) {
	return journalEntriesFor({
		remover,
		contactId: 'c1',
		person: { householdId: 'h1', ownerId: 'u9', visibility: 'shared' },
		tags,
		entries,
		photos,
		immichPhotos,
		names,
		nameOfAuthor: (id) => MEMBERS.get(id) ?? null
	});
}

describe('journalEntriesFor', () => {
	it('shows an entry with its day, title, rendered body, audience and time', () => {
		const [shown] = view([entry('e1', { title: 'Sunday', visibility: 'private' })]);
		expect(shown).toMatchObject({
			id: 'e1',
			entryDate: '2026-10-09',
			title: 'Sunday',
			visibility: 'private',
			updatedAt: 2000
		});
		expect(shown!.bodyHtml).toContain('A walk by the river');
	});

	it("hands the author their entry's stored text to edit, and names nobody, as the card says by you", () => {
		const body = `Met ${mentionToken('ben')} by the river`;
		const [shown] = view([entry('e1', { body })]);
		expect(shown).toMatchObject({ mine: true, author: null, bodyForEdit: body });
	});

	it("keeps another member's text from the edit form, and names them by their first name", () => {
		const [shown] = view([entry('e1', { createdBy: 'u2' })]);
		expect(shown).toMatchObject({ mine: false, author: 'Ben', bodyForEdit: null });
	});

	it('names nobody for an entry by someone no longer in the household', () => {
		const [shown] = view([entry('e1', { createdBy: 'gone' })]);
		expect(shown!.author).toBeNull();
	});

	it('gives each entry its own photos, in the order they came', () => {
		const shown = view([entry('e1'), entry('e2')], {
			photos: [
				{ id: 'p1', journalEntryId: 'e2' },
				{ id: 'p2', journalEntryId: 'e1' },
				{ id: 'p3', journalEntryId: 'e2' }
			]
		});
		expect(shown.map((e) => e.photos)).toEqual([['p2'], ['p1', 'p3']]);
	});

	it('gives each entry the Immich photos it refers to, and none to the others', () => {
		const ref = { assetId: 'a1', thumbnailUrl: '/media/immich/t', previewUrl: '/media/immich/p' };
		const shown = view([entry('e1'), entry('e2')], { immichPhotos: new Map([['e2', [ref]]]) });
		expect(shown.map((e) => e.immichPhotos)).toEqual([[], [ref]]);
	});

	it('names only the mentioned people the viewer may see', () => {
		const body = `${mentionToken('ben')} and ${mentionToken('hidden')}`;
		const [shown] = view([entry('e1', { body })], {
			names: [
				{ id: 'ben', displayName: 'Ben Brunner', avatarPhotoId: null },
				{ id: 'cleo', displayName: 'Cleo', avatarPhotoId: null }
			]
		});
		expect(shown!.mentionNames).toEqual({ ben: 'Ben Brunner' });
		expect(shown!.bodyHtml).toContain('Ben Brunner');
	});

	it('names the people a moment is about, the anchor first, with their faces', () => {
		const lea = { id: 'lea', displayName: 'Lea', avatarPhotoId: 'p-lea' };
		const anchor = { id: 'c1', displayName: 'Markus', avatarPhotoId: null };
		const [shown] = view([entry('e1', { subjectIds: ['c1', 'lea', 'hidden'] })], {
			names: [lea, anchor]
		});
		expect(shown!.subjects).toEqual([anchor, lea]);
	});

	it('offers Remove to an admin on another member’s shared entry, never on a private one', () => {
		const admin: Remover = { id: 'u9', householdId: 'h1', isAdmin: true };
		const entries = [
			entry('shared', { createdBy: 'u2' }),
			entry('private', { createdBy: 'u2', visibility: 'private' })
		];
		expect(view(entries, { remover: admin }).map((e) => [e.id, e.removable, e.mine])).toEqual([
			['shared', true, false],
			['private', false, false]
		]);
		expect(view(entries).map((e) => e.removable)).toEqual([false, false]);
	});

	it('never hands an admin the text to edit', () => {
		const admin: Remover = { id: 'u9', householdId: 'h1', isAdmin: true };
		const [shown] = view([entry('shared', { createdBy: 'u2' })], { remover: admin });
		expect(shown?.bodyForEdit).toBeNull();
	});
});

// `?tag=` carries a key, once per chosen tag, so any spelling finds the entry (docs/dev/02 §2.20.2).
describe('journalEntriesFor with tags', () => {
	const entries = [
		entry('e1', { body: 'Up the #Gurten' }),
		entry('e2', { body: 'Plum cake #recipes' }),
		entry('e3', { body: 'Again #gurten, in rain' })
	];

	it('shows only the entries that carry the tag, whatever their spelling', () => {
		expect(view(entries, { tags: ['gurten'] }).map((e) => e.id)).toEqual(['e1', 'e3']);
	});

	it('shows only the entries that carry every chosen tag', () => {
		const more = [...entries, entry('e4', { body: 'Cake on the #GURTEN #Recipes' })];
		expect(view(more, { tags: ['gurten', 'recipes'] }).map((e) => e.id)).toEqual(['e4']);
	});

	it('shows every entry without a tag', () => {
		expect(view(entries).map((e) => e.id)).toEqual(['e1', 'e2', 'e3']);
	});

	it('shows nothing for a tag no entry carries', () => {
		expect(view(entries, { tags: ['nowhere'] })).toEqual([]);
	});

	it("links an entry's tag to this person's journal filtered by it", () => {
		const [shown] = view(entries);
		expect(shown!.bodyHtml).toContain('href="/contacts/c1/journal?tag=gurten"');
	});
});

describe('activeTagsFor', () => {
	const tags = [
		{ name: 'Gurten', key: 'gurten', count: 2, onlyPrivate: false },
		{ name: 'Recipes', key: 'recipes', count: 1, onlyPrivate: false }
	];

	it('names the filter in the household spelling', () => {
		expect(activeTagsFor(['gurten'], tags)).toEqual([{ key: 'gurten', name: 'Gurten' }]);
	});

	it('folds the key from the address, so a typed spelling still filters', () => {
		expect(activeTagsFor(['GURTEN'], tags)).toEqual([{ key: 'gurten', name: 'Gurten' }]);
	});

	it('keeps several tags in the order chosen, each once', () => {
		expect(activeTagsFor(['recipes', 'gurten', 'Recipes'], tags)).toEqual([
			{ key: 'recipes', name: 'Recipes' },
			{ key: 'gurten', name: 'Gurten' }
		]);
	});

	it('names a tag the viewer has no entries for by what was asked', () => {
		expect(activeTagsFor(['nowhere'], tags)).toEqual([{ key: 'nowhere', name: 'nowhere' }]);
	});

	it('is no filter without a tag', () => {
		expect(activeTagsFor([], tags)).toEqual([]);
		expect(activeTagsFor(['', ' '], tags)).toEqual([]);
	});
});

describe('ownMomentsAlone', () => {
	const own = (entries: JournalEntry[]) => ownMomentsAlone(entries, VIEWER, 'c1');

	it("names the day and audience of each of the viewer's moments about this person alone", () => {
		expect(
			own([
				entry('e1', { contactId: 'c1', subjectIds: ['c1'], entryDate: '2026-10-09' }),
				entry('e2', {
					contactId: 'c1',
					subjectIds: ['c1'],
					entryDate: '2026-10-08',
					visibility: 'private'
				})
			])
		).toEqual([
			{ id: 'e1', day: '2026-10-09', visibility: 'shared' },
			{ id: 'e2', day: '2026-10-08', visibility: 'private' }
		]);
	});

	it("leaves out another member's moment", () => {
		expect(own([entry('e1', { createdBy: 'u2', contactId: 'c1', subjectIds: ['c1'] })])).toEqual(
			[]
		);
	});

	it('leaves out a moment about more people, and one about somebody else', () => {
		expect(
			own([
				entry('e1', { contactId: 'c1', subjectIds: ['c1', 'c2'] }),
				entry('e2', { contactId: 'c2', subjectIds: ['c2'] })
			])
		).toEqual([]);
	});
});
