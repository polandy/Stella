import { describe, expect, it } from 'bun:test';
import { NO_ITEM } from '../../../assistant/person-proposals';
import type { Proposal } from '../../../assistant/proposals';
import type { ListedGift } from '../gifts/gifts';
import type { Note } from '../notes/notes';
import type { Plan } from '../plans/plans';
import type { Todo } from '../todos/todos';
import { previewOf } from '../../../assistant/preview';
import { reviewOf } from '../../../assistant/review';
import type { JournalEntry } from '../journal/journal';
import { somebody } from '../testing/contacts';
import { someJournalEntry } from '../testing/journal';
import { NO_MOMENTS } from '../testing/moments';
import { entriesOf, weighRecords, type RecordReads } from './weigh-records';

const viewer = { id: 'u1', householdId: 'h1' };
const TODAY = '2026-12-21';
const AT = Date.UTC(2026, 9, 3, 12);
const base = { contactId: 'oskar', createdBy: 'u1', visibility: 'shared' as const, createdAt: AT };
const nobody = {
	giverContactId: null,
	giverIsHousehold: false,
	giverLeftName: null,
	giverName: null,
	coGivers: []
};

const gifts = [
	{ ...base, ...nobody, id: 'g1', state: 'idea', title: 'Teleskop', givenOn: null },
	{
		...base,
		id: 'g2',
		state: 'bought',
		title: 'Buch',
		givenOn: null,
		giverContactId: 'ben',
		giverName: 'Ben',
		giverIsHousehold: true,
		giverLeftName: null,
		coGivers: [
			{ contactId: 'hidden', name: null, leftName: null },
			{ contactId: null, name: null, leftName: 'Ruth' }
		]
	},
	{ ...base, ...nobody, id: 'g3', state: 'given', title: 'Teleskop', givenOn: '2025-12-24' }
] as ListedGift[];
const todos = [{ ...base, id: 't1', title: 'Rezept senden', doneAt: null, doneOn: null }] as Todo[];
const doneTodos = [
	{ ...base, id: 't2', title: 'Rezept holen', doneAt: AT, doneOn: '2026-10-04' }
] as Todo[];
const plans = [
	{ ...base, id: 'p1', title: 'Zoo', doneAt: null, doneOn: null },
	{ ...base, id: 'p2', title: 'Kino', doneAt: AT, doneOn: '2026-10-05' }
] as Plan[];
const notes = [
	{ ...base, id: 'n1', title: 'Naschen', body: 'Mag Lakritze', authorName: 'Ich' },
	{ ...base, id: 'n2', createdBy: 'u2', title: null, body: 'Mag Lakritze auch', authorName: 'Anna' }
] as Note[];
const dates = [
	{ ...base, id: 'd1', kind: 'custom', label: 'Namenstag', date: '--06-12' },
	{ ...base, id: 'd2', kind: 'anniversary', label: null, date: '--05-01' },
	// An Other birthday the move kept is an ordinary custom date, found like any (ADR-152).
	{ ...base, id: 'd3', kind: 'custom', label: 'Other birthday', date: '--03-04' }
] as never[];

const reads = (seen: string[] = []): RecordReads => ({
	...NO_MOMENTS,
	gifts: {
		listForContactVisibleTo: async (_v, id) => (
			seen.push(`gifts ${id}`),
			id === 'oskar' ? gifts : []
		)
	},
	todos: {
		listOpenForContactVisibleTo: async (_v, id) => (
			seen.push(`todos ${id}`),
			id === 'oskar' ? todos : []
		),
		listStoryPageForContactVisibleTo: async (_v, id) => (
			seen.push(`done ${id}`),
			id === 'oskar' ? (doneTodos as never) : []
		)
	},
	plans: { listForContactVisibleTo: async (_v, id) => (id === 'oskar' ? plans : []) },
	notes: { listForContactVisibleTo: async (_v, id) => (id === 'oskar' ? notes : []) },
	dates: { listForContactVisibleTo: async (_v, id) => (id === 'oskar' ? dates : []) },
	stock: { listVisibleTo: async () => [], piecesVisibleTo: async () => [] }
});

