import { describe, expect, it } from 'bun:test';
import type { Proposal, RecordChangeKind, SortedOut } from './proposals';
import { NO_RECORDS, countsValue } from '../commands/record-counts';
import type { RecordEntry } from './records';
import { contactRemovalOf, contactValueOf } from './contact-values';
import { ARCHIVED, NOBODY, type RecordedPerson } from './person-facts';
import {
	MAX_SET_ITEMS,
	aloneIn,
	arranged,
	countOf,
	wantsOnlyAPerson,
	momentDefault,
	photosUnkept,
	openQuestionsOf,
	previewOf,
	savesRowsAlone,
	setCountOf,
	setItemsOf,
	titleOf,
	mergeNamesOf,
	wordsOf,
	type PreviewContext,
	type PreviewRow,
	keptLabel
} from './preview';
import {
	addedInstead,
	commandsOf,
	datedAs,
	chosenAs,
	edited,
	momentToggled,
	occasionAs,
	reviewOf,
	fieldKey,
	settledAs,
	swapped,
	toggled,
	unwritten,
	withoutGiver,
	type Review
} from './review';
import { newPersonId } from './people';
import { MAX_CHANGE_SET_ITEMS } from '../server/domain/change-sets/change-sets';

const proposal = (key: string, fields: Partial<Proposal> = {}): Proposal => ({
	key,
	kind: 'gift',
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
	dated: null,
	person: { status: 'known', id: 'leo' },
	...fields
});

const sorted = (proposals: Proposal[], over: Partial<SortedOut> = {}): SortedOut => ({
	intent: 'change',
	notYet: [],
	people: [{ status: 'known', id: 'leo' }],
	proposals,
	unread: 0,
	names: { leo: 'Leo Muster', clara: 'Clara Muster' },
	context: {},
	...over
});

const context = (over: Partial<PreviewContext> = {}): PreviewContext => ({
	photos: 0,
	anchorId: null,
	referenced: [],
	subjectIds: [],
	allowed: () => true,
	locale: 'de',
	visibility: 'shared',
	...over
});

const text = 'Clara hat Leo ein Buch geschenkt';
const review = (proposals: Proposal[], over: Partial<SortedOut> = {}) =>
	reviewOf(sorted(proposals, over), text);
const rows = (proposals: Proposal[], over: Partial<SortedOut> = {}) =>
	previewOf(review(proposals, over), context());

const fields = (row: PreviewRow | undefined) =>
	row?.fields.map(({ name, before, after, edit }) => [name, before, after, edit?.type ?? null]);
const moment = (all: readonly PreviewRow[]) => all.find((row) => row.action === 'moment')!;
const open = { status: 'open' as const, said: 'Anna', candidateIds: ['a1', 'a2'] };
const known = (id: string) => ({ status: 'known' as const, id });

describe('a row of each kind', () => {
	it.each<[string, Partial<Proposal>, unknown, PreviewRow['action'], PreviewRow['risk']]>([
		['a gift idea', { text: 'Buch' }, [['title', null, 'Buch', 'text']], 'gift.idea', 'adds'],
		[
			'a fact',
			{ kind: 'note', text: 'Zieht nach Bern' },
			[['fact', null, 'Zieht nach Bern', 'text']],
			'note.add',
			'adds'
		],
		[
			'a to-do with its due day',
			{ kind: 'todo', text: 'Rezept', day: '2026-12-25' },
			[
				['task', null, 'Rezept', 'text'],
				['due', null, '2026-12-25', 'day']
			],
			'todo.add',
			'adds'
		],
		[
			'a to-do without a day',
			{ kind: 'todo', text: 'Rezept' },
			[['task', null, 'Rezept', 'text']],
			'todo.add',
			'adds'
		],
		[
			'an outing for a month',
			{ kind: 'plan', text: 'Zoo', month: '2027-03' },
			[
				['title', null, 'Zoo', 'text'],
				['date', null, '2027-03', null]
			],
			'plan.add',
			'adds'
		],
		[
			'a date of its own words',
			{ kind: 'date', text: 'Taufe', day: '--09-12', dateKind: 'custom' },
			[
				['kind', null, 'custom', null],
				['label', null, 'Taufe', 'text'],
				['date', null, '--09-12', 'day']
			],
			'date.add',
			'adds'
		],
		[
			'an anniversary',
			{ kind: 'date', text: 'Hochzeitstag', day: '--09-12', dateKind: 'anniversary' },
			[
				['kind', null, 'anniversary', null],
				['date', null, '--09-12', 'day']
			],
			'date.add',
			'adds'
		],
		[
			'a birthday replacing one',
			{ kind: 'birthday', text: '', day: '2021-10-17', previous: '2019-10-17' },
			[['date', '2019-10-17', '2021-10-17', 'day']],
			'birthday.set',
			'changes'
		],
		[
			'a birth year from an age',
			{ kind: 'birthday', text: '', age: 5, birthYear: '2021' },
			[['date', null, '2021', null]],
			'birthday.set',
			'changes'
		],
		[
			'a school stage',
			{ kind: 'school', text: '2. Klasse', previous: '1. Klasse' },
			[['school', '1. Klasse', '2. Klasse', 'text']],
			'school.set',
			'changes'
		]
	])('%s', (_, over, expected, action, risk) => {
		const [row] = rows([proposal('0', over)]);
		expect(fields(row)).toEqual(expected as never);
		expect([row?.action, row?.risk, row?.ticked, row?.blockedBy]).toEqual([
			action,
			risk,
			true,
			null
		]);
	});

	it('a gift given, from someone, for an occasion, on a day, with its effect', () => {
		const [row] = rows([
			proposal('0', {
				given: true,
				day: '2026-12-24',
				occasion: 'christmas',
				dated: { years: ['2025', '2026'], today: '2026-12-21' },
				giver: { status: 'known', id: 'clara' }
			})
		]);
		expect(fields(row)).toEqual([
			['title', null, 'Fondue-Set', 'text'],
			['from', null, 'clara', 'person'],
			['occasion', null, 'christmas', 'choice'],
			['date', null, '2026-12-24', 'day']
		]);
		expect(row?.action).toBe('gift.given');
		expect(row?.fields[3]?.edit).toEqual({
			type: 'day',
			day: '2026-12-24',
			years: ['2025', '2026'],
			today: '2026-12-21',
			yearless: false,
			optional: false
		});
		expect(row?.effects).toEqual([{ type: 'given', personId: 'leo' }]);
	});

	describe('a gift from somebody on a day to come, for another member', () => {
		const coming = proposal('0', {
			given: true,
			day: '2026-12-24',
			dated: { years: [], today: '2026-12-21' },
			giver: { status: 'known', id: 'clara' }
		});
		const kept = (of: Review, over: Partial<PreviewContext> = {}) =>
			previewOf(of, context(over))[0]?.effects.some(({ type }) => type === 'surprise');
		const sent = (of: Review, visibility: 'shared' | 'private' = 'shared') =>
			commandsOf(of, { visibility, issuedAt: 1000, newId: () => 'c1' })[0]?.command.payload;
		const forMember = (over: Partial<Proposal> = {}, keepFrom = ['leo']) =>
			review([{ ...coming, ...over }], { keepFrom });

		it('is sent as a surprise, and its row says so', () => {
			expect(kept(forMember())).toBe(true);
			expect(sent(forMember())).toMatchObject({ hiddenFromRecipient: true });
		});

		it('is a surprise as a wish too', () => {
			const wish = forMember({ given: false, day: null });
			expect(kept(wish)).toBe(true);
			expect(sent(wish)).toMatchObject({ state: 'idea', hiddenFromRecipient: true });
		});

		it.each([
			['the household alone', { giver: null, withUs: true }, { giver: { household: true } }],
			[
				'someone beside a giver who turned out to get it',
				{
					giver: { status: 'known', id: 'leo' },
					coGivers: [{ status: 'known', id: 'clara' }]
				},
				{ giver: { contactId: 'clara' } }
			]
		] as [string, Partial<Proposal>, object][])(
			'is a surprise when given by %s',
			(_, givers, filed) => {
				const of = forMember(givers);
				expect(kept(of)).toBe(true);
				expect(sent(of)).toMatchObject({ ...filed, hiddenFromRecipient: true });
			}
		);

		it('is a surprise when added instead of a gift nobody noted', () => {
			const assign = forMember({ kind: 'giftAssign', given: false, day: null, dated: null });
			const added = addedInstead(assign, '0');
			expect(kept(added)).toBe(true);
			expect(sent(added)).toMatchObject({
				state: 'idea',
				giver: { contactId: 'clara' },
				hiddenFromRecipient: true
			});
		});

		it.each([
			['for nobody’s own person', forMember({}, []), 'shared'],
			['given by today', forMember({ day: '2026-12-21' }), 'shared'],
			['that no one is named for', forMember({ giver: null }), 'shared'],
			['in a private moment', forMember(), 'private']
		] as const)('is none %s', (_, of, visibility) => {
			expect(kept(of, { visibility })).toBe(false);
			expect(sent(of, visibility)).not.toHaveProperty('hiddenFromRecipient');
		});

		it('follows the day and the person the member picks', () => {
			expect(sent(datedAs(forMember(), '0', '2025-12-24'))).not.toHaveProperty(
				'hiddenFromRecipient'
			);
			const open = forMember({ person: { status: 'open', said: 'Leon', candidateIds: ['leo'] } });
			expect(kept(open)).toBe(false);
			expect(sent(settledAs(open, 'Leon', 'leo'))).toMatchObject({ hiddenFromRecipient: true });
		});
	});

	it('shows the occasion the member chose, none included, and the day they picked', () => {
		const gift = proposal('0', { given: true, day: '2026-12-24', occasion: 'christmas' });
		const none = previewOf(occasionAs(review([gift]), '0', null), context());
		expect(fields(none[0])?.[1]).toEqual(['occasion', null, '', 'choice']);
		const other = previewOf(
			datedAs(occasionAs(review([gift]), '0', 'birthday'), '0', '2025-01-02'),
			context()
		);
		expect(fields(other[0])?.slice(1)).toEqual([
			['occasion', null, 'birthday', 'choice'],
			['date', null, '2025-01-02', 'day']
		]);
	});

	it('keeps the giver’s field with nobody in it once the member says none, so they can pick again', () => {
		const gift = proposal('0', {
			given: true,
			day: '2026-12-24',
			giver: { status: 'open', said: 'Alex', candidateIds: ['x'] }
		});
		const none = withoutGiver(review([gift]), 'Alex');
		expect(fields(previewOf(none, context())[0])?.[1]).toEqual(['from', null, '', 'person']);
		const again = settledAs(none, 'Alex', 'clara');
		expect(fields(previewOf(again, context())[0])?.[1]).toEqual(['from', null, 'clara', 'person']);
	});
});

