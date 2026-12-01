import { describe, expect, it } from 'bun:test';
import { readAnswer } from './answer';

const item = (fields: Record<string, unknown>) => ({
	name: 'Anna',
	ref: 'P1',
	text: 'x',
	...fields
});

describe('readAnswer', () => {
	it('is null for something that is not an answer', () => {
		for (const raw of [null, 'text', 42, []]) expect(readAnswer(raw)).toBeNull();
	});

	it('reads an empty answer as nothing to propose', () => {
		expect(readAnswer({})).toEqual({ people: [], items: [], unread: 0 });
		expect(readAnswer({ people: [], items: [] })).toEqual({ people: [], items: [], unread: 0 });
	});

	it('reads each kind with the fields it keeps', () => {
		const answer = readAnswer({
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
					dateKind: null
				},
				{
					kind: 'note',
					name: 'Anna',
					ref: 'P1',
					text: 'Zieht im März nach Bern',
					day: null,
					month: null,
					dateKind: null
				},
				{
					kind: 'todo',
					name: 'Anna',
					ref: 'P1',
					text: 'Rezept schicken',
					day: '2026-12-04',
					month: null,
					dateKind: null
				},
				{
					kind: 'date',
					name: 'Anna',
					ref: 'P1',
					text: 'Geburtstag',
					day: '--06-14',
					month: null,
					dateKind: 'birthday'
				},
				{
					kind: 'plan',
					name: 'Anna',
					ref: 'P1',
					text: 'Fondue-Abend',
					day: null,
					month: '2027-03',
					dateKind: null
				}
			],
			unread: 0
		});
	});

	it('counts an item it cannot read instead of guessing', () => {
		const answer = readAnswer({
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
		const answer = readAnswer({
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
		const answer = readAnswer({
			items: [
				item({ kind: 'date', text: 'a', day: '06-14', dateKind: 'birthday' }),
				item({ kind: 'date', text: 'b', day: '02-30' })
			]
		});
		expect(answer?.items.map((i) => [i.text, i.day])).toEqual([['a', '--06-14']]);
		expect(answer?.unread).toBe(1);
	});

	it('keeps a to-do whose day is no day, without the day', () => {
		const answer = readAnswer({
			items: [item({ kind: 'todo', day: 'next Friday' }), item({ kind: 'todo', day: '--05-01' })]
		});
		expect(answer?.items.map((i) => i.day)).toEqual([null, null]);
	});

	it('keeps an outing’s day over its month, and drops a month that is no month', () => {
		const answer = readAnswer({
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

	it('leaves out a person named neither by name nor by ref', () => {
		expect(readAnswer({ people: [{ name: ' ', ref: null }, { ref: 'P2' }, 7] })?.people).toEqual([
			{ name: '', ref: 'P2' }
		]);
	});
});