const proposal = (
	kind: Proposal['kind'],
	text: string,
	over: Partial<Proposal> = {}
): Proposal => ({
	...NO_ITEM,
	kind,
	text,
	day: null,
	key: '0',
	person: { status: 'known', id: 'oskar' },
	dated: null,
	...over
});

describe('entriesOf', () => {
	it('tells a gift by its stage and what it was noted and given on', async () => {
		const entries = await entriesOf(reads(), viewer, 'oskar', 'gift', true);
		expect(entries.map(({ id, stage, notedOn, doneOn }) => [id, stage, notedOn, doneOn])).toEqual([
			['g1', 'open', '2026-10-03', null],
			['g2', 'bought', '2026-10-03', null],
			['g3', 'done', '2026-10-03', '2025-12-24']
		]);
	});

	it('says who gives so far, the household first and somebody unseen without a name', async () => {
		const entries = await entriesOf(reads(), viewer, 'oskar', 'gift', true);
		expect(entries.map(({ content }) => content?.givers)).toEqual([
			[],
			['@us', 'Ben', '@unseen', 'Ruth'],
			[]
		]);
	});

	it('reads the done to-dos only where asked, and an outing by when it was ticked', async () => {
		const seen: string[] = [];
		const open = await entriesOf(reads(seen), viewer, 'oskar', 'todo', false);
		expect(open.map(({ id }) => id)).toEqual(['t1']);
		expect(seen).toEqual(['todos oskar']);
		const all = await entriesOf(reads(), viewer, 'oskar', 'todo', true);
		expect(all.map(({ id, stage }) => [id, stage])).toEqual([
			['t1', 'open'],
			['t2', 'done']
		]);
		const outings = await entriesOf(reads(), viewer, 'oskar', 'plan', true);
		expect(outings.map(({ id, stage, doneOn }) => [id, stage, doneOn])).toEqual([
			['p1', 'open', null],
			['p2', 'done', '2026-10-05']
		]);
	});

	it('says whose a note is, and finds every yearly date, an Other birthday among them', async () => {
		const found = await entriesOf(reads(), viewer, 'oskar', 'note', false);
		expect(found.map(({ id, mine, author }) => [id, mine, author])).toEqual([
			['n1', true, null],
			['n2', false, 'Anna']
		]);
		// A note is found by its body, and by its title where it has one.
		expect(found.map(({ id, title, also }) => [id, title, also])).toEqual([
			['n1', 'Mag Lakritze', 'Naschen'],
			['n2', 'Mag Lakritze auch', null]
		]);
		const yearly = await entriesOf(reads(), viewer, 'oskar', 'date', false);
		expect(yearly.map(({ id, title, also }) => [id, title, also])).toEqual([
			['d1', 'Namenstag', null],
			['d2', 'anniversary', 'Hochzeitstag Jahrestag'],
			['d3', 'Other birthday', null]
		]);
		// Only the unlabelled one is named by its raw kind, which the screen translates.
		expect(yearly.map(({ id, kindOnly }) => [id, kindOnly ?? false])).toEqual([
			['d1', false],
			['d2', true],
			['d3', false]
		]);
	});
});

describe('entries keep their record kind', () => {
	it('tells every date by the record kind, not by its own kind', async () => {
		const yearly = await entriesOf(reads(), viewer, 'oskar', 'date', false);
		expect(yearly.map(({ id, kind }) => [id, kind])).toEqual([
			['d1', 'date'],
			['d2', 'date'],
			['d3', 'date']
		]);
	});

	it('finds a labelled yearly day and an unlabelled anniversary for a removal', async () => {
		const [named, anniversary] = await weighRecords(
			reads(),
			viewer,
			[proposal('dateRemove', 'Namenstag'), proposal('dateRemove', 'Hochzeitstag', { key: '1' })],
			[],
			TODAY
		);
		expect(named?.found?.oskar?.map(({ id }) => id)).toEqual(['d1']);
		expect(anniversary?.found?.oskar?.map(({ id }) => id)).toEqual(['d2']);
	});
});