describe('the moment row', () => {
	const birthday = proposal('0', { kind: 'birthday', text: '', day: '2021-10-17' });
	const school = proposal('1', { kind: 'school', text: '2. Klasse' });

	it('is ticked beside a row that adds, and alone', () => {
		expect(moment(rows([proposal('0'), birthday])).ticked).toBe(true);
		expect(moment(rows([])).ticked).toBe(true);
	});

	it('is unticked when every other row corrects something, and says why', () => {
		const row = moment(rows([birthday, school]));
		expect(row.ticked).toBe(false);
		expect(row.effects).toEqual([{ type: 'onlyChanges' }]);
	});

	it('is the member’s once they tick or untick it', () => {
		const facts = review([birthday]);
		const on = previewOf(momentToggled(facts, false), context());
		expect(moment(on).ticked).toBe(true);
		expect(moment(on).effects[0]?.type).toBe('keptWith');
		const off = previewOf(momentToggled(review([proposal('0')]), true), context());
		expect(moment(off)).toMatchObject({ ticked: false, effects: [] });
	});

	const onRecordForLeo = () => {
		const guessed = {
			status: 'known' as const,
			id: 'leo',
			said: 'Leon',
			candidateIds: ['leo', 'lea']
		};
		const known = proposal('0', { kind: 'birthday', text: '', day: '2021-10-17', person: guessed });
		return review([{ ...known, byCandidate: { leo: null, lea: known } }]);
	};

	it('is unticked again when a nothing-new row moves to a person for whom the fact is new', () => {
		const first = onRecordForLeo();
		expect(moment(previewOf(first, context())).ticked).toBe(true);
		const moved = previewOf(settledAs(first, 'Leon', 'lea'), context());
		expect(moved[0]?.blockedBy).toBeNull();
		expect(moment(moved).ticked).toBe(false);
	});

	it('keeps the member’s own tick through a later pick', () => {
		const chosen = momentToggled(onRecordForLeo(), false);
		const moved = previewOf(settledAs(chosen, 'Leon', 'lea'), context());
		expect(moved[0]?.blockedBy).toBeNull();
		expect(moment(moved).ticked).toBe(true);
	});

	it('no longer counts a row left out, and counts it again once ticked', () => {
		const both = review([proposal('0'), { ...birthday, key: '1' }]);
		const without = toggled(both, '0');
		expect(moment(previewOf(without, context())).ticked).toBe(false);
		expect(moment(previewOf(toggled(without, '0'), context())).ticked).toBe(true);
	});

	it('goes by every row once all of them are left out', () => {
		expect(moment(previewOf(toggled(review([birthday]), '0'), context())).ticked).toBe(false);
		const both = review([proposal('0'), { ...birthday, key: '1' }]);
		expect(moment(previewOf(toggled(toggled(both, '0'), '1'), context())).ticked).toBe(true);
	});

	it('is held ticked while photos ride along', () => {
		const row = moment(previewOf(momentToggled(review([birthday]), true), context({ photos: 1 })));
		expect(row).toMatchObject({ ticked: true, locked: true });
	});

	it('stands last of the rows that add or change', () => {
		expect(rows([proposal('0'), birthday]).map((row) => row.action)).toEqual([
			'gift.idea',
			'birthday.set',
			'moment'
		]);
	});

	it('can be saved while another row has an open person, naming whom is settled', () => {
		const all = rows([proposal('0', { giver: open, given: true, day: '2026-12-24' })], {
			people: [{ status: 'known', id: 'leo' }, open]
		});
		expect(all[0]?.blockedBy).toBe('giver');
		expect(moment(all)).toMatchObject({ ticked: true, blockedBy: null });
		expect(moment(all).effects).toEqual([
			{ type: 'keptWith', personIds: ['leo'], open: ['Anna'], also: true }
		]);
		expect(countOf(all)).toBe(1);
		expect(openQuestionsOf(all)).toBe(1);
	});

	it('is blocked while no person is settled', () => {
		const all = rows([proposal('0', { person: open })], { people: [open] });
		expect(moment(all).blockedBy).toBe('noPerson');
		expect(moment(all).effects).toEqual([{ type: 'noPerson', open: true }]);
		expect(countOf(all)).toBe(0);
	});

	it('has a person from the page or an @ though the text names none', () => {
		const nobody = review([], { people: [] });
		expect(moment(previewOf(nobody, context())).blockedBy).toBe('noPerson');
		expect(moment(previewOf(nobody, context({ anchorId: 'leo' }))).blockedBy).toBeNull();
		expect(moment(previewOf(nobody, context({ referenced: ['leo'] }))).blockedBy).toBeNull();
		expect(moment(previewOf(nobody, context({ subjectIds: ['leo'] }))).blockedBy).toBeNull();
	});

	it('is not counted as a person the audience may not name', () => {
		const all = previewOf(review([proposal('0')]), context({ allowed: () => false }));
		expect(moment(all).blockedBy).toBe('noPerson');
	});
});

