import { describe, expect, it } from 'bun:test';
import type { GraphModel } from '#lib/graph/model/types.js';
import type { MentionedIn } from '#lib/server/domain/mentions/mentioned-in.js';
import { NO_GIVER, type ListedGift } from '#lib/server/domain/gifts/gifts.js';
import type { Todo } from '#lib/server/domain/todos/todos.js';
import type { ContactAccess, Remover } from '#lib/server/access/visibility.js';
import type { Note } from '#lib/server/domain/notes/notes.js';
import { someGalleryPhoto } from '#lib/server/domain/testing/index.js';
import {
	birthdayOf,
	declinedBy,
	fieldView,
	galleryPhotoView,
	giftView,
	givenGiftView,
	todoView,
	circleNamesIn,
	mentionedInView,
	noteView,
	peopleNamedIn,
	type PersonViewContext
} from './person-view';

// Who counts as "you" is an authorization statement rendered as a control (docs/dev/02 §2.2).

const VIEWER = 'user-1';

function context(overrides: Partial<PersonViewContext> = {}): PersonViewContext {
	return {
		viewerId: VIEWER,
		nameOf: (id) => ({ 'c-anna': 'Anna Brunner' })[id] ?? null,
		nameOfAuthor: (id) => ({ [VIEWER]: 'Lena Brunner', 'user-2': 'Hans Brunner' })[id] ?? null,
		...overrides
	};
}

describe('birthdayOf', () => {
	const born = (
		birthDate: string | null,
		birthDatePrecision: 'full' | 'month_day' | 'year' | 'age',
		birthYearEstimate: string | null = null,
		birthdayMuted = false
	) => ({ birthDate, birthDatePrecision, birthYearEstimate, birthdayMuted });

	it('reads the birthday and its switch off a birth date that names a day', () => {
		expect(birthdayOf(born('1980-04-12', 'full', null, true))).toEqual({
			birthday: '1980-04-12',
			birthdayMuted: true,
			estimatedBirthYear: null
		});
		expect(birthdayOf(born('--04-12', 'month_day'))).toEqual({
			birthday: '--04-12',
			birthdayMuted: false,
			estimatedBirthYear: null
		});
	});

	it('keeps an estimate beside a day without a year (docs/dev/03 §3.4)', () => {
		expect(birthdayOf(born('--04-12', 'month_day', '1979'))).toEqual({
			birthday: '--04-12',
			birthdayMuted: false,
			estimatedBirthYear: '1979'
		});
	});

	it('names no birthday for a year alone or an estimate, and offers the year instead', () => {
		expect(birthdayOf(born('1980', 'year'))).toEqual({
			birthday: null,
			birthdayMuted: false,
			estimatedBirthYear: '1980'
		});
		expect(birthdayOf(born('1979', 'age', '1979'))).toEqual({
			birthday: null,
			birthdayMuted: false,
			estimatedBirthYear: '1979'
		});
	});
});

describe('fieldView', () => {
	it('carries a link for a field that can be followed, and none for one that cannot', () => {
		const email = {
			id: 'f1',
			contactId: 'c1',
			kind: 'email' as const,
			label: null,
			value: 'a@b.ch'
		};
		expect(fieldView(email)).toEqual({
			id: 'f1',
			kind: 'email',
			label: null,
			value: 'a@b.ch',
			href: 'mailto:a@b.ch'
		});
	});
});

function note(overrides: Partial<Note> = {}): Note {
	return {
		id: 'n1',
		contactId: 'c1',
		createdBy: VIEWER,
		visibility: 'shared',
		title: null,
		body: 'hiked with @{contact:c-anna}',
		isPinned: false,
		createdAt: 5,
		updatedAt: 5,
		...overrides
	};
}