describe('weighRecords', () => {
	it('adds the records a change fits for each person it may be about', async () => {
		const open = proposal('giftBought', 'Teleskop', {
			person: { status: 'open', said: 'Oskar', candidateIds: ['oskar', 'nina'] }
		});
		const [weighed] = await weighRecords(reads(), viewer, [open], ['mia'], TODAY);
		expect(weighed?.found).toEqual({
			oskar: [expect.objectContaining({ id: 'g1' })],
			nina: [],
			mia: []
		});
	});

	it('looks at done records only where the change removes', async () => {
		const [bought, removal] = await weighRecords(
			reads(),
			viewer,
			[proposal('giftBought', 'Teleskop'), proposal('giftRemove', 'Teleskop', { key: '1' })],
			[],
			TODAY
		);
		expect(bought?.found?.oskar?.map(({ id }) => id)).toEqual(['g1']);
		expect(removal?.found?.oskar?.map(({ id }) => id)).toEqual(['g1', 'g3']);
	});

	it('finds the ideas of a gift given, and nothing for another kind of row', async () => {
		const given = proposal('gift', 'Teleskop', { given: true, day: '2026-12-24' });
		const wish = proposal('gift', 'Teleskop', { key: '1' });
		const note = proposal('note', 'Teleskop', { key: '2' });
		const [one, two, three] = await weighRecords(reads(), viewer, [given, wish, note], [], TODAY);
		expect(one?.found?.oskar?.map(({ id }) => id)).toEqual(['g1']);
		expect([two?.found, three?.found]).toEqual([undefined, undefined]);
	});

	it('weighs a group against the ideas of everyone it may be for', async () => {
		const group = proposal('giftGroup', 'Teleskop', {
			together: [{ status: 'known', id: 'mia' }]
		});
		const [weighed] = await weighRecords(reads(), viewer, [group], ['mia'], TODAY);
		expect(weighed?.found).toEqual({
			oskar: [expect.objectContaining({ id: 'g1' })],
			mia: []
		});
	});

	it('finds a yearly date to remove, whatever its own kind is', async () => {
		const [named, unnamed] = await weighRecords(
			reads(),
			viewer,
			[
				proposal('dateRemove', 'Namenstag', { key: '1' }),
				proposal('dateRemove', 'Hochzeitstag', { key: '2' })
			],
			[],
			TODAY
		);
		expect(named?.found?.oskar?.map(({ id, kind }) => [id, kind])).toEqual([['d1', 'date']]);
		expect(unnamed?.found?.oskar?.map(({ id, kind }) => [id, kind])).toEqual([['d2', 'date']]);
	});

	it('reads each person once for several rows of a kind', async () => {
		const seen: string[] = [];
		await weighRecords(
			reads(seen),
			viewer,
			[proposal('giftBought', 'Teleskop'), proposal('giftRemove', 'Buch', { key: '1' })],
			[],
			TODAY
		);
		expect(seen.filter((line) => line === 'gifts oskar')).toHaveLength(1);
	});
});

describe('the moment beside a hidden record of another stage', () => {
	const surprises = {
		gifts: [
			{ ...gifts[1]!, hiddenFromRecipient: true },
			{ ...gifts[2]!, hiddenFromRecipient: true }
		] as ListedGift[],
		plans: [{ ...plans[1]!, hiddenFromPerson: true }] as Plan[]
	};
	const hidden: RecordReads = {
		...reads(),
		gifts: {
			listForContactVisibleTo: async (_v, id) => (id === 'oskar' ? surprises.gifts : [])
		},
		plans: { listForContactVisibleTo: async (_v, id) => (id === 'oskar' ? surprises.plans : []) }
	};

	it.each<[Proposal['kind'], string]>([
		['giftBought', 'Buch'],
		['giftAssign', 'Teleskop'],
		['giftGroup', 'Buch'],
		['planDone', 'Kino'],
		['planBook', 'Kino']
	])('stays unticked for %s on one already past it, photos or not', async (kind, title) => {
		const proposals = await weighRecords(hidden, viewer, [proposal(kind, title)], [], TODAY);
		// The change itself still has nothing to act on.
		expect(proposals[0]?.found?.oskar).toEqual([]);
		const review = reviewOf(
			{
				intent: 'change',
				notYet: [],
				people: [],
				proposals,
				unread: 0,
				names: { oskar: 'Oskar' },
				context: {},
				keepFrom: ['oskar']
			},
			title
		);
		const moment = previewOf(review, {
			photos: 1,
			anchorId: null,
			referenced: [],
			subjectIds: ['oskar'],
			allowed: () => true,
			locale: 'de',
			visibility: 'shared'
		}).find(({ action }) => action === 'moment');
		expect(moment).toMatchObject({ ticked: false, locked: false });
		expect(moment?.effects).toContainEqual({ type: 'surpriseRead', personIds: ['oskar'] });
	});

	it('keeps no title of a record that is not hidden', async () => {
		const [weighed] = await weighRecords(
			reads(),
			viewer,
			[proposal('giftBought', 'Buch')],
			[],
			TODAY
		);
		expect(weighed?.hiddenTitles).toBeUndefined();
	});
});