describe('the order and the default tick', () => {
	const row = (key: string, risk: PreviewRow['risk']): PreviewRow => ({
		key,
		action: 'note.add',
		person: null,
		fields: [],
		effects: [],
		risk,
		ticked: false,
		locked: false,
		blockedBy: null
	});
	const keys = (all: PreviewRow[]) => all.map((one) => one.key);

	it('puts the moment before the removing rows, which stand last', () => {
		const changes = [row('r', 'removes'), row('a', 'adds'), row('c', 'changes')];
		expect(keys(arranged(changes, row('moment', 'adds')))).toEqual(['a', 'c', 'moment', 'r']);
		expect(keys(arranged([row('a', 'adds')], row('moment', 'adds')))).toEqual(['a', 'moment']);
		expect(keys(arranged([row('r', 'removes')], row('moment', 'adds')))).toEqual(['moment', 'r']);
	});

	it.each<[PreviewRow['risk'][], boolean]>([
		[[], true],
		[['adds'], true],
		[['changes', 'adds'], true],
		[['removes', 'adds'], true],
		[['changes'], false],
		[['removes'], false],
		[['changes', 'removes'], false]
	])('ticks the moment beside %j: %p', (risks, ticked) => {
		expect(momentDefault(risks)).toBe(ticked);
	});
});

describe('blocked rows and the count', () => {
	it('blocks a row whose text was emptied, keeping it', () => {
		const emptied = edited(review([proposal('0')]), '0', '  ');
		const all = previewOf(emptied, context());
		expect(all[0]).toMatchObject({ key: '0', blockedBy: 'empty' });
		expect(countOf(all)).toBe(1);
	});

	it('blocks a row whose person is open, before anything else is asked', () => {
		const [row] = rows([proposal('0', { person: open })]);
		expect(row?.blockedBy).toBe('person');
		expect(row?.person?.choice.status).toBe('open');
	});

	it('blocks a row with nothing new to say, which leaves the moment ticked', () => {
		const guessed = {
			status: 'known' as const,
			id: 'leo',
			said: 'Leon',
			candidateIds: ['leo', 'lea']
		};
		const school = proposal('0', { kind: 'school', text: '2. Klasse', person: guessed });
		const all = rows([{ ...school, byCandidate: { leo: null, lea: school } }]);
		expect(all[0]?.blockedBy).toBe('onRecord');
		expect(moment(all).ticked).toBe(true);
	});

	it('counts the ticked rows that can be saved, the moment one of them', () => {
		const all = previewOf(
			toggled(review([proposal('0'), proposal('1'), proposal('2')]), '1'),
			context()
		);
		expect(countOf(all)).toBe(3);
		const none = toggled(toggled(toggled(review([proposal('0')]), '0'), 'none'), 'moment');
		expect(countOf(previewOf(momentToggled(none, true), context()))).toBe(0);
	});
});

