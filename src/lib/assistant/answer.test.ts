import { describe, expect, it } from 'bun:test';
import { answerOfCalls, readAnswer } from './answer';

const item = (fields: Record<string, unknown>) => ({
	name: 'Anna',
	ref: 'P1',
	text: 'x',
	...fields
});

const TODAY = '2026-12-20';
const read = (raw: unknown, today = TODAY) => readAnswer(raw, today);

describe('readAnswer', () => {
	it('is null for something that is not an answer', () => {
		for (const raw of [null, 'text', 42, []]) expect(read(raw)).toBeNull();
	});

	it('reads an empty answer as nothing to propose', () => {
		expect(read({})).toEqual({ people: [], items: [], unread: 0 });
		expect(read({ people: [], items: [] })).toEqual({ people: [], items: [], unread: 0 });
	});

	it('reads a title over several lines as one line', () => {
		const answer = read({ items: [item({ kind: 'note', text: ' Zieht \r\n\n nach Bern\n' })] });
		expect(answer?.items[0]?.text).toBe('Zieht nach Bern');
	});

	it('reads each kind with the fields it keeps', () => {
		const answer = read({
			people: [{ name: ' Anna ', ref: 'P1' }],
			items: [
				item({ kind: 'gift', text: ' Fondue-Set ', day: '2027-01-01' }),
				item({ kind: 'note', text: 'Zieht im März nach Bern' }),
				item({ kind: 'todo', text: 'Rezept schicken', day: '2026-12-04' }),
				item({ kind: 'date', text: 'Hochzeitstag', day: '--06-14', dateKind: 'anniversary' }),
				item({ kind: 'plan', text: 'Fondue-Abend', month: '2027-03' })
			]
		});
		expect(answer).toEqual({
			people: [{ name: 'Anna', ref: 'P1' }],
			items: [
				{
					kind: 'gift',
					name: 'Anna',
					ref: 'P1',
					text: 'Fondue-Set',
					day: null,
					month: null,
					when: null,
					dateKind: null,
					given: false,
					occasion: null,
					age: null,
					birthYear: null,
					giver: null
				},
				{
					kind: 'note',
					name: 'Anna',
					ref: 'P1',
					text: 'Zieht im März nach Bern',
					day: null,
					month: null,
					when: null,
					dateKind: null,
					given: false,
					occasion: null,
					age: null,
					birthYear: null,
					giver: null
				},
				{
					kind: 'todo',
					name: 'Anna',
					ref: 'P1',
					text: 'Rezept schicken',
					day: '2026-12-04',
					month: null,
					when: null,
					dateKind: null,
					given: false,
					occasion: null,
					age: null,
					birthYear: null,
					giver: null
				},
				{
					kind: 'date',
					name: 'Anna',
					ref: 'P1',
					text: 'Hochzeitstag',
					day: '--06-14',
					month: null,
					when: null,
					dateKind: 'anniversary',
					given: false,
					occasion: null,
					age: null,
					birthYear: null,
					giver: null
				},
				{
					kind: 'plan',
					name: 'Anna',
					ref: 'P1',
					text: 'Fondue-Abend',
					day: null,
					month: '2027-03',
					when: null,
					dateKind: null,
					given: false,
					occasion: null,
					age: null,
					birthYear: null,
					giver: null
				}
			],
			unread: 0
		});
	});

	it('counts an item it cannot read instead of guessing', () => {
		const answer = read({
			items: [
				item({ kind: 'relationship', text: 'sister' }),
				item({ kind: 'gift', text: '   ' }),
				item({ kind: 'gift', name: '', ref: null, text: 'for nobody' }),
				'just a string',
				item({ kind: 'gift', text: 'kept' })
			]
		});
		expect(answer?.items.map((i) => i.text)).toEqual(['kept']);
		expect(answer?.unread).toBe(4);
	});

	it('drops a date without a real day, and calls one without a kind custom', () => {
		const answer = read({
			items: [
				item({ kind: 'date', text: 'a', day: null }),
				item({ kind: 'date', text: 'b', day: '2026-02-30' }),
				item({ kind: 'date', text: 'c', day: '14.06.' }),
				item({ kind: 'date', text: 'd', day: '--02-29' }),
				item({ kind: 'date', text: 'e', day: '2026-06-14', dateKind: null })
			]
		});
		expect(answer?.items.map((i) => [i.text, i.day, i.dateKind])).toEqual([
			['d', '--02-29', 'custom'],
			['e', '2026-06-14', 'custom']
		]);
		expect(answer?.unread).toBe(3);
	});

	it('reads a yearly date written without its leading dashes as yearless, and still drops one that is no day', () => {
		const answer = read({
			items: [
				item({ kind: 'date', text: 'a', day: '06-14', dateKind: 'anniversary' }),
				item({ kind: 'date', text: 'b', day: '02-30' })
			]
		});
		expect(answer?.items.map((i) => [i.text, i.day])).toEqual([['a', '--06-14']]);
		expect(answer?.unread).toBe(1);
	});

	it('keeps a to-do whose day is no day, without the day', () => {
		const answer = read({
			items: [
				item({ kind: 'todo', text: 'a', day: 'next Friday' }),
				item({ kind: 'todo', text: 'b', day: '--05-01' })
			]
		});
		expect(answer?.items.map((i) => i.day)).toEqual([null, null]);
	});

	it('keeps an outing’s day over its month, and drops a month that is no month', () => {
		const answer = read({
			items: [
				item({ kind: 'plan', day: '2027-03-06', month: '2027-03' }),
				item({ kind: 'plan', month: '2027-13' })
			]
		});
		expect(answer?.items.map((i) => [i.day, i.month])).toEqual([
			['2027-03-06', null],
			[null, null]
		]);
	});

	it('reads a gift given on its day, with the occasion the moment names', () => {
		const answer = read(
			{
				items: [
					item({
						kind: 'gift',
						text: 'Buch',
						given: true,
						day: '2026-12-19',
						occasion: 'birthday',
						age: null,
						birthYear: null,
						giver: null
					}),
					item({ kind: 'gift', text: 'Tasse', given: true, day: '2026-12-20', occasion: null })
				]
			},
			TODAY
		);
		expect(answer?.items.map((i) => [i.text, i.given, i.day, i.occasion])).toEqual([
			['Buch', true, '2026-12-19', 'birthday'],
			['Tasse', true, '2026-12-20', null]
		]);
		expect(answer?.unread).toBe(0);
	});

	it('dates a given gift without a readable day today, so the member sees and confirms it', () => {
		const answer = read(
			{
				items: [
					item({ kind: 'gift', text: 'a', given: true, day: null }),
					item({ kind: 'gift', text: 'b', given: true, day: 'heute' }),
					item({ kind: 'gift', text: 'c', given: true, day: '2026-02-30' })
				]
			},
			TODAY
		);
		expect(answer?.items.map((i) => [i.text, i.given, i.day])).toEqual([
			['a', true, TODAY],
			['b', true, TODAY],
			['c', true, TODAY]
		]);
	});

	it('keeps a gift given on a coming day as given, with that day and its occasion', () => {
		const answer = read(
			{ items: [item({ kind: 'gift', given: true, day: '2026-12-24', occasion: 'christmas' })] },
			TODAY
		);
		expect(answer?.items[0]).toMatchObject({
			given: true,
			day: '2026-12-24',
			occasion: 'christmas'
		});
	});

	it('keeps a given gift’s words of time as written, and takes the occasion from them when none is said', () => {
		const answer = read({
			items: [
				item({ kind: 'gift', text: 'a', given: true, when: ' zu Weihnachten ' }),
				item({ kind: 'gift', text: 'b', given: true, when: 'zum Geburtstag', occasion: 'party' }),
				item({
					kind: 'gift',
					text: 'c',
					given: true,
					when: 'zu Weihnachten',
					occasion: 'birthday'
				}),
				item({ kind: 'gift', text: 'd', given: true, when: '  ' }),
				item({ kind: 'gift', text: 'e', given: false, when: 'zu Weihnachten' })
			]
		});
		expect(answer?.items.map((i) => [i.text, i.when, i.occasion])).toEqual([
			['a', 'zu Weihnachten', 'christmas'],
			['b', 'zum Geburtstag', 'birthday'],
			['c', 'zu Weihnachten', 'birthday'],
			['d', null, null],
			['e', null, null]
		]);
	});

	it('keeps two gifts alike but for their words of time apart', () => {
		const book = { kind: 'gift', text: 'Buch', given: true };
		const answer = read({
			items: [
				item({ ...book, when: 'gestern' }),
				item({ ...book, when: 'Gestern' }),
				item({ ...book, when: 'zu Weihnachten' })
			]
		});
		expect(answer?.items.map((i) => i.when)).toEqual(['gestern', 'zu Weihnachten']);
	});

	it('keeps a wish without a day or occasion, and a given gift’s unknown occasion as none', () => {
		const answer = read(
			{
				items: [
					item({ kind: 'gift', text: 'a', given: false, day: '2026-12-01', occasion: 'birthday' }),
					item({ kind: 'gift', text: 'b', given: null, day: '2026-12-01' }),
					item({ kind: 'gift', text: 'c', given: true, day: '2026-12-01', occasion: 'Einweihung' })
				]
			},
			TODAY
		);
		expect(answer?.items.map((i) => [i.text, i.given, i.day, i.occasion])).toEqual([
			['a', false, null, null],
			['b', false, null, null],
			['c', true, '2026-12-01', null]
		]);
	});

	it('never marks another kind given, whatever the model says', () => {
		const answer = read(
			{ items: [item({ kind: 'note', given: true, day: '2026-12-01', occasion: 'birthday' })] },
			TODAY
		);
		expect(answer?.items[0]).toMatchObject({ kind: 'note', given: false, occasion: null });
	});

	it('reads an item the answer repeats once, without counting it unread, but keeps one for someone else', () => {
		const book = { kind: 'gift', text: 'Anissa - Tome 1', given: true, day: TODAY };
		const answer = read(
			{
				items: [
					item(book),
					item({ ...book, text: ' anissa - tome 1 ' }),
					item({ ...book, name: 'Tom', ref: 'P2' }),
					item({ ...book, given: false })
				]
			},
			TODAY
		);
		expect(answer?.items.map((i) => [i.name, i.given])).toEqual([
			['Anna', true],
			['Tom', true],
			['Anna', false]
		]);
		expect(answer?.unread).toBe(0);
	});

	it('leaves out a person named neither by name nor by ref', () => {
		expect(read({ people: [{ name: ' ', ref: null }, { ref: 'P2' }, 7] })?.people).toEqual([
			{ name: '', ref: 'P2' }
		]);
	});
});

