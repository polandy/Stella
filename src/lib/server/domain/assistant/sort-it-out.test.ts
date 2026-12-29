import { NO_STOCK } from '../../../../../scripts/assistant-eval/records';
import { describe, expect, it } from 'bun:test';
import type { PersonChoice } from '../../../assistant/people';
import { NOBODY, type RecordedFacts, type RecordedPerson } from '../../../assistant/person-facts';
import type { Proposal } from '../../../assistant/proposals';
import { previewOf } from '../../../assistant/preview';
import { rowsOf, reviewOf, settledAs } from '../../../assistant/review';
import { readingPrompt, type RawChange } from '../../../assistant/reading';
import { inMemoryContactDirectory, somebody } from '../testing/contacts';
import {
	AssistantAnswerUnreadableError,
	type CompletionRequest,
	type LanguageModel
} from './ports';
import { sortItOut as sortText, type SortItOutDeps, type SortItOutInput } from './sort-it-out';
import type { ContextTieRow, PersonContextReads } from '../contacts/person-context';
import { fakeOwnPeople } from '../shared/idea-on-person.fixture';
import { inMemoryCircleDirectory, someCircle } from '../testing/circles';
import { inMemoryKinshipGraph, inMemoryRelationshipTies, someTie } from '../testing/relationships';
import { relatedReads } from '../testing/related';
import { NO_MOMENTS } from '../testing/moments';
import type { RecordReads } from './weigh-records';
import { NO_RECORDS } from '../../../commands/record-counts';
import type { ListedGift } from '../gifts/gifts';
import { createAssistantTools } from './tools';
import type { RelatedReads } from './weigh-links';

const viewer = { id: 'u', householdId: 'h' };
const directory = inMemoryContactDirectory([
	somebody('a1', 'Anna Müller', { firstName: 'Anna', lastName: 'Müller' }),
	somebody('a2', 'Anna Keller', { firstName: 'Anna', lastName: 'Keller' }),
	somebody('gone', 'Old Friend', { firstName: 'Old', archived: true })
]);

/** Reads of nobody's links and circles, unless a case brings some. */
function contextOf(ties: readonly ContextTieRow[] = []): PersonContextReads {
	return {
		listTiesOfVisibleTo: async (_viewer, ids) => ties.filter((t) => ids.includes(t.contactId)),
		listMembershipsOfVisibleTo: async () => []
	};
}

/** A deadline that never fires and a browser that never leaves. */
const open = () => new AbortController().signal;

/** `sortItOut` with what a case does not care about filled in. */
const sortItOut = (
	deps: Omit<SortItOutDeps, 'contextReads' | 'deadline' | 'ownPeople'> &
		Partial<Pick<SortItOutDeps, 'contextReads' | 'deadline' | 'ownPeople'>>,
	as: typeof viewer,
	input: Omit<SortItOutInput, 'selfContactId' | 'signal'> &
		Partial<Pick<SortItOutInput, 'selfContactId' | 'signal'>>
) =>
	sortText({ contextReads: contextOf(), deadline: open, ownPeople: fakeOwnPeople(), ...deps }, as, {
		selfContactId: null,
		signal: open(),
		...input
	});

/** One change as the model writes it; what a case leaves out is null. */
const change = (action: string, fields: Partial<RawChange>): RawChange => ({
	person: null,
	other: null,
	relation: null,
	text: null,
	when: null,
	...fields,
	action
});

/** A model that gives the one answer and keeps what it was asked. */
function answering(answer: unknown) {
	const asked: CompletionRequest[] = [];
	const model: LanguageModel = {
		complete: async (request) => {
			asked.push(request);
			return answer;
		}
	};
	return { model, asked };
}
const changing = (...changes: unknown[]) => answering({ intent: 'change', changes });

/** No record of anybody: the tests of other changes weigh none. */
const noRecords: RecordReads = {
	...NO_MOMENTS,
	gifts: { listForContactVisibleTo: async () => [] },
	todos: {
		listOpenForContactVisibleTo: async () => [],
		listStoryPageForContactVisibleTo: async () => []
	},
	plans: { listForContactVisibleTo: async () => [] },
	notes: { listForContactVisibleTo: async () => [] },
	dates: { listForContactVisibleTo: async () => [] },
	stock: { listVisibleTo: async () => [], piecesVisibleTo: async () => [] }
};