describe('the moment beside a surprise', () => {
	const surprise = proposal('0', {
		giver: { status: 'known', id: 'clara' }
	});
	const read = { type: 'surpriseRead', personIds: ['leo'] };
	const of = (over: Partial<Proposal> = {}, keepFrom = ['leo']) =>
		review([{ ...surprise, ...over }], { keepFrom });
	const momentOf = (it: Review, over: Partial<PreviewContext> = {}) =>
		moment(previewOf(it, context(over)));

	it('starts unticked and says who could read it', () => {
		expect(momentOf(of())).toMatchObject({ ticked: false, locked: false, effects: [read] });
	});

	it('is kept when the member ticks it, still saying who could read it', () => {
		const row = momentOf(momentToggled(of(), false));
		expect(row.ticked).toBe(true);
		expect(row.effects.map(({ type }) => type)).toEqual(['keptWith', 'surpriseRead']);
	});

	it('stays unticked while the gift row is left out, as the text still names the gift', () => {
		expect(momentOf(toggled(of(), '0')).ticked).toBe(false);
	});

	it('stays unticked beside another addition', () => {
		const it = review([surprise, proposal('1', { kind: 'todo' })], { keepFrom: ['leo'] });
		expect(momentOf(it).ticked).toBe(false);
	});

	it('names each member once', () => {
		const it = review(
			[surprise, { ...surprise, key: '1' }, { ...surprise, key: '2', person: known('mia') }],
			{ keepFrom: ['leo', 'mia'], names: { leo: 'Leo', mia: 'Mia', clara: 'Clara' } }
		);
		expect(momentOf(it).effects).toEqual([{ type: 'surpriseRead', personIds: ['leo', 'mia'] }]);
	});

	it.each([
		['a giver still open', { giver: open }],
		['the household as giver', { giver: null, withUs: true }],
		[
			'a recipient still open who may be a member',
			{ person: { status: 'open', said: 'Leo', candidateIds: ['leo', 'leon'] } }
		]
	] as [string, Partial<Proposal>][])('starts unticked with %s', (_, over) => {
		expect(momentOf(of(over), { anchorId: 'clara' }).ticked).toBe(false);
	});

	it.each([
		['nobody gives it', { giver: null }, {}],
		['it was already given', { given: true, day: '2026-12-01' }, {}],
		['the composer is private', {}, { visibility: 'private' }]
	] as [string, Partial<Proposal>, Partial<PreviewContext>][])(
		'starts ticked when %s',
		(_, over, at) => {
			const row = momentOf(of(over), at);
			expect(row.ticked).toBe(true);
			expect(row.effects.map(({ type }) => type)).toEqual(['keptWith']);
		}
	);

	it('starts ticked when the gift is for nobody it is kept from', () => {
		expect(momentOf(of({}, ['mia'])).ticked).toBe(true);
	});

	describe('given from the stock', () => {
		const piece = {
			id: 'st1',
			title: 'Lego-Set',
			kind: 'stock' as const,
			stage: 'open' as const,
			day: null,
			notedOn: '2026-12-01',
			doneOn: null,
			author: null,
			mine: true,
			also: null,
			content: { free: 1 }
		};
		const handed = (over: Partial<Proposal> = {}) =>
			of({ kind: 'stockGive', giver: null, found: { leo: [piece] }, ...over });

		it('starts unticked and says who could read it, photos or not', () => {
			expect(momentOf(handed())).toMatchObject({ ticked: false, effects: [read] });
			expect(momentOf(handed(), { photos: 1 })).toMatchObject({ ticked: false, locked: false });
		});

		it('starts unticked while the recipient is open and may be a member', () => {
			const who = { status: 'open' as const, said: 'Leo', candidateIds: ['leo', 'leon'] };
			expect(momentOf(handed({ person: who }), { anchorId: 'clara' }).ticked).toBe(false);
		});

		it('starts ticked for somebody it is not kept from, or under a private composer', () => {
			const other = review([{ ...surprise, kind: 'stockGive', found: { leo: [piece] } }], {
				keepFrom: ['mia']
			});
			expect(momentOf(other).ticked).toBe(true);
			expect(momentOf(handed(), { visibility: 'private' }).ticked).toBe(true);
		});
	});

	describe('on a record already hidden', () => {
		const record = (over: Partial<RecordEntry> = {}, hidden = true): RecordEntry => ({
			id: 'g1',
			title: 'Fondue-Set',
			kind: 'gift',
			stage: 'open',
			notedOn: '2026-12-01',
			doneOn: null,
			author: null,
			mine: true,
			also: null,
			content: { hidden },
			...over
		});
		/** What weighing hands over: the records found, and the titles of those hidden. */
		const weighed = (found: Record<string, RecordEntry[]>) => ({
			found,
			hiddenTitles: Object.fromEntries(
				Object.entries(found).map(([id, entries]) => [
					id,
					entries.filter((one) => one.content?.hidden).map(({ title }) => title)
				])
			)
		});
		const todo = proposal('1', { kind: 'todo' });
		/** A change to a record beside an addition, so that nothing but a surprise unticks the moment. */
		const about = (
			found: Record<string, RecordEntry[]>,
			over: Partial<Proposal> = {},
			keepFrom = ['leo']
		) =>
			review([{ ...surprise, kind: 'giftBought', giver: null, ...weighed(found), ...over }, todo], {
				keepFrom
			});

		it.each<[RecordChangeKind, RecordEntry]>([
			['giftBought', record()],
			['giftGiven', record()],
			['giftRemove', record()],
			['giftEdit', record()],
			['giftAssign', record()],
			['planDone', record({ kind: 'plan' })]
		])('starts unticked for %s, photos or not', (kind, entry) => {
			const it = about({ leo: [entry] }, { kind });
			expect(momentOf(it)).toMatchObject({ ticked: false, effects: [read] });
			expect(momentOf(it, { photos: 1 })).toMatchObject({ ticked: false, locked: false });
		});

		it('starts unticked when the change says nothing new and has no row', () => {
			const change = { ...surprise, kind: 'giftEdit' as const, giver: null };
			const it = review([{ ...change, ...weighed({ leo: [record()] }) }], { keepFrom: ['leo'] });
			const all = previewOf(it, context());
			expect(all.map(({ action }) => action)).toEqual(['moment']);
			expect(moment(all)).toMatchObject({ ticked: false, effects: [read] });
		});

		it('starts unticked when one of several fitting records is hidden', () => {
			const it = about({ leo: [record({ id: 'g0' }, false), record()] });
			expect(momentOf(it).ticked).toBe(false);
		});

		it('starts unticked while the recipient is open and may be that member', () => {
			const person = { status: 'open' as const, said: 'Leo', candidateIds: ['leo', 'leon'] };
			const it = about({ leo: [record()] }, { person });
			expect(momentOf(it, { anchorId: 'clara' }).ticked).toBe(false);
		});

		const shared = (found: Record<string, RecordEntry[]>) =>
			review([proposal('0', { kind: 'giftBought', ...weighed(found) }), todo], {
				keepFrom: ['mia'],
				names: { leo: 'Leo', mia: 'Mia' }
			});

		it('follows the person the member picks', () => {
			const person = { status: 'open' as const, said: 'Leo', candidateIds: ['leo', 'leon'] };
			const it = about({ leo: [record()] }, { person });
			expect(momentOf(it, { anchorId: 'clara' }).ticked).toBe(false);
			const other = settledAs(it, 'Leo', 'leon');
			expect(momentOf(other, { anchorId: 'clara' }).ticked).toBe(true);
		});

		it('follows the member picked beside a group', () => {
			const beside = { status: 'open' as const, said: 'Leo', candidateIds: ['leo', 'leon'] };
			const it = about(
				{ leo: [record()] },
				{ kind: 'giftGroup', person: known('clara'), together: [beside] }
			);
			expect(momentOf(it).ticked).toBe(false);
			expect(momentOf(settledAs(it, 'Leo', 'leon')).ticked).toBe(true);
		});

		it('names the member who shares a group gift with the recipient', () => {
			const it = shared({ leo: [record()], mia: [record({ id: 'g2' })] });
			expect(momentOf(it).effects).toEqual([{ type: 'surpriseRead', personIds: ['mia'] }]);
		});

		it('starts ticked when the member’s hidden record is another one', () => {
			const it = shared({ leo: [record()], mia: [record({ id: 'g2', title: 'Buch' })] });
			expect(momentOf(it).ticked).toBe(true);
		});

		it('starts unticked for a group idea that names the member beside the person', () => {
			const it = about(
				{ mia: [record()] },
				{ kind: 'giftGroup', person: known('clara'), together: [known('leo')] }
			);
			const other = about(
				{ leo: [record()] },
				{ kind: 'giftGroup', person: known('clara'), together: [known('leo')] }
			);
			expect(momentOf(other).ticked).toBe(false);
			expect(momentOf(it).ticked).toBe(true);
		});

		it.each<[string, RecordEntry, string[], Partial<PreviewContext>]>([
			['the record is not hidden', record({}, false), ['leo'], {}],
			['the composer is private', record(), ['leo'], { visibility: 'private' }],
			['it is kept from nobody', record(), [], {}]
		])('starts ticked when %s', (_, entry, keepFrom, at) => {
			expect(momentOf(about({ leo: [entry] }, {}, keepFrom), at).ticked).toBe(true);
		});
	});

	it('is not held ticked by photos, and Save waits for a choice', () => {
		const photos = previewOf(of(), context({ photos: 1 }));
		expect(moment(photos)).toMatchObject({ ticked: false, locked: false });
		expect(photosUnkept(photos, 1)).toBe(true);
		const ticked = previewOf(momentToggled(of(), false), context({ photos: 1 }));
		expect(photosUnkept(ticked, 1)).toBe(false);
		expect(photosUnkept(previewOf(of(), context()), 0)).toBe(false);
	});

	it('leaves photos to the nobody hint while the moment is blocked', () => {
		const blocked = previewOf(of(), context({ photos: 1, allowed: () => false }));
		expect(photosUnkept(blocked, 1)).toBe(false);
	});
});

describe('saving rows without the moment', () => {
	const gift = [proposal('0')];
	const unnamed = context({ allowed: () => false });

	it('happens when the moment may name nobody and a row can be saved', () => {
		const all = previewOf(review(gift), unnamed);
		expect(moment(all).blockedBy).toBe('noPerson');
		expect(savesRowsAlone(all, 0)).toBe(true);
	});

	it('happens when the member left the moment out', () => {
		const left = momentToggled(review(gift), true);
		expect(savesRowsAlone(previewOf(left, context()), 0)).toBe(true);
	});

	it('does not happen while the moment is saved, with photos, or with no row to save', () => {
		expect(savesRowsAlone(previewOf(review(gift), context()), 0)).toBe(false);
		expect(savesRowsAlone(previewOf(review(gift), unnamed), 1)).toBe(false);
		expect(savesRowsAlone(previewOf(toggled(review(gift), '0'), unnamed), 0)).toBe(false);
	});
});

describe('a preview that only lacks the person', () => {
	const nobody = context({ allowed: () => false });

	it('is one with the moment alone, held back for want of somebody', () => {
		expect(wantsOnlyAPerson(previewOf(review([]), nobody))).toBe(true);
	});

	it('is not one with another row to settle, or with the moment free to save', () => {
		expect(wantsOnlyAPerson(previewOf(review([proposal('0')]), nobody))).toBe(false);
		expect(wantsOnlyAPerson(previewOf(review([]), context()))).toBe(false);
	});
});

