import { describe, expect, it } from 'bun:test';
import {
	entryIdsOf,
	namedIdsOf,
	nameLookup,
	photosByEntry,
	toStoryItem,
	type StoryViewContext
} from './story-view';
import type { StoryItem } from '#lib/server/domain/story/story.js';
import { NO_GIVER } from '#lib/server/domain/gifts/gifts.js';

// Which items offer a remove button is an authorization statement rendered as a control (docs/dev/02 §2.23).

const VIEWER = 'user-1';

function context(overrides: Partial<StoryViewContext> = {}): StoryViewContext {
	return {
		remover: { id: VIEWER, householdId: 'h1', isAdmin: false },
		person: { householdId: 'h1', ownerId: 'someone', visibility: 'shared' },
		photosByEntry: new Map(),
		immichPhotosByEntry: new Map(),
		nameOf: () => null,
		faceOf: () => null,
		nameOfAuthor: () => null,
		...overrides
	};
}

function journalItem(overrides: Record<string, unknown> = {}): StoryItem {
	return {
		kind: 'journal',
		day: '2026-08-05',
		recordedAt: 500,
		entry: {
			id: 'j1',
			contactId: 'c1',
			subjectIds: ['c1'],
			createdBy: VIEWER,
			visibility: 'shared',
			entryDate: '2026-08-05',
			title: null,
			body: 'Played the piece all the way through.',
			createdAt: 500,
			updatedAt: 500,
			...overrides
		}
	};
}

function interactionItem(overrides: Record<string, unknown> = {}): StoryItem {
	return {
		kind: 'interaction',
		day: '2026-08-04',
		recordedAt: 400,
		interaction: {
			id: 'i1',
			contactId: 'c1',
			createdBy: VIEWER,
			visibility: 'shared',
			kind: 'call',
			happenedAt: '2026-08-04',
			title: 'Quick call',
			description: null,
			participants: [],
			createdAt: 400,
			updatedAt: 400,
			...overrides
		}
	};
}

describe('toStoryItem, journal entries', () => {
	it('renders the body as safe HTML and keeps the day the entry is about', () => {
		const view = toStoryItem(journalItem(), context());

		expect(view.kind).toBe('journal');
		expect(view).toMatchObject({ id: 'j1', day: '2026-08-05', recordedAt: 500 });
		if (view.kind !== 'journal') throw new Error('expected a journal item');
		expect(view.bodyHtml).toContain('Played the piece all the way through.');
		expect(view.bodyHtml).not.toContain('<script');
	});

	it("links a #tag to the tag's page across the household (docs/dev/02 §2.20.2)", () => {
		const view = toStoryItem(journalItem({ body: 'Up the #Gurten again.' }), context());

		if (view.kind !== 'journal') throw new Error('expected a journal item');
		expect(view.bodyHtml).toContain('href="/tags/gurten"');
	});

	it('resolves an @-mention token to the name the viewer is allowed to see', () => {
		const view = toStoryItem(
			journalItem({ body: 'Went with @{contact:lena} to the lake.' }),
			context({ nameOf: (id) => (id === 'lena' ? 'Lena Brunner' : null) })
		);

		if (view.kind !== 'journal') throw new Error('expected a journal item');
		expect(view.bodyHtml).toContain('Lena Brunner');
		expect(view.bodyHtml).toContain('/contacts/lena');
	});

	it('leaves a mention of someone the viewer may not see unnamed', () => {
		const view = toStoryItem(
			journalItem({ body: 'Saw @{contact:secret} at the lake.' }),
			context({ nameOf: () => null })
		);

		if (view.kind !== 'journal') throw new Error('expected a journal item');
		expect(view.bodyHtml).toContain('mention-unknown');
		expect(view.bodyHtml).not.toContain('secret');
	});

	it('hands its author the stored body and whom each mention names, to edit it in place', () => {
		const view = toStoryItem(
			journalItem({ body: 'Went with @{contact:lena} and @{contact:secret}.' }),
			context({ nameOf: (id) => (id === 'lena' ? 'Lena Brunner' : null) })
		);

		if (view.kind !== 'journal') throw new Error('expected a journal item');
		expect(view.editable).toBe(true);
		expect(view.bodyForEdit).toBe('Went with @{contact:lena} and @{contact:secret}.');
		expect(view.mentionNames).toEqual({ lena: 'Lena Brunner' });
	});

	it("offers someone else's entry no editor and keeps its stored body back", () => {
		const view = toStoryItem(journalItem({ createdBy: 'user-2' }), context());

		if (view.kind !== 'journal') throw new Error('expected a journal item');
		expect(view.editable).toBe(false);
		expect(view.bodyForEdit).toBeNull();
	});

	it('attaches only the photos of that entry', () => {
		const view = toStoryItem(
			journalItem(),
			context({
				photosByEntry: new Map([
					['j1', ['p1', 'p2']],
					['j2', ['p9']]
				])
			})
		);

		if (view.kind !== 'journal') throw new Error('expected a journal item');
		expect(view.photos).toEqual(['p1', 'p2']);
	});

	it('offers no photos for an entry that has none', () => {
		const view = toStoryItem(
			journalItem(),
			context({ photosByEntry: new Map([['other', ['p1']]]) })
		);

		if (view.kind !== 'journal') throw new Error('expected a journal item');
		expect(view.photos).toEqual([]);
	});

	it('attaches the Immich photos that entry refers to', () => {
		const ref = { assetId: 'a1', thumbnailUrl: null, previewUrl: null };
		const view = toStoryItem(
			journalItem(),
			context({
				immichPhotosByEntry: new Map([
					['j1', [ref]],
					['j2', [{ ...ref, assetId: 'a2' }]]
				])
			})
		);

		if (view.kind !== 'journal') throw new Error('expected a journal item');
		expect(view.immichPhotos).toEqual([ref]);
	});
});

