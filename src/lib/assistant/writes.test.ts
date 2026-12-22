import { describe, expect, it } from 'bun:test';
import { ARGUMENTS_NOT_FITTING, WRITE_TOOLS } from './tools';
import { readItem, writeCommandOf, type WriteFrame } from './writes';

const frame: WriteFrame = { id: 'CMD', issuedAt: 7, today: '2026-12-20' };
const write = (name: string, args: unknown) => writeCommandOf({ name, arguments: args }, frame);
const envelope = { id: 'CMD', issuedAt: 7 };

describe('writeCommandOf', () => {
	it('captures a moment in the person’s journal, today when no day is given', () => {
		expect(write('add_moment', { personId: 'c1', text: ' Zoo with Lea ', day: null })).toEqual({
			personId: 'c1',
			command: {
				...envelope,
				type: 'moment.capture',
				payload: {
					body: 'Zoo with Lea',
					entryDate: '2026-12-20',
					visibility: 'shared',
					newPeople: [],
					anchorId: 'c1'
				}
			}
		});
		expect(write('add_moment', { personId: 'c1', text: 'Zoo', day: '2026-12-01' })).toMatchObject({
			command: { payload: { entryDate: '2026-12-01' } }
		});
	});

	it('adds a note, shared, as a ticked proposal would', () => {
		expect(write('add_note', { personId: 'c1', text: 'Allergic to nuts' })).toEqual({
			personId: 'c1',
			command: {
				...envelope,
				type: 'note.add',
				payload: {
					contactId: 'c1',
					body: 'Allergic to nuts',
					visibility: 'shared',
					isPinned: false
				}
			}
		});
	});

	it('adds a gift idea, or a gift given on its day for its occasion', () => {
		expect(
			write('add_gift', {
				personId: 'c1',
				title: 'Fondue set',
				given: false,
				day: null,
				occasion: null
			})
		).toMatchObject({
			command: {
				type: 'gift.add',
				payload: { contactId: 'c1', state: 'idea', title: 'Fondue set', givenOn: null }
			}
		});
		expect(
			write('add_gift', {
				personId: 'c1',
				title: 'Kite',
				given: true,
				day: '2026-12-02',
				occasion: 'birthday'
			})
		).toMatchObject({
			command: {
				type: 'gift.add',
				payload: {
					state: 'given',
					givenOn: '2026-12-02',
					occasion: 'birthday',
					visibility: 'shared'
				}
			}
		});
		expect(
			write('add_gift', { personId: 'c1', title: 'Kite', given: true, day: null, occasion: null })
		).toMatchObject({ command: { payload: { state: 'given', givenOn: '2026-12-20' } } });
	});

	it('keeps a gift given on a coming day as given, with that day', () => {
		const later = { personId: 'c1', title: 'Kite', given: true, day: '2026-12-24', occasion: null };
		expect(write('add_gift', later)).toMatchObject({
			command: { type: 'gift.add', payload: { state: 'given', givenOn: '2026-12-24' } }
		});
		expect(
			write('mark_gift_given', { personId: 'c1', giftId: 'g1', day: '2026-12-24', occasion: null })
		).toMatchObject({
			command: { type: 'gift.markGiven', payload: { giftId: 'g1', givenOn: '2026-12-24' } }
		});
	});

	it('adds a to-do with its due day, or none', () => {
		expect(write('add_todo', { personId: 'c1', text: 'Call back', day: '2027-01-03' })).toEqual({
			personId: 'c1',
			command: {
				...envelope,
				type: 'todo.add',
				payload: { contactId: 'c1', title: 'Call back', dueOn: '2027-01-03', visibility: 'shared' }
			}
		});
		expect(write('add_todo', { personId: 'c1', text: 'Call back', day: null })).toMatchObject({
			command: { payload: { dueOn: null } }
		});
	});

	it('sets a birthday by its day, or by an age as an estimated year', () => {
		expect(write('set_birthday', { personId: 'c1', day: '2019-03-02', age: null })).toEqual({
			personId: 'c1',
			command: {
				...envelope,
				type: 'date.add',
				payload: {
					contactId: 'c1',
					kind: 'birthday',
					label: null,
					date: '2019-03-02',
					recursYearly: true,
					remind: true
				}
			}
		});
		expect(write('set_birthday', { personId: 'c1', day: null, age: 7 })).toEqual({
			personId: 'c1',
			command: {
				...envelope,
				type: 'contact.birthEstimate',
				payload: { contactId: 'c1', year: '2019' }
			}
		});
	});

	it('sets the school stage with the school year it holds for', () => {
		expect(write('set_school', { personId: 'c1', text: '2. Klasse' })).toEqual({
			personId: 'c1',
			command: {
				...envelope,
				type: 'field.add',
				payload: { contactId: 'c1', kind: 'school', label: null, value: '2. Klasse (2026/27)' }
			}
		});
	});

	it('marks a gift idea given, today when no day is given', () => {
		expect(
			write('mark_gift_given', { personId: 'c1', giftId: 'g1', day: null, occasion: 'christmas' })
		).toEqual({
			personId: 'c1',
			command: {
				...envelope,
				type: 'gift.markGiven',
				payload: { contactId: 'c1', giftId: 'g1', givenOn: '2026-12-20', occasion: 'christmas' }
			}
		});
	});

	it('reads a nullable argument a client leaves out as null', () => {
		expect(write('add_moment', { personId: 'c1', text: 'Zoo' })).toEqual(
			write('add_moment', { personId: 'c1', text: 'Zoo', day: null })
		);
		expect(write('mark_gift_given', { personId: 'c1', giftId: 'g1' })).toMatchObject({
			command: { payload: { givenOn: '2026-12-20', occasion: null } }
		});
		expect(write('mark_gift_given', { personId: 'c1', giftId: 'g1' })).toEqual(
			write('mark_gift_given', { personId: 'c1', giftId: 'g1', day: null, occasion: null })
		);
	});

	it('adds a yearly date by its kind, its label kept only on a custom one', () => {
		expect(
			write('add_date', {
				personId: 'c1',
				text: 'First day at school',
				day: '2023-08-14',
				dateKind: 'custom'
			})
		).toEqual({
			personId: 'c1',
			command: {
				...envelope,
				type: 'date.add',
				payload: {
					contactId: 'c1',
					kind: 'custom',
					label: 'First day at school',
					date: '2023-08-14',
					recursYearly: true,
					remind: true
				}
			}
		});
		expect(
			write('add_date', { personId: 'c1', text: null, day: '--06-21', dateKind: 'anniversary' })
		).toMatchObject({
			command: { payload: { kind: 'anniversary', label: null, date: '--06-21' } }
		});
	});

	it('refuses a date without a day, a custom one without a label, and a birthday', () => {
		const notFitting = { error: ARGUMENTS_NOT_FITTING };
		const date = { personId: 'c1', text: 'Name day', day: '--06-21', dateKind: 'custom' };
		expect(write('add_date', { ...date, day: null })).toEqual(notFitting);
		expect(write('add_date', { ...date, day: '--02-30' })).toEqual(notFitting);
		expect(write('add_date', { ...date, text: null })).toEqual(notFitting);
		expect(write('add_date', { ...date, text: '  ' })).toEqual(notFitting);
		expect(write('add_date', { ...date, dateKind: 'birthday' })).toEqual(notFitting);
	});

	it('adds an outing for a day, for a month, or for some time', () => {
		expect(
			write('add_plan', { personId: 'c1', text: 'Zoo', day: '2027-01-09', month: null })
		).toEqual({
			personId: 'c1',
			command: {
				...envelope,
				type: 'plan.add',
				payload: {
					contactId: 'c1',
					title: 'Zoo',
					note: null,
					url: null,
					when: { kind: 'on_date', on: '2027-01-09' },
					visibility: 'shared'
				}
			}
		});
		expect(write('add_plan', { personId: 'c1', text: 'Zoo', month: '2027-03' })).toMatchObject({
			command: { payload: { when: { kind: 'in_month', on: '2027-03' } } }
		});
		expect(write('add_plan', { personId: 'c1', text: 'Zoo' })).toMatchObject({
			command: { payload: { when: null } }
		});
		// A day says more than its month.
		expect(
			write('add_plan', { personId: 'c1', text: 'Zoo', day: '2027-01-09', month: '2027-03' })
		).toMatchObject({ command: { payload: { when: { kind: 'on_date', on: '2027-01-09' } } } });
	});

	it('refuses an outing on a day or month that is no such', () => {
		const notFitting = { error: ARGUMENTS_NOT_FITTING };
		expect(write('add_plan', { personId: 'c1', text: 'Zoo', day: '2027-02-30' })).toEqual(
			notFitting
		);
		expect(write('add_plan', { personId: 'c1', text: 'Zoo', month: '2027-13' })).toEqual(
			notFitting
		);
		expect(write('add_plan', { personId: 'c1', text: 'Zoo', month: 'March' })).toEqual(notFitting);
	});

	it('marks a gift idea bought, kept somewhere and worth something, or neither', () => {
		expect(
			write('mark_gift_bought', { personId: 'c1', giftId: 'g1', place: ' Attic ', value: 45 })
		).toEqual({
			personId: 'c1',
			command: {
				...envelope,
				type: 'gift.markBought',
				payload: { contactId: 'c1', giftId: 'g1', bought: true, storedAt: 'Attic', value: 45 }
			}
		});
		// No value said keeps the one the idea has: nothing to send.
		expect(write('mark_gift_bought', { personId: 'c1', giftId: 'g1' })).toEqual({
			personId: 'c1',
			command: {
				...envelope,
				type: 'gift.markBought',
				payload: { contactId: 'c1', giftId: 'g1', bought: true, storedAt: null }
			}
		});
		expect(write('mark_gift_bought', { personId: 'c1', giftId: 'g1', value: 0 })).toMatchObject({
			command: { payload: { value: 0 } }
		});
	});

	it('refuses a value that is no whole number of at most the largest one', () => {
		const notFitting = { error: ARGUMENTS_NOT_FITTING };
		for (const value of [12.5, -3, '45', 1_000_000_000])
			expect(write('mark_gift_bought', { personId: 'c1', giftId: 'g1', value })).toEqual(
				notFitting
			);
	});

	it('files who gives a gift and who gives with them, as a sorted gift files its giver', () => {
		const gift = { personId: 'c1', title: 'Kite', given: false };
		const payloadOf = (args: object) => {
			const made = write('add_gift', { ...gift, ...args });
			if (!made || 'error' in made) throw new Error('no command');
			const { giver, coGivers } = made.command.payload as Record<string, unknown>;
			return { giver, coGivers };
		};
		expect(payloadOf({})).toEqual({ giver: null, coGivers: [] });
		expect(payloadOf({ from: 'c2' })).toEqual({ giver: { contactId: 'c2' }, coGivers: [] });
		expect(payloadOf({ from: 'c2', coGivers: ['c3', 'c4'] })).toEqual({
			giver: { contactId: 'c2' },
			coGivers: [{ contactId: 'c3' }, { contactId: 'c4' }]
		});
		// The member with others is the household giving together with them.
		expect(payloadOf({ from: null, coGivers: ['c3'] })).toEqual({
			giver: { household: true },
			coGivers: [{ contactId: 'c3' }]
		});
		// The recipient, the giver again or a repeat is no one more; the recipient as giver is the member.
		expect(payloadOf({ from: 'c1', coGivers: ['c1', 'c2', 'c2'] })).toEqual({
			giver: { household: true },
			coGivers: [{ contactId: 'c2' }]
		});
		expect(payloadOf({ from: 'c2', coGivers: ['c2', ' c3 '] })).toEqual({
			giver: { contactId: 'c2' },
			coGivers: [{ contactId: 'c3' }]
		});
		expect(payloadOf({ from: 'c1' })).toEqual({ giver: null, coGivers: [] });
	});

	it('files the giver on a given gift too', () => {
		expect(
			write('add_gift', {
				personId: 'c1',
				title: 'Kite',
				given: true,
				day: '2026-12-02',
				occasion: null,
				from: 'c2'
			})
		).toMatchObject({
			command: { payload: { state: 'given', giver: { contactId: 'c2' }, coGivers: [] } }
		});
	});

	it('refuses givers that are no ids', () => {
		const notFitting = { error: ARGUMENTS_NOT_FITTING };
		const gift = { personId: 'c1', title: 'Kite', given: false };
		expect(write('add_gift', { ...gift, from: '' })).toEqual(notFitting);
		expect(write('add_gift', { ...gift, coGivers: 'c2' })).toEqual(notFitting);
		expect(write('add_gift', { ...gift, coGivers: [''] })).toEqual(notFitting);
	});

	it('ticks a to-do', () => {
		expect(write('tick_todo', { personId: 'c1', todoId: 't1' })).toEqual({
			personId: 'c1',
			command: { ...envelope, type: 'todo.tick', payload: { contactId: 'c1', todoId: 't1' } }
		});
	});

	it('answers arguments that do not fit, a day the calendar has not among them', () => {
		const notFitting = { error: ARGUMENTS_NOT_FITTING };
		expect(write('add_note', { personId: 'c1', text: '  ' })).toEqual(notFitting);
		expect(write('add_note', { text: 'x' })).toEqual(notFitting);
		expect(write('add_todo', { personId: 'c1', text: 'x', day: '2027-02-30' })).toEqual(notFitting);
		expect(write('add_moment', { personId: 'c1', text: 'x', day: '20.12.2026' })).toEqual(
			notFitting
		);
		expect(write('set_birthday', { personId: 'c1', day: null, age: null })).toEqual(notFitting);
		expect(write('tick_todo', 'c1')).toEqual(notFitting);
	});

	it('knows every write tool it offers, and no other name', () => {
		const call = (name: string) => writeCommandOf({ name, arguments: {} }, frame);
		for (const tool of WRITE_TOOLS)
			expect(call(tool.name)).toEqual({ error: ARGUMENTS_NOT_FITTING });
		expect(call('person')).toBeUndefined();
		expect(call('propose_note')).toBeUndefined();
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