const frame = () => {
	let next = 0;
	return { issuedAt: 1, visibility: 'shared' as const, newId: () => `c${next++}` };
};
const itemsOf = (of: ReturnType<typeof review>) =>
	setItemsOf(of, previewOf(of, context()), frame());

describe('the change set', () => {
	it.each<[string, Partial<Proposal>, string, string | null]>([
		['a gift idea', {}, 'gift.add', null],
		['a given gift', { given: true, day: '2026-12-01' }, 'gift.add', null],
		['a fact', { kind: 'note' }, 'note.add', null],
		['a to-do', { kind: 'todo' }, 'todo.add', null],
		['an outing', { kind: 'plan' }, 'plan.add', null],
		['a date', { kind: 'date', day: '2026-06-01' }, 'date.add', null],
		['a new birthday', { kind: 'birthday', day: '--03-02' }, 'contact.setBirthday', null],
		[
			'a changed birthday',
			{ kind: 'birthday', day: '2019-03-02', previous: '2018-03-02' },
			'contact.setBirthday',
			'2018-03-02'
		],
		[
			'a birth year over another',
			{ kind: 'birthday', birthYear: '2021', previous: '2020' },
			'contact.birthEstimate',
			'2020'
		],
		['a new school stage', { kind: 'school', text: '2. Klasse' }, 'field.add', null],
		[
			'a changed school stage',
			{ kind: 'school', text: '3. Klasse', previous: '2. Klasse' },
			'field.add',
			'2. Klasse'
		]
	])('gives %s its command and what it expects', (_, fields, type, expected) => {
		const items = itemsOf(review([proposal('0', fields)]));
		expect(items.map((one) => [one.key, one.command.type, one.expect])).toEqual([
			['0', type, expected]
		]);
	});

	it('holds no moment and no unticked or blocked row', () => {
		const of = toggled(
			review([proposal('0'), proposal('1'), proposal('2', { person: open })]),
			'1'
		);
		expect(itemsOf(of).map((one) => one.key)).toEqual(['0']);
	});

	it('expects the value a save found on record, and shows it as what stands there', () => {
		const of = unwritten(
			review([proposal('0', { kind: 'birthday', day: '2019-03-02', previous: '2018-03-02' })]),
			{ stale: [{ key: '0', current: '2017-01-01' }], refused: null }
		);
		const [row] = previewOf(of, context());
		expect(row).toMatchObject({ ticked: false, changed: true });
		expect(fields(row)).toEqual([['date', '2017-01-01', '2019-03-02', 'day']]);
		expect(itemsOf(toggled(of, '0'))[0]?.expect).toBe('2017-01-01');
	});

	it('expects nothing once the value is gone', () => {
		const of = unwritten(
			review([proposal('0', { kind: 'school', text: '3. Klasse', previous: '2. Klasse' })]),
			{ stale: [{ key: '0', current: null }], refused: null }
		);
		expect(itemsOf(toggled(of, '0'))[0]?.expect).toBeNull();
	});

	it('carries the refusal on its row', () => {
		const of = unwritten(review([proposal('0'), proposal('1')]), {
			stale: [],
			refused: { key: '1', reason: 'Too long' }
		});
		expect(previewOf(of, context()).map((row) => row.refused ?? null)).toEqual([
			null,
			'Too long',
			null
		]);
	});

	it.each([30, 31])('counts %i ticked rows without the moment', (count) => {
		const many = Array.from({ length: count }, (_, at) => proposal(String(at)));
		const all = rows(many);
		expect(setCountOf(all)).toBe(count);
		expect(setCountOf(all) > MAX_SET_ITEMS).toBe(count === 31);
	});

	it('takes as many as the server does', () => {
		expect(MAX_SET_ITEMS).toBe(MAX_CHANGE_SET_ITEMS);
	});
});

describe('a change to the person', () => {
	const leo: RecordedPerson = {
		...NOBODY,
		...{ displayName: 'Leo Muster', firstName: 'Leo', lastName: 'Muster' },
		homes: [{ id: 'h', label: null, value: 'Seeweg 9', livesWith: ['Mia Muster'] }]
	};
	const told = (fields: Partial<Proposal>, person = leo) =>
		review([proposal('0', { text: '', said: '', ...fields })], { records: { leo: person } });
	const rowIn = (one: ReturnType<typeof told>) => previewOf(one, context());
	const rename = { kind: 'name', text: 'Meier' } as const;
	const contact = (value: string) =>
		({ kind: 'contact', text: value, contact: contactValueOf(value, value)! }) as const;
	const died: Partial<Proposal> = {
		...{ kind: 'death', day: '2026-12-18' },
		dated: { years: [], today: '2026-12-23' }
	};

	it('shows a rename with the former name, how the person is then shown, and that they are still found', () => {
		const all = rowIn(told(rename));
		expect(fields(all[0])).toEqual([
			['lastName', 'Muster', 'Meier', 'text'],
			['formerName', null, 'Muster', 'text'],
			['shownAs', 'Leo Muster', 'Leo Meier', null]
		]);
		expect(all[0]).toMatchObject({
			...{ action: 'name.set', risk: 'changes', ticked: true, blockedBy: null },
			effects: [{ type: 'stillFound', personId: 'leo', name: 'Muster' }]
		});
		expect(moment(all)).toMatchObject({ ticked: false, effects: [{ type: 'onlyChanges' }] });
		expect(wordsOf(all[0]!)).toBe('Leo Meier');
	});

	it('says nothing of an emptied former name, and no shown name that stays', () => {
		const [row] = rowIn(edited(told(rename), '0.formerName', ''));
		expect(row?.effects).toEqual([]);
		const chosen = { ...leo, displayName: 'Der Leo' };
		expect(rowIn(told(rename, chosen))[0]?.fields.map(({ name }) => name)).toEqual([
			'lastName',
			'formerName'
		]);
	});

	it('takes the quote marks of the reader for a nickname', () => {
		const lele = told({ kind: 'name', text: 'Lele', said: 'Alle nennen ihn Lele' });
		const shown = (locale: 'de' | 'en') =>
			previewOf(lele, context({ locale }))[0]?.fields.find(({ name }) => name === 'shownAs')?.after;
		expect([shown('de'), shown('en')]).toEqual(['Leo „Lele“ Muster', 'Leo “Lele” Muster']);
	});

	it('keeps each field’s answer apart, a new number adding and beside the moment', () => {
		const all = rowIn(told(contact('044 555 12 34')));
		expect(all[0]).toMatchObject({ action: 'phone.set', risk: 'adds' });
		expect(all[0]?.fields.map(({ name, key }) => [name, key])).toEqual([
			['phone', '0.phone'],
			['contactKind', '0.contactKind']
		]);
		expect(moment(all).ticked).toBe(true);
	});

	it('says who else lives at an address that changes, for whom it is', () => {
		const moved = told(contact('Rosenstrasse 4'));
		const effect = (one: typeof moved) => rowIn(one)[0]?.effects;
		const names = ['Mia Muster'];
		expect(effect(moved)).toEqual([{ type: 'livesWith', scope: 'only', names }]);
		expect(effect(chosenAs(moved, '0.scope', 'everyone'))).toEqual([
			{ type: 'livesWith', scope: 'everyone', names }
		]);
		const unseen = { ...leo, homes: [{ ...leo.homes[0]!, livesWith: [] }] };
		expect(effect(told(contact('Rosenstrasse 4'), unseen))).toEqual([]);
	});

	it('lists a removal last, unticked, by what it takes off', () => {
		const phone = { id: 'p', kind: 'phone' as const, label: null, value: '044 1' };
		const removal = told(
			{ kind: 'contactRemove', text: 'Nummer', removal: contactRemovalOf('Nummer', '') },
			{ ...leo, fields: [phone] }
		);
		const all = rowIn(removal);
		expect(all.map(({ action, ticked }) => [action, ticked])).toEqual([
			['moment', false],
			['phone.remove', false]
		]);
		expect(fields(all[1])).toEqual([['phone', '044 1', '', null]]);
		expect(wordsOf(all[1]!)).toBe('044 1');
		expect(countOf(rowIn(toggled(removal, '0')))).toBe(1);
	});

	it('says beside a death which partnership it ends, and nothing without one', () => {
		const partner = { kind: 'partnership' as const, name: 'Anna Brunner' };
		const effects = (over: Partial<RecordedPerson>) =>
			rowIn(told(died, { ...leo, ...over }))[0]?.effects;
		expect(effects({ partner })).toEqual([{ type: 'died' }, { type: 'widows', ...partner }]);
		expect(effects({ partner: null })).toEqual([{ type: 'died' }]);
		expect(effects({ partner, deceased: true, deathDay: '2026-12-01' })).toEqual([
			{ type: 'died' }
		]);
	});

	it('shows a death with a day that may be left out, and blocks one that cannot be', () => {
		const [row] = rowIn(told(died));
		expect(row).toMatchObject({
			...{ action: 'person.died', risk: 'changes', effects: [{ type: 'died' }] },
			fields: [{ name: 'died', before: null, after: '2026-12-18', edit: { optional: true } }]
		});
		expect(rowIn(datedAs(told(died), '0', '2026-12-24'))[0]?.blockedBy).toBe('checkDay');
	});

	it('asks who is meant before anything of the change', () => {
		const [row] = rowIn(told({ ...rename, text: '', person: open }));
		expect(row).toMatchObject({ blockedBy: 'person', effects: [] });
	});

	it('expects each value it shows, a line each', () => {
		const one = told(rename);
		const [item] = setItemsOf(one, rowIn(one), {
			visibility: 'shared',
			issuedAt: 1,
			newId: () => 'c'
		});
		expect(item?.expect).toBe('Muster\n');
	});

	it('calls a row by what it does', () => {
		expect(titleOf('phone.set', false)).toBe('assistant.kind.phone');
		expect(titleOf('phone.set', true)).toBe('assistant.kind.phoneChange');
		expect(titleOf('phone.remove', true)).toBe('assistant.kind.phoneRemove');
	});
});