describe('toStoryItem, touchpoints', () => {
	it('carries the kind, title and participants the timeline draws', () => {
		const view = toStoryItem(
			interactionItem({
				kind: 'letter',
				participants: [{ contactId: 'c2', displayName: 'Markus', avatarPhotoId: null }]
			}),
			context()
		);

		expect(view.kind).toBe('interaction');
		if (view.kind !== 'interaction') throw new Error('expected an interaction item');
		expect(view.interactionKind).toBe('letter');
		expect(view.title).toBe('Quick call');
		expect(view.participants).toEqual([{ contactId: 'c2', displayName: 'Markus' }]);
	});
});

describe('toStoryItem, gifts', () => {
	const giftItem = (overrides: Record<string, unknown> = {}): StoryItem => ({
		kind: 'gift',
		day: '2025-12-24',
		recordedAt: 300,
		gift: {
			id: 'g1',
			...NO_GIVER,
			storedAt: null,
			value: null,
			stockItemId: null,
			contactId: 'c1',
			createdBy: 'user-2',
			visibility: 'shared',
			state: 'received',
			title: 'Knitted socks',
			note: 'Grey ones',
			url: null,
			givenOn: '2025-12-24',
			occasion: 'christmas',
			when: null,
			whenCheckedOn: null,
			groupId: null,
			hiddenFromRecipient: false,
			createdAt: 300,
			updatedAt: 300,
			...overrides
		}
	});

	it('leaves a gift to the Gifts card', () => {
		const admin = context({ remover: { id: 'admin', householdId: 'h1', isAdmin: true } });
		expect(toStoryItem(giftItem(), admin).removable).toBe(false);
	});

	it('says what was given or received, and on which occasion', () => {
		const view = toStoryItem(giftItem(), context({ nameOfAuthor: () => 'Lena Brunner' }));

		expect(view).toEqual({
			kind: 'gift',
			id: 'g1',
			day: '2025-12-24',
			recordedAt: 300,
			visibility: 'shared',
			mine: false,
			removable: false,
			author: { self: false, name: 'Lena' },
			giftState: 'received',
			title: 'Knitted socks',
			occasion: 'christmas',
			giver: { kind: 'none' }
		});
	});

	it('carries who gave it, by the name the reader may see, for *Received from Sandra*', () => {
		const sandra = giftItem({ state: 'given', giverContactId: 'sandra', giverName: 'Sandra' });
		const unseen = giftItem({ state: 'given', giverContactId: 'secret', giverName: null });
		expect(toStoryItem(sandra, context())).toMatchObject({
			giver: { kind: 'person', contactId: 'sandra', name: 'Sandra' }
		});
		expect(toStoryItem(unseen, context())).toMatchObject({ giver: { kind: 'unseen' } });
	});
});

