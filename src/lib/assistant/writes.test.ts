import { describe, expect, it } from 'bun:test';
import { CHANGE_TOOLS } from './tools';
import { CHANGE_ACTIONS, MAX_PROPOSED_CHANGES, readChanges, readItem } from './writes';

const frame = { today: '2026-12-20' };
const NOTE = { key: 'a', action: 'note_add', personId: 'c1', text: 'Allergic to nuts' } as const;
const note = (more: Record<string, unknown> = {}) => ({ ...NOTE, ...more });
const refusal = (raw: unknown) => {
	const read = readChanges(raw);
	return 'error' in read ? read.error : null;
};

describe('readChanges', () => {
	it('reads a change, shared unless said, its text trimmed', () => {
		expect(readChanges([note({ text: ' Allergic to nuts ' })])).toEqual({
			changes: [{ ...NOTE, visibility: 'shared' }]
		});
		expect(readChanges([note({ visibility: 'private' })])).toEqual({
			changes: [{ ...NOTE, visibility: 'private' }]
		});
	});

	it('takes a code and a description on a stock add, each optional', () => {
		const add = { key: 'a', action: 'stock_add', text: 'Kite' } as const;
		const read = readChanges([{ ...add, ean: ' 4002051741938 ', description: ' Red. ' }]);
		expect(read).toEqual({
			changes: [{ ...add, ean: '4002051741938', description: 'Red.', visibility: 'shared' }]
		});
		expect(refusal([add])).toBeNull();
	});

	it('refuses the whole proposal for a field the action does not take, naming the change', () => {
		expect(refusal([note({ key: 'ok' }), note({ key: 'b', day: '2026-12-01' })])).toBe(
			'Change b does not fit: day: Invalid key: Expected never but received "day".'
		);
	});

	it('refuses an unknown action, a missing field and a value that does not fit', () => {
		expect(refusal([note({ action: 'person_delete' })])).toStartWith('Change a does not fit:');
		expect(refusal([{ key: 'a', action: 'note_add', personId: 'c1' }])).toStartWith(
			'Change a does not fit: text:'
		);
		expect(
			refusal([{ key: 't', action: 'todo_add', personId: 'c1', text: 'Call', day: '2026-02-30' }])
		).toStartWith('Change t does not fit: day:');
		expect(
			refusal([
				{ key: 'r', action: 'relation_set', personId: 'c1', otherId: 'c2', relation: 'boss' }
			])
		).toStartWith('Change r does not fit: relation:');
	});

	it('names a change without a key by its place', () => {
		expect(refusal([note(), { action: 'note_add', personId: 'c1', text: 'x' }])).toStartWith(
			'Change #2 does not fit: key:'
		);
	});

	it('refuses an empty list, more than 30 changes and a key used twice', () => {
		expect(refusal([])).toBe('changes must be a list of 1 to 30 changes.');
		expect(refusal('note')).toBe('changes must be a list of 1 to 30 changes.');
		const many = (count: number) => Array.from({ length: count }, (_, i) => note({ key: `k${i}` }));
		expect(readChanges(many(MAX_PROPOSED_CHANGES))).toHaveProperty('changes');
		expect(refusal(many(MAX_PROPOSED_CHANGES + 1))).toBe(
			'At most 30 changes go into one proposal.'
		);
		expect(refusal([note(), note()])).toBe('Change a: the key is used twice.');
	});

	it.each([
		[
			'a birthday without day or age',
			{ action: 'birthday_set', personId: 'c1' },
			'needs day or age'
		],
		[
			'a gift given with both text and recordId',
			{ action: 'gift_given', personId: 'c1', text: 'Book', recordId: 'g1' },
			'needs text or recordId'
		],
		[
			'a gift given on an idea with a giver',
			{ action: 'gift_given', personId: 'c1', recordId: 'g1', otherId: 'c2' },
			'otherId and coGiverIds go with text'
		],
		[
			'an outing on a day and in a month',
			{ action: 'outing_add', personId: 'c1', text: 'Zoo', day: '2027-01-02', month: '2027-01' },
			'day or month'
		],
		[
			'a custom date without text',
			{ action: 'yearly_date_add', personId: 'c1', dateKind: 'custom', day: '--06-12' },
			'a custom date needs text'
		],
		['a rename of nothing', { action: 'rename', personId: 'c1' }, 'names no part of the name'],
		[
			'a job with a text',
			{ action: 'contact_set', personId: 'c1', kind: 'job', text: 'Baker' },
			'a job takes title and company'
		],
		[
			'a job with neither title nor company',
			{ action: 'contact_set', personId: 'c1', kind: 'job' },
			'needs title or company'
		],
		[
			'a phone with a title',
			{ action: 'contact_set', personId: 'c1', kind: 'phone', text: '1', title: 'x' },
			'title and company are a job’s'
		],
		[
			'a phone without text',
			{ action: 'contact_set', personId: 'c1', kind: 'phone' },
			'needs text'
		],
		[
			'a scope on a new address',
			{
				action: 'contact_set',
				personId: 'c1',
				kind: 'address',
				text: 'Seeweg 9',
				scope: 'everyone'
			},
			'scope is for a shared home’s address'
		],
		[
			'a removal of nothing named',
			{ action: 'contact_remove', personId: 'c1' },
			'needs recordId or kind job'
		],
		['a new person without a name', { action: 'person_add', newKey: 'k' }, 'needs a name']
	])('refuses %s', (_, change, why) => {
		expect(refusal([{ key: 'x', ...change }])).toBe(`Change x does not fit: ${why}.`);
	});

	it('takes a yearly day with or without its year, and refuses one that is no day', () => {
		const date = (day: string) => [
			{ key: 'd', action: 'yearly_date_add', personId: 'c1', dateKind: 'anniversary', day }
		];
		expect(readChanges(date('--06-12'))).toHaveProperty('changes');
		expect(readChanges(date('2001-06-12'))).toHaveProperty('changes');
		expect(refusal(date('June 12'))).toStartWith('Change d does not fit: day:');
	});

	it('the tool schema lists every action with exactly its fields, the optional ones not required', () => {
		const [propose] = CHANGE_TOOLS;
		const variants = propose.parameters.properties.changes.items.oneOf;
		expect(variants.map((one) => one.properties.action.const)).toEqual(CHANGE_ACTIONS);
		const note = variants.find((one) => one.properties.action.const === 'todo_add');
		expect(note?.required).toEqual(['key', 'action', 'personId', 'text']);
		expect(Object.keys(note?.properties ?? {})).toEqual([
			'key',
			'action',
			'visibility',
			'personId',
			'text',
			'day'
		]);
	});
});