describe('giftView', () => {
	const gift = (overrides: Partial<ListedGift> = {}): ListedGift => ({
		id: 'g-1',
		...NO_GIVER,
		storedAt: null,
		value: null,
		stockItemId: null,
		contactId: 'c-hilde',
		createdBy: 'user-2',
		visibility: 'shared',
		state: 'idea',
		title: 'Teapot',
		note: 'The black one',
		url: 'https://shop.example',
		givenOn: null,
		occasion: null,
		when: null,
		whenCheckedOn: null,
		groupId: null,
		hiddenFromRecipient: false,
		createdAt: 1,
		updatedAt: 2,
		stockPhotoId: null,
		...overrides
	});

	it('says what the card shows, and who noted it by first name', () => {
		expect(giftView(gift(), context())).toEqual({
			id: 'g-1',
			state: 'idea',
			title: 'Teapot',
			note: 'The black one',
			url: 'https://shop.example',
			givenOn: null,
			occasion: null,
			when: null,
			whenCheckedOn: null,
			groupId: null,
			hiddenFromRecipient: false,
			visibility: 'shared',
			mine: false,
			notedBy: 'Hans',
			giver: { kind: 'none' },
			storedAt: null,
			value: null,
			fromStock: false,
			stockPhotoId: null,
			createdAt: 1
		});
	});

	it('says a present came from the stock, given or not (§2.25.17)', () => {
		expect(giftView(gift({ state: 'bought', stockItemId: 'st-1' }), context()).fromStock).toBe(
			true
		);
		expect(
			giftView(gift({ state: 'given', givenOn: '2026-12-24', stockItemId: 'st-1' }), context())
				.fromStock
		).toBe(true);
	});

	it('passes on the picture of the stock item it came from', () => {
		expect(giftView(gift({ stockPhotoId: 'ph-1' }), context()).stockPhotoId).toBe('ph-1');
	});

	it('carries what a gift was worth, on any state (§2.25.16)', () => {
		expect(giftView(gift({ value: 45 }), context()).value).toBe(45);
		expect(
			giftView(gift({ state: 'given', givenOn: '2026-12-24', value: 0 }), context()).value
		).toBe(0);
	});

	it('shows where a bought gift waits, and no longer once it is given (§2.25.9)', () => {
		expect(giftView(gift({ state: 'bought', storedAt: 'attic' }), context()).storedAt).toBe(
			'attic'
		);
		expect(
			giftView(gift({ state: 'given', givenOn: '2026-12-24', storedAt: 'attic' }), context())
				.storedAt
		).toBeNull();
	});

	it('names who gives it, and never the id of a giver the viewer may not see (§2.25.12)', () => {
		const seen = gift({ giverContactId: 'c-sandra', giverName: 'Sandra' });
		expect(giftView(seen, context()).giver).toEqual({
			kind: 'person',
			contactId: 'c-sandra',
			name: 'Sandra'
		});
		const unseen = giftView(gift({ giverContactId: 'c-secret' }), context());
		expect(unseen.giver).toEqual({ kind: 'unseen' });
		expect(JSON.stringify(unseen)).not.toContain('c-secret');
	});

	it('marks the viewer’s own gift, which only they may make private', () => {
		expect(giftView(gift({ createdBy: VIEWER }), context()).mine).toBe(true);
	});
});