describe('moments', () => {
	const moment = (id: string, over: Partial<JournalEntry> = {}) =>
		someJournalEntry(id, { contactId: 'oskar', entryDate: '2026-12-20', body: 'Im Kino', ...over });
	const over = (all: JournalEntry[], held: { photo?: string; immich?: string } = {}) => {
		const asked: string[] = [];
		const wired: RecordReads = {
			...reads(),
			moments: {
				journal: {
					listForContactVisibleTo: async (_v, id) => (id === 'oskar' ? all : [])
				},
				photos: {
					listJournalPhotosOfEntries: async (_v, id, ids) => (
						asked.push(`${id}: ${ids.join()}`),
						held.photo ? [{ id: 'p1', journalEntryId: held.photo }] : []
					)
				},
				immichPhotos: {
					listOfEntries: async () =>
						held.immich ? [{ journalEntryId: held.immich, assetId: 'a1' }] : []
				}
			},
			directory: {
				listVisibleTo: async () => [
					somebody('tom', 'Tom Huber', { firstName: 'Tom', lastName: 'Huber' })
				]
			},
			members: {
				listAuthors: async () => [{ id: 'u2', name: 'Nina' }]
			}
		};
		return { wired, asked };
	};
	const found = async (
		wired: RecordReads,
		text = 'Kino',
		day: string | null = null,
		kind: 'momentChange' | 'momentRemove' = 'momentRemove'
	) => {
		const change = proposal(kind, text, { day });
		const [weighed] = await weighRecords(wired, viewer, [change], [], TODAY);
		return weighed?.found?.oskar;
	};

	it('are told by their day and text, with whose they are', async () => {
		const { wired } = over([
			moment('m1', { title: 'Abend' }),
			moment('m2', { createdBy: 'u2', body: 'Im Zoo' })
		]);
		expect(await found(wired)).toMatchObject([
			{ id: 'm1', title: 'Im Kino', also: 'Abend', notedOn: '2026-12-20', mine: true, author: null }
		]);
		expect(await found(wired, 'Zoo')).toMatchObject([{ id: 'm2', mine: false, author: 'Nina' }]);
	});

	it('are found by words within 60 days of today, and by their day beyond', async () => {
		const { wired } = over([moment('old', { entryDate: '2026-10-21' })]);
		expect(await found(wired)).toEqual([]);
		expect(await found(wired, 'Kino', '2026-10-21')).toMatchObject([{ id: 'old' }]);
	});

	it('say whom they mention, so that a row can name them', async () => {
		const { wired } = over([moment('m1', { body: 'Kino mit @{contact:tom}' })]);
		expect(await found(wired, 'Kino mit Tom')).toMatchObject([
			{ content: { handles: [{ id: 'tom', handle: '@TomHuber', name: 'Tom Huber' }] } }
		]);
	});

	it.each([['photo'], ['immich']] as const)('are marked where they hold a %s', async (kind) => {
		const all = [
			moment('m1'),
			moment('m2', { body: 'Im Kino Rex' }),
			moment('m3', { body: 'Zoo' })
		];
		const { wired, asked } = over(all, { [kind]: 'm2' });
		const marked = await found(wired);
		expect(marked?.map(({ id, content }) => [id, content?.photos])).toEqual([
			['m1', undefined],
			['m2', true]
		]);
		// Only those the words mean are looked at.
		expect(asked).toEqual(['oskar: m1,m2']);
	});
});