/** Only the fields a person fact sets, the rest checked by the full-object tests above. */
const factOf = (raw: Record<string, unknown>, today = TODAY) => {
	const read = readAnswer({ items: [item(raw)] }, today);
	const fact = read?.items[0];
	return fact
		? { kind: fact.kind, text: fact.text, day: fact.day, age: fact.age, birthYear: fact.birthYear }
		: null;
};

describe('readAnswer — person facts', () => {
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
		expect(
			readAnswer({ items: [item({ kind: 'birthday', day: '--02-30', age: null })] }, TODAY)?.unread
		).toBe(1);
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
		const answer = readAnswer(
			{ items: [item({ kind: 'school', text: ' ' }), item({ kind: 'note', text: '' })] },
			TODAY
		);
		expect(answer).toEqual({ people: [], items: [], unread: 2 });
	});
});

describe('answerOfCalls', () => {
	it('reads each propose call as an item of its kind and the people call as the people', () => {
		expect(
			answerOfCalls([
				{ id: 'c1', name: 'moment_people', arguments: { people: [{ name: 'Lio', ref: 'P1' }] } },
				{
					id: 'c2',
					name: 'propose_birthday',
					arguments: { name: 'Lio', ref: 'P1', day: '--10-17', age: 5 }
				},
				{
					id: 'c3',
					name: 'propose_school',
					arguments: { name: 'Lio', ref: 'P1', text: '1. Kindergartenjahr' }
				}
			])
		).toEqual({
			people: [{ name: 'Lio', ref: 'P1' }],
			items: [
				{ name: 'Lio', ref: 'P1', day: '--10-17', age: 5, kind: 'birthday' },
				{ name: 'Lio', ref: 'P1', text: '1. Kindergartenjahr', kind: 'school' }
			]
		});
	});

	it('counts a call to no propose tool, or without an arguments object, as unread', () => {
		const answer = answerOfCalls([
			{ id: 'c1', name: 'delete_everything', arguments: {} },
			{ id: 'c2', name: 'propose_note', arguments: 'Lio moves' },
			{ id: 'c3', name: 'propose_teleport', arguments: { name: 'Lio', ref: null, text: 'x' } }
		]);
		expect(readAnswer(answer, TODAY)).toEqual({ people: [], items: [], unread: 3 });
	});

	it('takes the propose kind from the tool name, never from the arguments', () => {
		const answer = answerOfCalls([
			{
				id: 'c1',
				name: 'propose_note',
				arguments: { name: 'Lio', ref: null, text: 'x', kind: 'gift' }
			}
		]);
		expect(readAnswer(answer, TODAY)?.items.map((i) => i.kind)).toEqual(['note']);
	});
});