describe('a new person’s row', () => {
	const yara = { status: 'open' as const, said: 'Yara Stein', candidateIds: [] };
	const id = newPersonId('Yara Stein');
	const review = () =>
		reviewOf(
			sorted([proposal('0', { person: yara, text: 'Stirnlampe' })], { people: [yara] }),
			'Yara Stein wünscht sich eine Stirnlampe'
		);
	const frameOf = () => {
		const ids = ['c1', 'c2'];
		return { visibility: 'shared' as const, issuedAt: 1, newId: () => ids.shift() ?? 'none' };
	};
	const rowsNow = (of = review()) => previewOf(of, context());
	const [person, gift, moment] = [0, 1, 2];

	it('stands first, ticked, with first and last name, and the moment names them', () => {
		const rows = rowsNow();
		expect(rows.map((row) => [row.action, row.ticked, row.blockedBy])).toEqual([
			['contact.add', true, null],
			['gift.idea', true, null],
			['moment', true, null]
		]);
		expect(rows[person]).toMatchObject({
			key: id,
			person: { key: 'Yara Stein', choice: { status: 'known', id } },
			fields: [
				{ name: 'firstName', after: 'Yara', before: null, key: `${id}.firstName` },
				{ name: 'lastName', after: 'Stein', before: null, key: `${id}.lastName` }
			],
			effects: [{ type: 'unknownName' }],
			risk: 'adds'
		});
		expect(rows[moment]?.effects).toEqual([
			{ type: 'keptWith', personIds: [id], open: [], also: true }
		]);
		expect(wordsOf(rows[person] as PreviewRow)).toBe('Yara Stein');
		expect([countOf(rows), setCountOf(rows)]).toEqual([3, 2]);
	});

	it('added a second time, no longer says nobody has the name', () => {
		const stale = unwritten(review(), {
			stale: [{ key: id, current: 'other-yara' }],
			refused: null
		});
		const rows = rowsNow(settledAs(stale, 'Yara Stein', id));
		expect(rows[person]).toMatchObject({ action: 'contact.add', effects: [] });
	});

	it('left out, blocks its rows and the moment', () => {
		const rows = rowsNow(toggled(review(), id));
		expect(rows.map((row) => [row.ticked, row.blockedBy])).toEqual([
			[false, null],
			[true, 'newPerson'],
			[true, 'newPerson']
		]);
		expect(countOf(rows)).toBe(0);
		expect(openQuestionsOf(rows)).toBe(0);
	});

	it('leaves the moment with the others it is about', () => {
		const rows = previewOf(toggled(review(), id), context({ anchorId: 'leo' }));
		expect(rows[moment]).toMatchObject({ blockedBy: null });
		expect(rows[moment]?.effects).toMatchObject([{ personIds: ['leo'] }]);
	});

	it('waits for a last name', () => {
		const rows = rowsNow(edited(review(), `${id}.lastName`, ''));
		expect(rows[person]?.blockedBy).toBe('noLastName');
		expect(rows[gift]?.blockedBy).toBe('newPerson');
	});

	it('is sent with its key and expects nobody of the name', () => {
		const of = review();
		expect(
			setItemsOf(of, rowsNow(of), frameOf()).map(({ as, expect: was, command }) => [
				as,
				was,
				command.type
			])
		).toEqual([
			[id, null, 'contact.add'],
			[undefined, null, 'gift.add']
		]);
	});

	it('asks who is meant once one of that name was added meanwhile', () => {
		const rows = rowsNow(
			unwritten(review(), { stale: [{ key: id, current: 'other' }], refused: null })
		);
		expect(rows[person]).toMatchObject({ blockedBy: 'person', changed: true, effects: [] });
		expect(rows[gift]?.blockedBy).toBe('person');
		expect(openQuestionsOf(rows)).toBe(2);
	});

	it('expects that one once the member adds the new person anyway', () => {
		const stale = unwritten(review(), { stale: [{ key: id, current: 'other' }], refused: null });
		const insisted = settledAs(stale, 'Yara Stein', id);
		const [added] = setItemsOf(insisted, rowsNow(insisted), frameOf());
		expect(added?.expect).toBe('other');
	});
});

