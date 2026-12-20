import { describe, expect, it } from 'bun:test';
import { readAnswer } from './answer';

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

	it('reads each kind with the fields it keeps', () => {
		const answer = read({
			people: [{ name: ' Anna ', ref: 'P1' }],
			items: [
				item({ kind: 'gift', text: ' Fondue-Set ', day: '2027-01-01' }),
				item({ kind: 'note', text: 'Zieht im März nach Bern' }),
				item({ kind: 'todo', text: 'Rezept schicken', day: '2026-12-04' }),
				item({ kind: 'date', text: 'Geburtstag', day: '--06-14', dateKind: 'birthday' }),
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
					dateKind: null,
					given: false,
					occasion: null
				},
				{
					kind: 'note',
					name: 'Anna',
					ref: 'P1',
					text: 'Zieht im März nach Bern',
					day: null,
					month: null,
					dateKind: null,
					given: false,
					occasion: null
				},
				{
					kind: 'todo',
					name: 'Anna',
					ref: 'P1',
					text: 'Rezept schicken',
					day: '2026-12-04',
					month: null,
					dateKind: null,
					given: false,
					occasion: null
				},
				{
					kind: 'date',
					name: 'Anna',
					ref: 'P1',
					text: 'Geburtstag',
					day: '--06-14',
					month: null,
					dateKind: 'birthday',
					given: false,
					occasion: null
				},
				{
					kind: 'plan',
					name: 'Anna',
					ref: 'P1',
					text: 'Fondue-Abend',
					day: null,
					month: '2027-03',
					dateKind: null,
					given: false,
					occasion: null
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
				item({ kind: 'date', text: 'a', day: '06-14', dateKind: 'birthday' }),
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
						occasion: 'birthday'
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

	it('reads a gift dated after today as a wish still to give, without its day or occasion', () => {
		const answer = read(
			{ items: [item({ kind: 'gift', given: true, day: '2026-12-21', occasion: 'christmas' })] },
			TODAY
		);
		expect(answer?.items[0]).toMatchObject({ given: false, day: null, occasion: null });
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