describe('readAnswer — a gift’s giver', () => {
	const giverOf = (from: unknown, fields: Record<string, unknown> = {}) =>
		read({ items: [item({ kind: 'gift', given: true, day: TODAY, from, ...fields })] })?.items[0]
			?.giver;

	it('reads who gives a gift, trimmed, its ref kept', () => {
		expect(giverOf({ name: ' Alex Muster ', ref: ' P2 ' })).toEqual({
			name: 'Alex Muster',
			ref: 'P2'
		});
		expect(giverOf({ name: '@AlexMuster', ref: null })).toEqual({ name: '@AlexMuster', ref: null });
	});

	it('keeps a wish’s giver too, the one who means to give it', () => {
		expect(giverOf({ name: 'Alex', ref: 'P2' }, { given: false, day: null })).toEqual({
			name: 'Alex',
			ref: 'P2'
		});
	});

	it('reads no giver when none is named, it does not read, or it is the gift’s own person', () => {
		expect(giverOf(null)).toBeNull();
		expect(giverOf(undefined)).toBeNull();
		expect(giverOf({ name: '', ref: null })).toBeNull();
		expect(giverOf('Alex')).toBeNull();
		expect(giverOf({ name: 42, ref: null })).toBeNull();
		expect(giverOf({ name: 'Someone', ref: 'P1' })).toBeNull();
		expect(giverOf({ name: 'anna', ref: null })).toBeNull();
		expect(giverOf({ name: '@AnnaMuster', ref: null }, { name: 'Anna Muster' })).toBeNull();
	});

	it('names no giver when the model writes the member as one, but keeps a person of that name', () => {
		for (const name of ['ich', 'Wir', ' me ', 'I'])
			expect({ name, giver: giverOf({ name, ref: null }) }).toEqual({ name, giver: null });
		expect(giverOf({ name: 'Me', ref: 'P2' })).toEqual({ name: 'Me', ref: 'P2' });
		expect(giverOf({ name: 'Mia', ref: null })).toEqual({ name: 'Mia', ref: null });
	});

	it('reads a giver on a gift only', () => {
		const note = read({ items: [item({ kind: 'note', from: { name: 'Alex', ref: 'P2' } })] });
		expect(note?.items[0]?.giver).toBeNull();
	});

	it('keeps two gifts alike but for their giver apart', () => {
		const answer = read({
			items: [
				item({ kind: 'gift', from: { name: 'Alex', ref: 'P2' } }),
				item({ kind: 'gift', from: { name: 'Ben', ref: 'P3' } }),
				item({ kind: 'gift', from: { name: 'alex', ref: null } }),
				item({ kind: 'gift', from: null })
			]
		});
		expect(answer?.items.map((gift) => gift.giver)).toEqual([
			{ name: 'Alex', ref: 'P2' },
			{ name: 'Ben', ref: 'P3' },
			null
		]);
	});
});