describe('toStoryItem, done to-dos', () => {
	const todoItem = (overrides: Record<string, unknown> = {}): StoryItem => ({
		kind: 'todo',
		day: '2026-10-30',
		recordedAt: 700,
		todo: {
			id: 't1',
			contactId: 'c1',
			createdBy: 'user-2',
			visibility: 'shared',
			title: 'Give the book back',
			dueOn: '2026-11-08',
			doneAt: 700,
			doneOn: '2026-10-30',
			doneBy: VIEWER,
			createdAt: 100,
			updatedAt: 700,
			...overrides
		}
	});

	it('says what was done, and names who ticked it rather than who noted it', () => {
		expect(toStoryItem(todoItem(), context())).toEqual({
			kind: 'todo',
			id: 't1',
			day: '2026-10-30',
			recordedAt: 700,
			visibility: 'shared',
			mine: false,
			removable: true,
			author: { self: true },
			title: 'Give the book back'
		});
	});

	it('names the member who ticked it by first name', () => {
		const view = toStoryItem(
			todoItem({ doneBy: 'user-2' }),
			context({ nameOfAuthor: (id) => (id === 'user-2' ? 'Lena Brunner' : null) })
		);
		expect(view.author).toEqual({ self: false, name: 'Lena' });
	});

	it('lets whoever sees it remove it, not only its author or an admin', () => {
		expect(toStoryItem(todoItem({ createdBy: 'user-3' }), context()).removable).toBe(true);
	});
});

describe('toStoryItem, done outing ideas', () => {
	const planItem = (overrides: Record<string, unknown> = {}): StoryItem => ({
		kind: 'plan',
		day: '2026-11-14',
		recordedAt: 900,
		plan: {
			id: 'p1',
			contactId: 'c1',
			createdBy: 'user-2',
			visibility: 'shared',
			hiddenFromPerson: false,
			title: 'Climbing hall',
			note: 'Bring the shoes',
			url: null,
			when: null,
			bookedAt: null,
			bookedBy: null,
			doneAt: 900,
			doneOn: '2026-11-14',
			doneBy: VIEWER,
			momentId: null,
			createdAt: 100,
			updatedAt: 900,
			...overrides
		}
	});

	it('says what was done, by whom it was ticked, and that no moment tells of it yet', () => {
		expect(toStoryItem(planItem(), context())).toEqual({
			kind: 'plan',
			id: 'p1',
			day: '2026-11-14',
			recordedAt: 900,
			visibility: 'shared',
			mine: false,
			removable: false,
			author: { self: true },
			title: 'Climbing hall',
			momentId: null
		});
	});

	it('carries the moment written about it, for the link', () => {
		const view = toStoryItem(planItem({ momentId: 'e9' }), context());
		expect(view.kind === 'plan' && view.momentId).toBe('e9');
	});

	it('names nobody when the member who ticked it is gone', () => {
		expect(toStoryItem(planItem({ doneBy: null }), context()).author).toBeNull();
	});
});

describe('toStoryItem, who wrote it', () => {
	it('names the viewer "you" on their own entry', () => {
		const view = toStoryItem(journalItem(), context({ nameOfAuthor: () => 'Markus Brunner' }));

		expect(view.author).toEqual({ self: true });
	});

	it('names the other member on an entry they wrote', () => {
		const view = toStoryItem(
			journalItem({ createdBy: 'user-2' }),
			context({ nameOfAuthor: (id) => (id === 'user-2' ? 'Lena Brunner' : null) })
		);

		expect(view.author).toEqual({ self: false, name: 'Lena' });
	});

	it('names nobody when the author has left the household', () => {
		const view = toStoryItem(
			journalItem({ createdBy: 'gone' }),
			context({ nameOfAuthor: () => null })
		);

		expect(view.author).toBeNull();
	});

	it('names the author of a touchpoint the same way', () => {
		const view = toStoryItem(
			interactionItem({ createdBy: 'user-2' }),
			context({ nameOfAuthor: () => 'Lena Brunner' })
		);

		expect(view.author).toEqual({ self: false, name: 'Lena' });
	});
});