/** What an item sets beside its kind and text; everything else is empty. */
const EMPTY = {
	day: null,
	month: null,
	when: null,
	dateKind: null,
	given: false,
	occasion: null,
	age: null,
	birthYear: null
};

describe('readItem', () => {
	const item = (raw: Record<string, unknown>) => readItem({ text: 'x', ...raw }, frame.today);

	it('reads each kind with the fields it keeps', () => {
		expect(item({ kind: 'gift', text: ' Fondue-Set ', day: '2027-01-01' })).toEqual({
			...EMPTY,
			kind: 'gift',
			text: 'Fondue-Set'
		});
		expect(item({ kind: 'note' })).toEqual({ ...EMPTY, kind: 'note', text: 'x' });
		expect(item({ kind: 'todo', day: '2026-12-04' })).toEqual({
			...EMPTY,
			kind: 'todo',
			text: 'x',
			day: '2026-12-04'
		});
		expect(item({ kind: 'plan', month: '2027-03' })).toEqual({
			...EMPTY,
			kind: 'plan',
			text: 'x',
			month: '2027-03'
		});
	});

	it('reads a title over several lines as one line', () => {
		expect(item({ kind: 'note', text: ' Zieht \r\n\n nach Bern\n' })?.text).toBe('Zieht nach Bern');
	});

	it('refuses an unknown kind, something that is no item, and an empty text', () => {
		expect(item({ kind: 'relationship' })).toBeNull();
		expect(item({ kind: 'gift', text: '   ' })).toBeNull();
		expect(readItem('just a string', frame.today)).toBeNull();
	});

	it('drops a date without a real day, takes one without its dashes, and calls one without a kind custom', () => {
		const date = (day: string | null) => item({ kind: 'date', day });
		expect([null, '2026-02-30', '14.06.', '02-30'].map(date)).toEqual([null, null, null, null]);
		expect(date('--02-29')).toMatchObject({ day: '--02-29', dateKind: 'custom' });
		expect(date('06-14')?.day).toBe('--06-14');
		expect(item({ kind: 'date', day: '2026-06-14', dateKind: 'anniversary' })?.dateKind).toBe(
			'anniversary'
		);
	});

	it('keeps a to-do whose day is no day, without the day', () => {
		expect(item({ kind: 'todo', day: 'next Friday' })?.day).toBeNull();
		expect(item({ kind: 'todo', day: '--05-01' })?.day).toBeNull();
	});

	it('keeps an outing’s day over its month, and drops a month that is no month', () => {
		expect(item({ kind: 'plan', day: '2027-03-06', month: '2027-03' })).toMatchObject({
			day: '2027-03-06',
			month: null
		});
		expect(item({ kind: 'plan', month: '2027-13' })?.month).toBeNull();
	});

	it('reads a given gift on its day, a coming one too, and today without a readable one', () => {
		const given = (raw: Record<string, unknown>) => item({ kind: 'gift', given: true, ...raw });
		expect(given({ day: '2026-12-24', occasion: 'christmas' })).toMatchObject({
			given: true,
			day: '2026-12-24',
			occasion: 'christmas'
		});
		expect(given({ day: '2026-02-30', occasion: 'Einweihung' })).toMatchObject({
			day: frame.today,
			occasion: null
		});
		expect(given({ when: ' zu Weihnachten ' })).toMatchObject({
			when: 'zu Weihnachten',
			occasion: 'christmas'
		});
	});

	it('gives a wish and any other kind no day of giving and no occasion', () => {
		const told = { day: '2026-12-01', occasion: 'birthday', when: 'gestern' };
		expect(item({ kind: 'gift', given: false, ...told })).toEqual({
			...EMPTY,
			kind: 'gift',
			text: 'x'
		});
		expect(item({ kind: 'note', given: true, ...told })).toEqual({
			...EMPTY,
			kind: 'note',
			text: 'x'
		});
	});
});