describe('a change to a record', () => {
	const found = (id: string, title: string, over: Partial<RecordEntry> = {}): RecordEntry => ({
		id,
		kind: 'gift',
		title,
		stage: 'open',
		notedOn: '2026-10-03',
		doneOn: null,
		mine: true,
		author: null,
		also: null,
		...over
	});
	const change = (kind: RecordChangeKind, records: RecordEntry[], over: Partial<Proposal> = {}) =>
		proposal('0', { kind, text: 'Teleskop', found: { leo: records }, ...over });
	const only = (proposals: Proposal[]) => rows(proposals).filter((row) => row.action !== 'moment');

	it('shows a gift bought with its place and value to fill in, and expects its title', () => {
		const [row] = only([change('giftBought', [found('g1', 'Teleskop')])]);
		expect(row).toMatchObject({
			action: 'gift.markBought',
			risk: 'changes',
			ticked: true,
			blockedBy: null,
			expect: 'Teleskop'
		});
		expect(fields(row)).toEqual([
			['title', null, 'Teleskop', null],
			['place', null, '', 'text'],
			['value', null, '', 'text']
		]);
	});

	it('shows a removal as taken off and never ticked, with the title it expects', () => {
		const [row] = only([change('todoRemove', [found('t1', 'Rezept senden', { kind: 'todo' })])]);
		expect(row).toMatchObject({
			action: 'todo.remove',
			risk: 'removes',
			ticked: false,
			expect: 'Rezept senden',
			instead: false
		});
		expect(fields(row)).toEqual([['task', 'Rezept senden', '', null]]);
	});

	it('says from which idea a gift given comes, and keeps its day and occasion to edit', () => {
		const given = proposal('0', {
			kind: 'gift',
			given: true,
			text: 'Teleskop',
			day: '2026-12-24',
			occasion: 'christmas',
			dated: { years: ['2026-12-24', '2025-12-24'], today: '2026-12-25' },
			found: { leo: [found('g1', 'Teleskop')] }
		});
		const [row] = only([given]);
		expect(row).toMatchObject({
			action: 'gift.markGiven',
			expect: 'Teleskop',
			effects: [{ type: 'fromIdea', on: '2026-10-03' }]
		});
		expect(row?.fields.find(({ name }) => name === 'date')?.edit).toMatchObject({
			type: 'day',
			years: ['2026-12-24', '2025-12-24'],
			today: '2026-12-25'
		});
		expect(row?.fields.find(({ name }) => name === 'occasion')).toMatchObject({
			after: 'christmas',
			edit: { type: 'choice' }
		});
	});

	it('offers to add a gift idea or a to-do instead where none was found, and nothing for a removal', () => {
		const [bought, done, removed] = only([
			change('giftBought', []),
			{ ...change('todoDone', []), key: '1' },
			{ ...change('giftRemove', []), key: '2' }
		]);
		expect([bought, done, removed].map((row) => [row?.blockedBy, row?.instead])).toEqual([
			['noRecord', true],
			['noRecord', true],
			['noRecord', false]
		]);
	});

	it('asks which of several, as an open question that blocks the row', () => {
		const two = [found('g1', 'Teleskop'), found('g2', 'Teleskop gross')];
		const [row] = only([change('giftRemove', two)]);
		expect(row?.blockedBy).toBe('choose');
		expect(row?.fields[0]).toMatchObject({ name: 'record', records: two, after: '' });
		expect(openQuestionsOf(only([change('giftRemove', two)]))).toBe(1);
	});

	it('counts a row with no record or somebody else’s note as nothing to save', () => {
		const theirs = found('n1', 'Mag Lakritze', { kind: 'note', mine: false, author: 'Ben' });
		const all = only([change('giftBought', []), { ...change('noteRemove', [theirs]), key: '1' }]);
		expect(all.map((row) => row.blockedBy)).toEqual(['noRecord', 'notMine']);
		expect(countOf(all)).toBe(0);
	});

	it('names each action, as it adds', () => {
		for (const action of [
			'gift.markBought',
			'gift.markGiven',
			'gift.remove',
			'todo.tick',
			'todo.remove',
			'plan.done',
			'plan.remove',
			'note.remove',
			'date.remove'
		] as const)
			expect(titleOf(action, false)).toMatch(/^assistant\.kind\./);
	});

	it('sends the command with the title it expects', () => {
		const items = review([change('giftBought', [found('g1', 'Teleskop')])]);
		expect(setItemsOf(items, previewOf(items, context()), frame())).toMatchObject([
			{ command: { type: 'gift.markBought' }, expect: 'Teleskop' }
		]);
	});
});

describe('keptLabel', () => {
	it('names whose record stayed, and a kept person only once', () => {
		expect(keptLabel({ name: 'Lea', title: 'Bern' })).toBe('Lea: Bern');
		expect(keptLabel({ name: 'Yara Stein', title: 'Yara Stein' })).toBe('Yara Stein');
		expect(keptLabel({ name: null, title: 'Bern' })).toBe('Bern');
	});
});

