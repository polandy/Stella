import { describe, expect, it } from 'bun:test';
import type { Proposal, SortedOut } from './proposals';
import {
	arranged,
	countOf,
	momentDefault,
	openQuestionsOf,
	previewOf,
	savesRowsAlone,
	type PreviewContext,
	type PreviewRow
} from './preview';
import {
	datedAs,
	edited,
	momentToggled,
	occasionAs,
	reviewOf,
	settledAs,
	toggled,
	withoutGiver
} from './review';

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
			yearless: false
		});
		expect(row?.effects).toEqual([{ type: 'given', personId: 'leo' }]);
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