describe('givenGiftView', () => {
	const together = (giverId: string) =>
		givenGiftView(
			{
				id: 'g-2',
				...NO_GIVER,
				giverContactId: 'c-julia',
				giverName: 'Julia',
				coGivers: [
					{ contactId: 'c-andy', name: 'Andy', leftName: null },
					{ contactId: 'c-secret', name: null, leftName: null }
				],
				storedAt: null,
				value: null,
				stockItemId: null,
				contactId: 'c-hilde',
				contactName: 'Hilde',
				createdBy: 'user-2',
				visibility: 'shared',
				state: 'given',
				title: 'Scarf',
				note: null,
				url: null,
				givenOn: '2026-12-24',
				occasion: null,
				when: null,
				whenCheckedOn: null,
				groupId: null,
				hiddenFromRecipient: false,
				createdAt: 1,
				updatedAt: 2
			},
			giverId
		);

	it('names the others who give it with them, never the person themselves', () => {
		expect(together('c-julia').withOthers).toEqual([
			{ kind: 'person', contactId: 'c-andy', name: 'Andy' },
			{ kind: 'unseen' }
		]);
		expect(together('c-andy').withOthers).toEqual([
			{ kind: 'person', contactId: 'c-julia', name: 'Julia' },
			{ kind: 'unseen' }
		]);
	});

	it('says what is given, to whom and for when, without the giver’s own fields', () => {
		const view = givenGiftView(
			{
				id: 'g-1',
				...NO_GIVER,
				giverContactId: 'c-tomy',
				storedAt: 'attic',
				value: null,
				stockItemId: null,
				contactId: 'c-sandra',
				contactName: 'Sandra',
				createdBy: 'user-2',
				visibility: 'shared',
				state: 'bought',
				title: 'Candle',
				note: 'Beeswax',
				url: null,
				givenOn: null,
				occasion: null,
				when: { kind: 'later' },
				whenCheckedOn: null,
				groupId: null,
				hiddenFromRecipient: true,
				createdAt: 1,
				updatedAt: 2
			},
			'c-tomy'
		);
		expect(view).toEqual({
			id: 'g-1',
			contactId: 'c-sandra',
			contactName: 'Sandra',
			state: 'bought',
			title: 'Candle',
			when: { kind: 'later' },
			givenOn: null,
			occasion: null,
			hiddenFromRecipient: true,
			withOthers: []
		});
	});
});

describe('todoView', () => {
	const todo = (overrides: Partial<Todo> = {}): Todo => ({
		id: 't-1',
		contactId: 'c-hilde',
		createdBy: 'user-2',
		visibility: 'shared',
		title: 'Give the book back',
		dueOn: '2026-11-08',
		doneAt: null,
		doneOn: null,
		doneBy: null,
		createdAt: 1,
		updatedAt: 2,
		...overrides
	});

	it('says what the card shows, and who noted it by first name', () => {
		expect(todoView(todo(), context())).toEqual({
			id: 't-1',
			title: 'Give the book back',
			dueOn: '2026-11-08',
			visibility: 'shared',
			mine: false,
			notedBy: 'Hans',
			createdAt: 1
		});
	});

	it('marks the viewer’s own to-do, which only they may make private, and names nobody', () => {
		const mine = todoView(todo({ createdBy: VIEWER }), context());
		expect(mine.mine).toBe(true);
		expect(mine.notedBy).toBeNull();
	});
});

describe('noteView', () => {
	const person: ContactAccess = { householdId: 'h1', ownerId: VIEWER, visibility: 'shared' };
	const member: Remover = { id: VIEWER, householdId: 'h1', isAdmin: false };
	const admin: Remover = { ...member, isAdmin: true };
	const view = (n: Note, remover: Remover = member) => noteView(n, context(), remover, person);

	it('renders the body with each mention read as the person’s current name', () => {
		expect(view(note()).bodyHtml).toContain('Anna Brunner');
	});

	it('offers Remove on the viewer’s own note, unnamed', () => {
		expect(view(note())).toMatchObject({ removable: true, author: null });
		expect(view(note({ visibility: 'private' })).removable).toBe(true);
	});

	it('names another member’s note, removable only by an admin', () => {
		const theirs = note({ createdBy: 'user-2' });
		expect(view(theirs)).toMatchObject({ removable: false, author: 'Hans' });
		expect(view(theirs, admin).removable).toBe(true);
	});

	it('hands the author the stored source to edit, and the names its tokens read as', () => {
		const mine = view(note());
		expect(mine.editable).toBe(true);
		expect(mine.bodyForEdit).toBe(note().body);
		expect(mine.mentionNames).toEqual({ 'c-anna': 'Anna Brunner' });
	});

	it('gives an admin Remove but never Edit on another member’s shared note', () => {
		expect(view(note({ createdBy: 'user-2' }), admin)).toMatchObject({
			removable: true,
			editable: false,
			bodyForEdit: null
		});
	});

	it('gives a member neither on someone else’s note', () => {
		expect(view(note({ createdBy: 'user-2' }))).toMatchObject({
			removable: false,
			editable: false,
			bodyForEdit: null
		});
	});
});