/** The shared weighing over a record per contact. */
const toolsWith = (
	recorded: Record<string, Partial<RecordedFacts>> = {},
	people: Record<string, RecordedPerson> = {},
	related: Partial<RelatedReads> = {},
	records: RecordReads = noRecords
) =>
	createAssistantTools({
		lookups: {
			person: () => Promise.reject(new Error('sort it out looks nothing up')),
			upcoming: () => Promise.reject(new Error('sort it out looks nothing up')),
			search: () => Promise.reject(new Error('sort it out looks nothing up'))
		},
		facts: {
			recordedFacts: async (_viewer, contactId) => ({
				birthday: null,
				birthYear: null,
				school: null,
				...recorded[contactId]
			}),
			recordedPerson: async (_viewer, contactId) => people[contactId] ?? null
		},
		related: relatedReads(related),
		standings: {
			standingsOf: async (_viewer, ids) =>
				Object.fromEntries(
					ids.map((id) => [
						id,
						{ visibility: 'shared', createdAt: 1, counts: { ...NO_RECORDS, note: 2 } }
					])
				)
		},
		records,
		stock: NO_STOCK
	});

const input = { text: 'Anna wünscht sich ein Fondue-Set.', named: [], today: '2026-12-01' };

const NOTHING = {
	intent: 'moment' as const,
	people: [],
	proposals: [],
	notYet: [],
	unread: 0,
	names: {},
	context: {}
};