describe('a person deleted or merged', () => {
	const standing = (notes: number, over: object = {}) => ({
		visibility: 'shared' as const,
		createdAt: 1,
		counts: { ...NO_RECORDS, note: notes },
		...over
	});
	const person = (key: string, kind: Proposal['kind'], over: Partial<Proposal> = {}) =>
		proposal(key, { kind, text: '', ...over });
	const known = (id: string) => ({ status: 'known' as const, id });
	const open = (said: string, candidateIds: string[] = []) => ({
		...{ status: 'open' as const, said },
		candidateIds
	});
	const about = (proposals: Proposal[], over: Partial<SortedOut> = {}) =>
		reviewOf(
			sorted(proposals, {
				records: {
					leo: { ...NOBODY, displayName: 'Leo Muster', firstName: 'Leo' },
					clara: { ...NOBODY, displayName: 'Clara Muster', firstName: 'Clara' }
				},
				standings: { leo: standing(2), clara: standing(5) },
				member: { isAdmin: true, selfId: null },
				...over
			}),
			'text'
		);
	const deletion = person('0', 'personDelete');
	const merging = person('0', 'personMerge', { other: known('clara') });
	const rows = (review: ReturnType<typeof reviewOf>, over: Partial<PreviewContext> = {}) =>
		previewOf(review, context({ locale: 'en', ...over }));
	const ticked = (all: readonly PreviewRow[]) =>
		all.filter((row) => row.ticked && !row.blockedBy).map((row) => row.key);
	const frame = { visibility: 'shared' as const, issuedAt: 1, newId: () => 'id' };
	const typesOf = (review: ReturnType<typeof reviewOf>) =>
		setItemsOf(review, rows(review), frame).map(({ command }) => command.type);

	it('starts unticked, says what is lost and that there is no way back, with no moment beside it', () => {
		const all = rows(about([deletion]));
		expect(all.map((row) => row.action)).toEqual(['person.delete']);
		expect(all[0]).toMatchObject({
			ticked: false,
			blockedBy: null,
			risk: 'removes',
			alone: true,
			instead: true,
			fields: [{ name: 'lost', before: null, after: '2 notes', edit: null }],
			effects: [{ type: 'noWayBack', action: 'delete', personId: 'leo' }]
		});
		expect(aloneIn(all)).toBeNull();
	});

	it('unticks every other row and new person when ticked, and is unticked by any other tick', () => {
		const review = about([
			proposal('gift'),
			person('gone', 'noteRemove', {
				text: 'Cello',
				found: {
					leo: [
						{
							...{ id: 'n1', kind: 'note', title: 'Cello', stage: 'open', notedOn: '2026-01-01' },
							...{ doneOn: null, mine: true, author: null, also: null }
						}
					]
				}
			}),
			proposal('new', { person: open('Yara Stein') }),
			deletion
		]);
		const yara = newPersonId('Yara Stein');
		expect(ticked(rows(review))).toEqual([yara, 'gift', 'new']);
		const all = toggled(toggled(review, 'gone'), '0');
		expect(ticked(rows(all))).toEqual(['0']);
		expect(aloneIn(rows(all))?.key).toBe('0');
		expect(typesOf(all)).toEqual(['contact.remove']);
		expect(savesRowsAlone(rows(all), 0)).toBe(true);
		for (const key of ['gift', 'gone', yara])
			expect(ticked(rows(toggled(all, key)))).toEqual([key]);
		// Its own second tick takes it off and brings nothing back.
		expect(ticked(rows(toggled(all, '0')))).toEqual([]);
	});

	it('leaves only one of two that stand alone ticked', () => {
		const review = about([deletion, person('1', 'personDelete', { person: known('clara') })]);
		expect(ticked(rows(toggled(toggled(review, '0'), '1')))).toEqual(['1']);
	});

	it('leaves an archive a text asks for unticked beside what it adds, until the member ticks it', () => {
		const review = about([
			proposal('gift'),
			person('put', 'personArchive', { person: known('clara') }),
			merging
		]);
		expect(rows(review).map(({ action, ticked: on }) => [action, on])).toEqual([
			['gift.idea', true],
			['person.archive', false],
			['person.merge', false]
		]);
		expect(typesOf(review)).toEqual(['gift.add']);
		const picked = toggled(review, 'put');
		expect(ticked(rows(picked))).toEqual(['gift', 'put']);
		expect(typesOf(picked)).toEqual(['gift.add', 'contact.archive']);
		expect(ticked(rows(toggled(picked, 'put')))).toEqual(['gift']);
	});

	it('saves nothing of an archive alone before its tick, nor again once found changed', () => {
		const review = about([person('0', 'personArchive')]);
		expect(rows(review).map(({ action, ticked: on }) => [action, on])).toEqual([
			['person.archive', false],
			['moment', false]
		]);
		const picked = toggled(review, '0');
		expect(ticked(rows(picked))).toEqual(['0']);
		const after = (current: string | null) =>
			rows(unwritten(picked, { stale: [{ key: '0', current }], refused: null }));
		expect(ticked(after(null))).toEqual([]);
		expect(after(null)[0]).toMatchObject({ changed: true, blockedBy: null });
		expect(after(ARCHIVED)[0]).toMatchObject({ changed: true, blockedBy: 'onRecord' });
	});

	it('keeps an archive chosen instead of a delete ticked while another row is left out', () => {
		const archiving = addedInstead(about([proposal('gift'), deletion]), '0');
		expect(ticked(rows(toggled(archiving, 'gift')))).toEqual(['0']);
		expect(ticked(rows(toggled(archiving, '0')))).toEqual(['gift', 'moment']);
	});

	it('becomes a ticked archive with its moment when the member would rather', () => {
		const deleting = toggled(about([deletion]), '0');
		const all = rows(addedInstead(deleting, '0'));
		expect(all.map(({ action, ticked: on }) => [action, on])).toEqual([
			['person.archive', true],
			['moment', false]
		]);
		expect(all[0]?.effects).toEqual([{ type: 'archives' }]);
		const stale = unwritten(deleting, {
			stale: [{ key: '0', current: countsValue(standing(3).counts) }],
			refused: null
		});
		expect(ticked(rows(addedInstead(stale, '0')))).toEqual(['0']);
		expect(typesOf(addedInstead(stale, '0'))).toEqual(['contact.archive']);
	});

	it('shows the new counts, unticked, once a save found them changed', () => {
		const review = unwritten(toggled(about([deletion]), '0'), {
			stale: [{ key: '0', current: countsValue(standing(3).counts) }],
			refused: null
		});
		expect(rows(review)[0]).toMatchObject({
			ticked: false,
			changed: true,
			fields: [{ name: 'lost', after: '3 notes' }]
		});
		const [item] = setItemsOf(toggled(review, '0'), rows(toggled(review, '0')), frame);
		expect(item?.command.payload).toEqual({ contactId: 'leo', counts: standing(3).counts });
	});

	it('of a merge shows the new counts of the one who goes', () => {
		const review = unwritten(toggled(about([merging]), '0'), {
			stale: [{ key: '0', current: countsValue(standing(3).counts) }],
			refused: null
		});
		expect(rows(review)[0]?.fields.find((one) => one.name === 'joined')?.after).toBe('3 notes');
	});

	it('merges into the one with more records, and the other way round after a swap, ticked anew', () => {
		const review = about([merging]);
		const names = (one: typeof review) =>
			rows(one)[0]?.fields.map(({ name, after }) => [name, after]);
		expect(names(review)).toEqual([
			['stays', 'Clara Muster'],
			['goes', 'Leo Muster'],
			['joined', '2 notes']
		]);
		const round = swapped(toggled(review, '0'), fieldKey('0', 'stays'), 'leo');
		expect(names(round)).toEqual([
			['stays', 'Leo Muster'],
			['goes', 'Clara Muster'],
			['joined', '5 notes']
		]);
		expect(ticked(rows(round))).toEqual([]);
		expect(wordsOf(rows(round)[0]!)).toBe('Clara Muster');
		expect(mergeNamesOf(rows(review)[0]!)).toEqual({ goes: 'Leo Muster', stays: 'Clara Muster' });
		expect(mergeNamesOf(rows(round)[0]!)).toEqual({ goes: 'Clara Muster', stays: 'Leo Muster' });
		expect(mergeNamesOf(rows(about([deletion]))[0]!)).toBeNull();
		expect(rows(review)[0]?.merge).toEqual({
			keepId: 'clara',
			mergedId: 'leo',
			reveal: null,
			confirmed: false
		});
	});

	it('asks in the row before a merge shows a private person’s records', () => {
		const review = about([merging], {
			standings: { leo: standing(1, { visibility: 'private' }), clara: standing(5) }
		});
		const [row] = rows(review);
		expect([row?.blockedBy, row?.refusal]).toEqual([
			'revealsPrivate',
			expect.stringContaining('Leo Muster')
		]);
		const reveal = row?.merge?.reveal ?? '';
		const confirmed = toggled(chosenAs(review, fieldKey('0', 'reveal'), reveal), '0');
		expect(rows(confirmed)[0]).toMatchObject({ blockedBy: null, ticked: true });
		expect(typesOf(confirmed)).toEqual(['contact.merge']);
	});

	it('waits for whom nobody on record is, and offers to add no one', () => {
		const review = about([person('0', 'personMerge', { other: open('Yara Stein') })]);
		const all = rows(review);
		expect(all.map((row) => row.action)).toEqual(['person.merge']);
		expect(all[0]?.blockedBy).toBe('other');
		expect(all[0]?.fields).toMatchObject([
			{ name: 'with', after: 'Yara Stein', edit: { type: 'person', recordedOnly: true } }
		]);
		const deleting = rows(about([person('0', 'personDelete', { person: open('Yara Stein') })]));
		expect(deleting.map(({ action, blockedBy, instead }) => [action, blockedBy, instead])).toEqual([
			['person.delete', 'person', false]
		]);
	});

	it('is nobody’s to tick but an admin’s, who still may not delete themselves', () => {
		const blocked = (isAdmin: boolean, selfId: string | null) =>
			rows(about([deletion], { member: { isAdmin, selfId } }))[0]?.blockedBy;
		expect([blocked(false, null), blocked(true, 'leo')]).toEqual(['notAdmin', 'ownPerson']);
		// An answer that says nothing of the member lets nobody delete.
		const { member: _member, ...silent } = about([deletion]).sorted;
		expect(rows(reviewOf(silent, ''))[0]?.blockedBy).toBe('notAdmin');
	});

	it('waits while photos are attached, whose moment is kept instead', () => {
		const all = rows(toggled(about([deletion]), '0'), { photos: 1, anchorId: 'leo' });
		expect(all.map(({ action, blockedBy }) => [action, blockedBy])).toEqual([
			['moment', null],
			['person.delete', 'photos']
		]);
		expect(ticked(all)).toEqual(['moment']);
	});

	it('says nothing is lost of somebody with nothing on record', () => {
		const review = about([deletion], { standings: { leo: standing(0) } });
		expect(rows(review)[0]?.fields[0]?.after).toBe('nothing on record');
	});
});
