import { describe, expect, it } from 'bun:test';
import { ARGUMENTS_NOT_FITTING, WRITE_TOOLS } from './tools';
import { writeCommandOf, type WriteFrame } from './writes';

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