describe('sortItOut', () => {
	it('names the other members’ own people the viewer sees, whom a gift from somebody is kept from', async () => {
		const { model } = changing(change('gift_wish', { person: 'Anna Müller', text: 'Fondue-Set' }));
		const ownPeople = fakeOwnPeople(
			new Map([
				['a1', 'other'],
				['a2', viewer.id],
				['unseen', 'third']
			])
		);
		const sorted = await sortItOut(
			{ directory, model, tools: toolsWith(), ownPeople },
			viewer,
			input
		);
		expect(sorted.keepFrom).toEqual(['a1']);
	});

	it('asks once with the text alone, and settles the answer among the people the member may browse', async () => {
		const { model, asked } = changing(
			change('gift_wish', { person: 'Anna Müller', text: 'Fondue-Set' }),
			change('nonsense', { person: 'Anna' }),
			'no change at all'
		);
		const text = 'Anna Müller wünscht sich ein Fondue-Set.';
		const sorted = await sortItOut({ directory, model, tools: toolsWith() }, viewer, {
			...input,
			text,
			named: ['a1']
		});
		expect(asked).toHaveLength(1);
		expect(asked[0]).toMatchObject(readingPrompt(text));
		expect(asked[0]?.user).toBe(`<text>\n${text}\n</text>`);
		expect(asked[0]?.system).not.toMatch(/Müller|Keller|Friend|2026/);
		expect(sorted).toEqual({
			intent: 'change',
			people: [{ status: 'known', id: 'a1' }],
			proposals: [
				{
					key: '0',
					kind: 'gift',
					person: { status: 'known', id: 'a1' },
					text: 'Fondue-Set',
					day: null,
					month: null,
					when: null,
					dateKind: null,
					given: false,
					occasion: null,
					age: null,
					birthYear: null,
					giver: null,
					previous: null,
					dated: null
				}
			],
			notYet: [],
			unread: 2,
			names: { a1: 'Anna Müller' },
			context: {}
		});
	});

	it('hands on a change Stella cannot make yet, with the person’s name, and files nothing for it', async () => {
		const { model } = changing(
			change('gift_given', { person: 'me', other: 'Anna Müller', text: 'Kaktus' })
		);
		const sorted = await sortItOut({ directory, model, tools: toolsWith() }, viewer, {
			...input,
			text: 'Anna Müller hat mir einen Kaktus geschenkt'
		});
		expect(sorted).toMatchObject({
			proposals: [],
			notYet: [{ action: 'gift.received', person: { status: 'known', id: 'a1' } }],
			unread: 0,
			names: { a1: 'Anna Müller' }
		});
		expect(sorted).not.toHaveProperty('records');
	});

	it('sends the records once with a change to a person, for everyone the member may pick', async () => {
		const people: Record<string, RecordedPerson> = {
			a1: { ...NOBODY, displayName: 'Anna Müller', firstName: 'Anna', lastName: 'Müller' },
			a2: { ...NOBODY, displayName: 'Anna Keller' },
			hidden: { ...NOBODY, displayName: 'Hidden' }
		};
		const { model } = changing(
			change('rename', { person: 'Anna Müller', text: 'Meier' }),
			change('person_died', { person: 'Anna Müller', when: 'gestern' })
		);
		const sorted = await sortItOut({ directory, model, tools: toolsWith({}, people) }, viewer, {
			...input,
			text: 'Anna Müller heisst jetzt Meier. Anna Müller ist gestern gestorben.'
		});
		const { a1, a2 } = people;
		expect(sorted.records).toEqual({ a1: a1!, a2: a2! });
		expect(sorted.proposals.map(({ kind, day }) => [kind, day])).toEqual([
			['name', null],
			['death', '2026-11-30']
		]);
		for (const proposal of sorted.proposals) expect(proposal).not.toHaveProperty('records');
		expect(rowsOf(reviewOf(sorted, ''))[0]?.change?.expect).toBe('Müller\n');
	});

	it('sends what stands on each once, with who the member is, beside a change to a whole record', async () => {
		const { model } = changing(change('person_delete', { person: 'Anna Müller' }));
		const people = { a1: { ...NOBODY, displayName: 'Anna Müller' } };
		const sort = (isAdmin?: boolean) =>
			sortItOut({ directory, model, tools: toolsWith({}, people) }, viewer, {
				...input,
				text: 'Lösche Anna Müller',
				...(isAdmin !== undefined && { isAdmin })
			});
		const sorted = await sort(true);
		expect(sorted.proposals.map((one) => one.kind)).toEqual(['personDelete']);
		expect(sorted.proposals[0]).not.toHaveProperty('standings');
		// Everyone the member may pick instead is counted too, the archived one left out.
		expect(Object.keys(sorted.standings ?? {}).toSorted()).toEqual(['a1', 'a2']);
		expect(sorted.standings?.a1?.counts.note).toBe(2);
		expect(sorted.member).toEqual({ isAdmin: true, selfId: null });
		// Unless told otherwise nobody is an admin.
		expect((await sort()).member).toEqual({ isAdmin: false, selfId: null });
	});

	it('never settles on an archived person', async () => {
		const { model } = changing(change('note_add', { person: 'Old Friend', text: 'x' }));
		const sorted = await sortItOut({ directory, model, tools: toolsWith() }, viewer, {
			...input,
			text: 'Old Friend war da'
		});
		expect(sorted.proposals[0]?.person).toEqual({
			status: 'open',
			said: 'Old Friend',
			candidateIds: []
		});
	});

	it('takes a handle two people share for the one the member picked', async () => {
		const namesakes = inMemoryContactDirectory([
			somebody('m1', 'Anna Muster', { firstName: 'Anna', lastName: 'Muster' }),
			somebody('m2', 'Anna Muster', { firstName: 'Anna', lastName: 'Muster' })
		]);
		const { model } = changing(change('note_add', { person: '@AnnaMuster', text: 'Umzug' }));
		const sorted = await sortItOut({ directory: namesakes, model, tools: toolsWith() }, viewer, {
			...input,
			text: '@AnnaMuster zieht um',
			named: ['m2']
		});
		expect(sorted.proposals[0]?.person).toMatchObject({ status: 'known', id: 'm2' });
		expect(sorted.people).toMatchObject([{ status: 'known', id: 'm2' }]);
	});

	it('leaves out a birthday already on record, and shows the school stage a new one replaces', async () => {
		const { model } = changing(
			change('birthday_set', { person: 'Anna', when: 'am 17. Oktober', text: '5' }),
			change('school_set', { person: 'Anna', text: '1. Kindergartenjahr' })
		);
		const tools = toolsWith({ a1: { birthday: '2021-10-17', school: 'Krippe (2025/26)' } });
		const sorted = await sortItOut({ directory, model, tools }, viewer, {
			...input,
			named: ['a1'],
			today: '2026-12-20'
		});
		expect(
			sorted.proposals.map(({ kind, day, text, previous }) => ({ kind, day, text, previous }))
		).toEqual([
			{
				kind: 'school',
				day: null,
				text: '1. Kindergartenjahr (2026/27)',
				previous: 'Krippe (2025/26)'
			}
		]);
	});

	it('keeps the hidden titles of a given gift weighed by candidate, so the moment stays unticked', async () => {
		const { model } = changing(
			change('gift_given', { person: 'Anna Müller', text: 'Teleskop', when: 'gestern' })
		);
		const bought: ListedGift = {
			id: 'g1',
			contactId: 'a1',
			createdBy: viewer.id,
			createdAt: 0,
			updatedAt: 0,
			visibility: 'shared',
			state: 'bought',
			title: 'Teleskop',
			note: null,
			url: null,
			givenOn: null,
			occasion: null,
			when: null,
			whenCheckedOn: null,
			groupId: null,
			storedAt: null,
			value: null,
			stockItemId: null,
			giverContactId: null,
			giverIsHousehold: false,
			giverLeftName: null,
			giverName: null,
			coGivers: [],
			hiddenFromRecipient: true,
			stockPhotoId: null
		};
		const tools = toolsWith(
			{},
			{},
			{},
			{
				...noRecords,
				gifts: { listForContactVisibleTo: async (_v, id) => (id === 'a1' ? [bought] : []) }
			}
		);
		const ownPeople = fakeOwnPeople(new Map([['a1', 'other']]));
		const text = 'Anna Müller hat gestern das Teleskop bekommen.';
		const sorted = await sortItOut({ directory, model, tools, ownPeople }, viewer, {
			...input,
			text
		});
		expect(sorted.proposals[0]?.byCandidate).toBeDefined();
		const moment = previewOf(reviewOf(sorted, text), {
			photos: 1,
			anchorId: null,
			referenced: [],
			subjectIds: [],
			allowed: () => true,
			locale: 'de',
			visibility: 'shared'
		}).find(({ action }) => action === 'moment');
		expect(moment).toMatchObject({ ticked: false, locked: false });
		expect(moment?.effects).toContainEqual({ type: 'surpriseRead', personIds: ['a1'] });
	});

	it('dates a gift given without a day on the household’s today', async () => {
		const { model } = changing(change('gift_given', { person: 'Anna', text: 'Buch' }));
		const sorted = await sortItOut({ directory, model, tools: toolsWith() }, viewer, {
			...input,
			today: '2026-12-20'
		});
		expect(sorted.proposals[0]).toMatchObject({ given: true, day: '2026-12-20' });
	});

	it('dates a birthday gift on the birthday of a person picked by search, whom the name did not fit', async () => {
		const { model } = changing(
			change('gift_given', { person: 'Lea', text: 'ein Puzzle', when: 'zum Geburtstag' })
		);
		const text = 'Lea hat zum Geburtstag ein Puzzle bekommen.';
		const tools = toolsWith({ a2: { birthday: '2019-11-20' } });
		const sorted = await sortItOut({ directory, model, tools }, viewer, { ...input, text });
		const review = reviewOf(sorted, text);
		const rowFor = (id: string) => {
			const [row] = rowsOf(settledAs(review, 'Lea', id));
			return [row?.person, row?.day, row?.dated?.years];
		};
		expect(sorted.proposals[0]?.person).toEqual({ status: 'open', said: 'Lea', candidateIds: [] });
		expect(rowFor('a2')).toEqual([
			{ status: 'known', id: 'a2' },
			'2026-11-20',
			['2025-11-20', '2026-11-20', '2027-11-20']
		]);
		expect(rowFor('a1')).toEqual([{ status: 'known', id: 'a1' }, '2026-12-01', []]);
	});

	it('names every candidate of a person left open', async () => {
		const { model } = changing(change('gift_wish', { person: 'Anna', text: 'Schal' }));
		const sorted = await sortItOut({ directory, model, tools: toolsWith() }, viewer, input);
		expect(sorted.proposals[0]?.person).toEqual({
			status: 'open',
			said: 'Anna',
			candidateIds: ['a2', 'a1']
		});
		expect(sorted.names).toEqual({ a1: 'Anna Müller', a2: 'Anna Keller' });
	});

	it('proposes nothing for a question, whatever changes come with it', async () => {
		const { model } = answering({
			intent: 'question',
			changes: [change('note_add', { person: 'Anna Müller', text: 'x' })]
		});
		const sorted = await sortItOut({ directory, model, tools: toolsWith() }, viewer, {
			...input,
			text: 'Wo wohnt Anna Müller?'
		});
		expect(sorted).toMatchObject({ intent: 'question', proposals: [], notYet: [], unread: 0 });
	});

	it('proposes nothing when the text holds nothing to keep', async () => {
		const { model } = answering({ intent: 'moment', changes: [] });
		expect(
			await sortItOut({ directory, model, tools: toolsWith() }, viewer, {
				...input,
				text: 'Wir waren spazieren.'
			})
		).toEqual(NOTHING);
	});

	it.each([['Anna wishes for a fondue set.'], [undefined], [{ changes: [] }]])(
		'refuses an answer of the wrong shape: %p',
		async (answer) => {
			const { model } = answering(answer);
			await expect(
				sortItOut({ directory, model, tools: toolsWith() }, viewer, input)
			).rejects.toBeInstanceOf(AssistantAnswerUnreadableError);
		}
	);

	it('does not ask about an empty text', async () => {
		const { model, asked } = changing();
		const empty = { ...input, text: '  \n' };
		expect(await sortItOut({ directory, model, tools: toolsWith() }, viewer, empty)).toEqual(
			NOTHING
		);
		expect(asked).toHaveLength(0);
	});

	it('hands the model a signal that ends with the deadline and with the browser', async () => {
		for (const by of ['deadline', 'browser'] as const) {
			const ends = { deadline: new AbortController(), browser: new AbortController() };
			const { model, asked } = changing();
			await sortItOut(
				{ directory, model, tools: toolsWith(), deadline: () => ends.deadline.signal },
				viewer,
				{ ...input, signal: ends.browser.signal }
			);
			expect(asked[0]?.signal.aborted).toBe(false);
			ends[by].abort();
			expect(asked[0]?.signal.aborted).toBe(true);
		}
	});
});