/** Only the fields a person fact sets, the rest checked by the full-object tests above. */
const factOf = (raw: Record<string, unknown>, today = frame.today) => {
	const fact = readItem({ text: 'x', ...raw }, today);
	return fact
		? { kind: fact.kind, text: fact.text, day: fact.day, age: fact.age, birthYear: fact.birthYear }
		: null;
};

describe('readItem — person facts', () => {
	it('dates a yearless birthday by the age: already had it this year, so this year less the age', () => {
		expect(factOf({ kind: 'birthday', text: '', day: '--10-17', age: 5 })).toEqual({
			kind: 'birthday',
			text: '',
			day: '2021-10-17',
			age: 5,
			birthYear: null
		});
	});

	it('dates a birthday still to come this year one year earlier', () => {
		expect(factOf({ kind: 'birthday', day: '--10-17', age: 5 }, '2026-10-16')?.day).toBe(
			'2020-10-17'
		);
	});

	it('counts a birthday on today as had', () => {
		expect(factOf({ kind: 'birthday', day: '--10-17', age: 5 }, '2026-10-17')?.day).toBe(
			'2021-10-17'
		);
	});

	it('reads the year edges: 31 December on New Year’s Eve has passed, on 1 January it is still to come', () => {
		expect(factOf({ kind: 'birthday', day: '--12-31', age: 5 }, '2026-12-31')?.day).toBe(
			'2021-12-31'
		);
		expect(factOf({ kind: 'birthday', day: '--12-31', age: 5 }, '2027-01-01')?.day).toBe(
			'2021-12-31'
		);
		expect(factOf({ kind: 'birthday', day: '--01-01', age: 5 }, '2027-01-01')?.day).toBe(
			'2022-01-01'
		);
		expect(factOf({ kind: 'birthday', day: '--01-01', age: 5 }, '2026-12-31')?.day).toBe(
			'2021-01-01'
		);
	});

	it('keeps 29 February yearless when the age lands on a common year', () => {
		expect(factOf({ kind: 'birthday', day: '--02-29', age: 5 }, '2026-03-01')?.day).toBe('--02-29');
		expect(factOf({ kind: 'birthday', day: '--02-29', age: 6 }, '2026-03-01')?.day).toBe(
			'2020-02-29'
		);
	});

	it('lets a full birth date win over the age', () => {
		expect(factOf({ kind: 'birthday', day: '2019-10-17', age: 5 })?.day).toBe('2019-10-17');
	});

	it('drops the year of a birth date later than today', () => {
		expect(factOf({ kind: 'birthday', day: '2027-10-17', age: null })?.day).toBe('--10-17');
	});

	it('estimates the birth year from an age alone', () => {
		expect(factOf({ kind: 'birthday', day: null, age: 5 })).toEqual({
			kind: 'birthday',
			text: '',
			day: null,
			age: 5,
			birthYear: '2021'
		});
	});

	it('ignores an age that is no whole age and drops a birthday left with nothing', () => {
		expect(factOf({ kind: 'birthday', day: '--10-17', age: 5.5 })?.day).toBe('--10-17');
		expect(factOf({ kind: 'birthday', day: '--10-17', age: 151 })?.age).toBeNull();
		expect(factOf({ kind: 'birthday', day: null, age: -1 })).toBeNull();
		expect(factOf({ kind: 'birthday', day: '--02-30', age: null })).toBeNull();
	});

	it('reads a date the model calls a birthday as a birthday', () => {
		expect(
			factOf({ kind: 'date', text: 'Geburtstag', day: '--10-17', dateKind: 'birthday' })?.kind
		).toBe('birthday');
	});

	it('dates a school stage by the school year it is said in', () => {
		expect(factOf({ kind: 'school', text: ' 1. Kindergartenjahr ' })?.text).toBe(
			'1. Kindergartenjahr (2026/27)'
		);
		expect(factOf({ kind: 'school', text: '2. Klasse' }, '2027-07-31')?.text).toBe(
			'2. Klasse (2026/27)'
		);
		expect(factOf({ kind: 'school', text: '2. Klasse' }, '2027-08-01')?.text).toBe(
			'2. Klasse (2027/28)'
		);
	});

	it('drops a school stage without words, and any other kind without text', () => {
		expect(factOf({ kind: 'school', text: ' ' })).toBeNull();
		expect(factOf({ kind: 'note', text: '' })).toBeNull();
	});
});