function reference(overrides: Partial<MentionedIn> = {}): MentionedIn {
	return {
		kind: 'journal',
		entryId: 'j1',
		sourceContactId: 'c-anna',
		sourceName: 'Anna Brunner',
		authorId: 'user-2',
		visibility: 'shared',
		day: '2026-09-01',
		recordedAt: 7,
		title: null,
		body: 'lunch with @{contact:c-anna}',
		...overrides
	};
}

describe('mentionedInView', () => {
	it('names the author by first name, or as self', () => {
		expect(mentionedInView(reference(), context()).author).toEqual({ self: false, name: 'Hans' });
		expect(mentionedInView(reference({ authorId: VIEWER }), context()).author).toEqual({
			self: true
		});
	});

	it('links to where the entry is read on its own person: a note on Notes, an entry in the story', () => {
		expect(mentionedInView(reference(), context()).href).toBe('/contacts/c-anna#section-story');
		expect(mentionedInView(reference({ kind: 'note' }), context()).href).toBe(
			'/contacts/c-anna#section-notes'
		);
	});

	it('previews the body as plain text with the names the viewer may see', () => {
		expect(mentionedInView(reference(), context()).snippet).toBe('lunch with @Anna Brunner');
	});
});

describe('declinedBy', () => {
	it('names only the members a declined suggestion names', () => {
		const suggestions = [
			{ dismissed: { by: 'user-2', at: 1 } },
			{ dismissed: null },
			{ dismissed: { by: 'user-gone', at: 2 } }
		];
		expect(declinedBy(suggestions, context().nameOfAuthor)).toEqual({
			'user-2': 'Hans Brunner',
			'user-gone': null
		});
	});
});

// Names come from the visible graph read for the map, not a second read (docs/dev/04 §4.11).
describe('names out of the visible graph', () => {
	const graph: GraphModel = {
		nodes: [
			{ id: 'c-zora', kind: 'person', label: 'Zora' },
			{ id: 'circle-b', kind: 'circle', label: 'Schule' },
			{ id: 'c-anna', kind: 'person', label: 'Anna Brunner' },
			{ id: 'circle-a', kind: 'circle', label: 'Chor' },
			{ id: 'circle-c', kind: 'circle', label: 'Ärzte' }
		],
		edges: []
	};

	it('names every person in it, and only people', () => {
		expect(peopleNamedIn(graph)).toEqual([
			{ id: 'c-zora', displayName: 'Zora', avatarPhotoId: null },
			{ id: 'c-anna', displayName: 'Anna Brunner', avatarPhotoId: null }
		]);
	});

	it("lists the circles' names in the order the database sorts them", () => {
		// SQLite's default collation compares bytes, so an umlaut sorts after every ASCII letter.
		expect(circleNamesIn(graph)).toEqual(['Chor', 'Schule', 'Ärzte']);
	});
});

describe('galleryPhotoView', () => {
	const person: ContactAccess = { householdId: 'h1', ownerId: VIEWER, visibility: 'shared' };
	const member: Remover = { id: VIEWER, householdId: 'h1', isAdmin: false };
	const admin: Remover = { id: 'user-9', householdId: 'h1', isAdmin: true };
	const mine = someGalleryPhoto('p1', { createdBy: VIEWER });
	const theirs = someGalleryPhoto('p2', { createdBy: 'user-2' });

	it('offers Remove on the viewer’s own photo, and on a shared one to an admin only', () => {
		expect(galleryPhotoView(mine, member, person).removable).toBe(true);
		expect(galleryPhotoView(theirs, member, person).removable).toBe(false);
		expect(galleryPhotoView(theirs, admin, person).removable).toBe(true);
	});

	it('never offers an admin Remove on another member’s private photo', () => {
		const secret = someGalleryPhoto('p3', { createdBy: 'user-2', visibility: 'private' });
		expect(galleryPhotoView(secret, admin, person).removable).toBe(false);
	});
});