// The owner's report, names invented: a gift one person gave another was filed on the giver (2026-12-21).
describe('sortItOut, a gift one person gives another', () => {
	const family = inMemoryContactDirectory([
		somebody('ax', 'Alex Muster', { firstName: 'Alex', lastName: 'Muster' }),
		somebody('bn', 'Ben Beispiel', { firstName: 'Ben', lastName: 'Beispiel' }),
		somebody('cl', 'Clara Fest', { firstName: 'Clara', lastName: 'Fest' })
	]);
	const gave = {
		text: 'Gestern an @ClaraFests Fest hat @AlexMuster dem @BenBeispiel Pokemon-Karten geschenkt',
		named: ['ax', 'bn', 'cl'],
		today: '2026-12-21'
	};
	const roles = (proposals: readonly Proposal[]) =>
		proposals.map(({ text, person, giver, given, day }) => ({ text, person, giver, given, day }));
	const onBen = {
		text: 'Pokemon-Karten',
		person: { status: 'known' as const, id: 'bn' },
		giver: { status: 'known' as const, id: 'ax' } as PersonChoice | null,
		given: true,
		day: '2026-12-20'
	};

	it('files it on the recipient the model names, with the giver beside them', async () => {
		const { model } = changing(
			change('gift_given', {
				person: '@BenBeispiel',
				other: '@AlexMuster',
				text: 'Pokemon-Karten',
				when: 'Gestern'
			})
		);
		const sorted = await sortItOut({ directory: family, model, tools: toolsWith() }, viewer, gave);
		expect(roles(sorted.proposals)).toEqual([onBen]);
		expect(sorted.names).toEqual({ ax: 'Alex Muster', bn: 'Ben Beispiel', cl: 'Clara Fest' });
	});

	it('leaves the giver out when the member gives it', async () => {
		const { model } = changing(
			change('gift_given', {
				person: 'BenBeispiel',
				other: 'wir',
				text: 'Pokemon-Karten',
				when: 'Gestern'
			})
		);
		const sorted = await sortItOut({ directory: family, model, tools: toolsWith() }, viewer, {
			...gave,
			text: 'Gestern haben wir @BenBeispiel Pokemon-Karten geschenkt, @AlexMuster war auch da'
		});
		expect(roles(sorted.proposals)).toEqual([{ ...onBen, giver: null }]);
	});

	const christmas = (from: string) =>
		changing(
			change('gift_given', {
				person: 'Ben',
				other: from,
				text: 'Die unendliche Geschichte',
				when: 'zu Weihnachten'
			})
		);
	const sortChristmas = (today: string, from = 'Alex Muster') =>
		sortItOut({ directory: family, model: christmas(from).model, tools: toolsWith() }, viewer, {
			text: `${from} hat zu Weihnachten Ben das Buch Die unendliche Geschichte geschenkt`,
			named: [],
			today
		});

	it.each([
		['2026-12-21', '2026-12-24'],
		['2027-03-03', '2026-12-24'],
		['2027-08-01', '2027-12-24']
	])('files a Christmas gift told on %p as given on the nearest Christmas', async (today, day) => {
		const sorted = await sortChristmas(today);
		expect(sorted.proposals).toMatchObject([
			{
				text: 'Die unendliche Geschichte',
				person: { status: 'known', id: 'bn' },
				giver: { status: 'known', id: 'ax' },
				given: true,
				day,
				occasion: 'christmas'
			}
		]);
	});

	it('leaves a giver nobody fits open for the member to settle', async () => {
		const sorted = await sortChristmas('2026-12-21', 'Zora');
		expect(sorted.proposals[0]?.giver).toEqual({ status: 'open', said: 'Zora', candidateIds: [] });
	});
});