describe('toStoryItem, who may remove what', () => {
	// The server refuses either way, but drawing a control that always fails is its own defect.
	it('marks the viewer’s own items as theirs, and other people’s as not', () => {
		expect(toStoryItem(journalItem(), context()).mine).toBe(true);
		expect(toStoryItem(journalItem({ createdBy: 'someone-else' }), context()).mine).toBe(false);
		expect(toStoryItem(interactionItem(), context()).mine).toBe(true);
		expect(toStoryItem(interactionItem({ createdBy: 'someone-else' }), context()).mine).toBe(false);
	});

	it('offers Remove to an admin on another member’s shared items only', () => {
		const admin = context({ remover: { id: 'admin', householdId: 'h1', isAdmin: true } });
		const member = context({ remover: { id: 'member', householdId: 'h1', isAdmin: false } });
		for (const make of [journalItem, interactionItem]) {
			expect(toStoryItem(make(), admin).removable).toBe(true);
			expect(toStoryItem(make(), member).removable).toBe(false);
			expect(toStoryItem(make({ visibility: 'private' }), admin).removable).toBe(false);
			expect(toStoryItem(make({ visibility: 'private' }), context()).removable).toBe(true);
		}
	});

	it('carries visibility through, so a private item can be marked as one', () => {
		expect(toStoryItem(journalItem({ visibility: 'private' }), context()).visibility).toBe(
			'private'
		);
		expect(toStoryItem(interactionItem({ visibility: 'private' }), context()).visibility).toBe(
			'private'
		);
	});
});

describe('toStoryItem, who may edit a touchpoint', () => {
	const editable = (item: StoryItem, ctx: StoryViewContext) => {
		const view = toStoryItem(item, ctx);
		if (view.kind !== 'interaction') throw new Error('expected an interaction item');
		return view.editable;
	};

	it('offers Edit to the author, shared or private', () => {
		expect(editable(interactionItem(), context())).toBe(true);
		expect(editable(interactionItem({ visibility: 'private' }), context())).toBe(true);
	});

	it('offers an admin Remove on another member’s shared touchpoint, never Edit', () => {
		const admin = context({ remover: { id: 'admin', householdId: 'h1', isAdmin: true } });
		expect(toStoryItem(interactionItem(), admin).removable).toBe(true);
		expect(editable(interactionItem(), admin)).toBe(false);
	});

	it('offers no Edit on someone else’s touchpoint', () => {
		expect(editable(interactionItem({ createdBy: 'someone-else' }), context())).toBe(false);
	});
});

describe('photosByEntry', () => {
	it('groups the visible journal photos under their entry, in the order they came', () => {
		const grouped = photosByEntry([
			{ id: 'p1', journalEntryId: 'j1' },
			{ id: 'p2', journalEntryId: 'j2' },
			{ id: 'p3', journalEntryId: 'j1' }
		]);
		expect(grouped.get('j1')).toEqual(['p1', 'p3']);
		expect(grouped.get('j2')).toEqual(['p2']);
		expect(grouped.get('j3')).toBeUndefined();
	});
});

describe('nameLookup', () => {
	it('answers a name the viewer may see, and null for anyone else', () => {
		const nameOf = nameLookup([{ id: 'c1', displayName: 'Anna Brunner' }]);
		expect(nameOf('c1')).toBe('Anna Brunner');
		expect(nameOf('c-hidden')).toBeNull();
	});
});

// A page reads names and photos only for itself; rendering with only them must equal rendering with everything.
describe('a moment about several people', () => {
	const face = (id: string) => ({ id, displayName: id.toUpperCase(), avatarPhotoId: null });

	it('carries its subjects, the anchor first, leaving out anyone the viewer cannot see', () => {
		const item = toStoryItem(
			journalItem({ subjectIds: ['c1', 'lea', 'hidden'] }),
			context({ faceOf: (id) => (id === 'hidden' ? null : face(id)) })
		);
		expect(item.kind === 'journal' && item.subjects).toEqual([face('c1'), face('lea')]);
	});
});

describe('what a story page needs looked up', () => {
	const page = [
		journalItem({
			id: 'j1',
			body: 'With @{contact:anna} and @{contact:ben}, then @{contact:anna} again.'
		}),
		interactionItem({ id: 'i1', description: '@{contact:cleo} is not rendered as a mention here' }),
		journalItem({ id: 'j2', body: 'Nobody named.' })
	];

	it('names the people the journal entries on the page are about or mention, each once', () => {
		expect(namedIdsOf(page)).toEqual(['c1', 'anna', 'ben']);
	});

	it('lists the journal entries on the page, whose photos it shows', () => {
		expect(entryIdsOf(page)).toEqual(['j1', 'j2']);
	});

	it('renders the page the same with only those names as with everyone', () => {
		const everyone = new Map([
			['anna', 'Anna'],
			['ben', 'Ben'],
			['cleo', 'Cleo'],
			['dora', 'Dora']
		]);
		const few = new Map([...everyone].filter(([id]) => namedIdsOf(page).includes(id)));
		const render = (names: Map<string, string>) =>
			page.map((item) => toStoryItem(item, context({ nameOf: (id) => names.get(id) ?? null })));
		expect(render(few)).toEqual(render(everyone));
	});
});