describe('sortItOut — names, links and the line that tells people apart', () => {
	const family = inMemoryContactDirectory([
		somebody('n1', 'Noah Alt', { firstName: 'Noah', lastName: 'Alt' }),
		somebody('n2', 'Noah Neu', { firstName: 'Noah', lastName: 'Neu', description: 'Nachbar' }),
		somebody('m', 'Mia Neu', { firstName: 'Mia', lastName: 'Neu' })
	]);
	const sibling = (contactId: string, otherId: string, over: Partial<ContextTieRow> = {}) => ({
		contactId,
		otherId,
		otherName: otherId === 'm' ? 'Mia Neu' : 'Noah Neu',
		typeKey: 'sibling',
		side: 'forward' as const,
		label: 'Sibling',
		category: 'family' as const,
		sortOrder: 0,
		status: 'current',
		createdAt: 0,
		...over
	});
	const ties = [sibling('n2', 'm'), sibling('m', 'n2')];
	const gift = () => changing(change('gift_wish', { person: 'Noah', text: 'Ball' }));
	const said = { ...input, text: 'Mia sagt, Noah wünscht sich einen Ball.' };
	const sortWith = (rows: readonly ContextTieRow[]) =>
		sortItOut(
			{
				directory: family,
				model: gift().model,
				tools: toolsWith(),
				contextReads: contextOf(rows)
			},
			viewer,
			said
		);

	it('settles a namesake by the link to the other person of the sentence', async () => {
		const sorted = await sortWith(ties);
		expect(sorted.proposals[0]?.person).toEqual({
			status: 'known',
			id: 'n2',
			written: 'Noah',
			tied: true,
			candidateIds: ['n1', 'n2']
		});
		expect(sorted.names).toEqual({ m: 'Mia Neu', n1: 'Noah Alt', n2: 'Noah Neu' });
	});

	it('takes no ended link for one', async () => {
		const sorted = await sortWith(ties.map((tie) => ({ ...tie, status: 'ended' })));
		expect(sorted.proposals[0]?.person.status).toBe('open');
	});

	it('returns the line of everyone with a link, a typed description notwithstanding', async () => {
		const sorted = await sortItOut(
			{
				directory: family,
				model: gift().model,
				tools: toolsWith(),
				contextReads: contextOf(ties)
			},
			viewer,
			said
		);
		expect(Object.keys(sorted.context).sort()).toEqual(['m', 'n2']);
		expect(sorted.context.n2).toMatchObject({ kind: 'tie', tie: { otherName: 'Mia Neu' } });
	});

	it('keeps a tie-settled person’s row for a fact they already have, so another can be picked', async () => {
		const sorted = await sortItOut(
			{
				directory: family,
				model: changing(change('school_set', { person: 'Noah', text: '4. Klasse' })).model,
				tools: toolsWith({ n2: { school: '4. Klasse (2026/27)' } }),
				contextReads: contextOf(ties)
			},
			viewer,
			{ ...input, text: 'Mia sagt, Noah ist in der 4. Klasse.' }
		);
		expect(sorted.proposals).toHaveLength(1);
		expect(sorted.proposals[0]?.person).toEqual({
			status: 'known',
			id: 'n2',
			written: 'Noah',
			tied: true,
			candidateIds: ['n1', 'n2']
		});
		expect(sorted.proposals[0]?.byCandidate?.n2).toBeNull();
		expect(sorted.proposals[0]?.byCandidate?.n1?.text).toBe('4. Klasse (2026/27)');
	});

	it('reads a link to the viewer’s own person as theirs', async () => {
		const sorted = await sortItOut(
			{
				directory: family,
				model: gift().model,
				tools: toolsWith(),
				contextReads: contextOf(ties)
			},
			viewer,
			{ ...said, selfContactId: 'm' }
		);
		expect(sorted.context.n2).toMatchObject({ kind: 'tie', tie: { otherIsViewer: true } });
	});

	it('tells namesakes without a link or circle apart by what was typed of them', async () => {
		const annas = inMemoryContactDirectory([
			somebody('x1', 'Anna', { description: 'Neighbour' }),
			somebody('x2', 'Anna', { metPlace: 'Yoga' }),
			somebody('x3', 'Tom', { description: 'Cousin' })
		]);
		const sorted = await sortItOut(
			{ directory: annas, model: gift().model, tools: toolsWith() },
			viewer,
			said
		);
		expect(sorted.context).toEqual({
			x1: { kind: 'description', text: 'Neighbour' },
			x2: { kind: 'met', place: 'Yoga', year: null }
		});
	});

	it('fails as a whole when the context cannot be read', async () => {
		const broken: PersonContextReads = {
			listTiesOfVisibleTo: async () => {
				throw new Error('database is locked');
			},
			listMembershipsOfVisibleTo: async () => []
		};
		expect(
			sortItOut(
				{ directory: family, model: gift().model, tools: toolsWith(), contextReads: broken },
				viewer,
				said
			)
		).rejects.toThrow('database is locked');
	});

	it('weighs a known person’s fact for every candidate, so the member may change them', async () => {
		const school = () =>
			changing(change('school_set', { person: 'Noah', text: '4. Klasse' })).model;
		const sorted = await sortItOut(
			{
				directory: family,
				model: school(),
				tools: toolsWith({ n1: { school: '3. Klasse (2025/26)' } })
			},
			viewer,
			{ ...input, text: 'Noah ist in der 4. Klasse.', named: ['n2'] }
		);
		const [row] = sorted.proposals;
		expect(row?.person).toEqual({
			status: 'known',
			id: 'n2',
			written: 'Noah',
			candidateIds: ['n1', 'n2']
		});
		expect(row?.previous).toBeNull();
		expect(row?.byCandidate?.n1?.previous).toBe('3. Klasse (2025/26)');
	});

	it('leaves out a fact that tells the settled person nothing new', async () => {
		const sorted = await sortItOut(
			{
				directory: family,
				model: changing(change('school_set', { person: 'Noah', text: '4. Klasse' })).model,
				tools: toolsWith({ n2: { school: '4. Klasse (2026/27)' } })
			},
			viewer,
			{ ...input, text: 'Noah ist in der 4. Klasse.', named: ['n2'] }
		);
		expect(sorted.proposals).toEqual([]);
	});
});

describe('sortItOut: links, circles and tags', () => {
	const people = inMemoryContactDirectory([
		somebody('elias', 'Elias Zimmermann', { firstName: 'Elias', lastName: 'Zimmermann' }),
		somebody('theo', 'Theo Huber', { firstName: 'Theo', lastName: 'Huber' })
	]);
	const chor = someCircle('c1', 'Chor');
	const sortWith = (
		text: string,
		changes: RawChange[],
		related: Partial<RelatedReads> = {},
		more: Partial<SortItOutInput> = {}
	) =>
		sortItOut(
			{ directory: people, model: changing(...changes).model, tools: toolsWith({}, {}, related) },
			viewer,
			{ ...input, text, ...more }
		);

	it('hands on the links once and names both ends', async () => {
		const ties = inMemoryRelationshipTies({
			elias: [
				someTie('l1', 'theo', { typeKey: 'spouse', category: 'romantic' }),
				someTie('l2', 'mia', { typeKey: 'friend' })
			]
		});
		const kinship = inMemoryKinshipGraph({
			people: ['elias', 'theo', 'mia'].map((id) => ({ id, displayName: id, gender: null })),
			partnerEdges: [{ a: 'elias', b: 'theo' }]
		});
		const link = (relation: string) =>
			change('relation_set', { person: 'Elias', other: 'Theo', relation });
		const sorted = await sortWith(
			'Elias und Theo sind Nachbarn und Kollegen',
			[link('neighbour'), link('colleague')],
			{ ties, kinship }
		);
		expect(sorted.names).toEqual({ elias: 'Elias Zimmermann', theo: 'Theo Huber' });
		expect(sorted.links?.ties.map(({ id }) => id).toSorted()).toEqual(['l1', 'l2']);
		expect(sorted.proposals).toHaveLength(2);
		for (const proposal of sorted.proposals) expect(proposal).not.toHaveProperty('links');
	});

	it('says a refusal in the language of whoever reads it', async () => {
		const kinship = inMemoryKinshipGraph({
			people: ['elias', 'theo', 'mia'].map((id) => ({ id, displayName: id })),
			partnerEdges: [{ a: 'elias', b: 'mia' }]
		});
		const said = [change('relation_set', { person: 'Elias', other: 'Theo', relation: 'partner' })];
		const sorted = await sortWith('Elias und Theo sind ein Paar', said, { kinship });
		const refusalIn = (locale: 'de' | 'en') =>
			previewOf(reviewOf(sorted, 'x'), {
				...{ photos: 0, anchorId: null, referenced: [], subjectIds: [] },
				...{ allowed: () => true, locale, visibility: 'shared' }
			}).find(({ action }) => action === 'relationship.set')?.refusal;
		expect(refusalIn('de')).toBe(
			'elias ist bereits mit mia zusammen, und diese Partnerschaft besteht noch. Setze sie zuerst auf ehemalig.'
		);
		expect(refusalIn('en')).toBe(
			'elias is already with mia, and that partnership still holds. Mark it as former first.'
		);
	});

	it('reads no link when the text tells of none', async () => {
		const fail = () => Promise.reject(new Error('no link is read here'));
		const sorted = await sortWith(
			'Elias wünscht sich ein Buch',
			[change('gift_wish', { person: 'Elias', text: 'Buch' })],
			{
				kinship: { loadKinshipGraphVisibleTo: fail },
				ties: { listForContactVisibleTo: fail },
				circles: { listVisibleTo: fail }
			}
		);
		expect(sorted.proposals).toHaveLength(1);
		expect(sorted).not.toHaveProperty('links');
		expect(sorted).not.toHaveProperty('unknown');
	});

	it('says a circle and a tag nobody has, linked to the person, and keeps only a join as a proposal', async () => {
		const sorted = await sortWith(
			'Elias ist im Turnverein und bekommt #velo, Zorb ist im Turnverein',
			[
				change('circle_join', { person: 'Elias', text: 'Turnverein' }),
				change('tag_add', { person: 'Elias', text: '#velo' }),
				change('circle_leave', { person: 'Zorb', text: 'Turnverein' })
			],
			{ circles: inMemoryCircleDirectory([chor]) }
		);
		// The join stays so that *Create it* can turn it into rows; the rest are only said.
		expect(sorted.proposals).toMatchObject([{ kind: 'circleJoin', groups: [] }]);
		expect(sorted.unknown).toEqual([
			{ kind: 'circle', name: 'Turnverein', personId: 'elias', key: '0' },
			{ kind: 'tag', name: 'velo', personId: 'elias' },
			{ kind: 'circle', name: 'Turnverein', personId: null }
		]);
	});

	it('proposes the circle a slip means, and no row for someone in it', async () => {
		const circles = inMemoryCircleDirectory([chor]);
		const said = [change('circle_join', { person: 'Elias', text: 'Chro' })];
		const sorted = await sortWith('Elias ist jetzt im Chro', said, { circles });
		expect(sorted.proposals).toMatchObject([
			{ kind: 'circleJoin', groups: [{ id: 'c1', name: 'Chor', members: [] }] }
		]);
		expect(rowsOf(reviewOf(sorted, 'x'))).toMatchObject([
			{ change: { command: { type: 'circle.join', payload: { circleId: 'c1' } } } }
		]);
		const memberships = {
			listMembersVisibleTo: async () => [
				{
					...{ contactId: 'elias', displayName: 'Elias', role: null, avatarPhotoId: null },
					...{ membershipId: 'm1', startDate: null, endDate: null }
				}
			]
		};
		const again = await sortWith('Elias ist jetzt im Chro', said, { circles, memberships });
		expect(rowsOf(reviewOf(again, 'x'))).toEqual([]);
		expect(again).not.toHaveProperty('unknown');
	});

	it('knows the member by their own person in a link', async () => {
		const text = 'Ich bin der Bruder von Theo';
		const said = [change('relation_set', { person: 'ich', other: 'Theo', relation: 'sibling' })];
		const sorted = await sortWith(text, said, {}, { selfContactId: 'elias' });
		expect(sorted.proposals).toMatchObject([
			{ person: { status: 'known', id: 'elias' }, other: { status: 'known', id: 'theo' } }
		]);
		expect(await sortWith(text, said)).toMatchObject({ proposals: [], unread: 1 });
	});
});
