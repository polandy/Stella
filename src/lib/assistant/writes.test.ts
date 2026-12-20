import { describe, expect, it } from 'bun:test';
import { ARGUMENTS_NOT_FITTING, WRITE_TOOLS } from './tools';
import { GIVEN_LATER_THAN_TODAY, writeCommandOf, type WriteFrame } from './writes';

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

	it('refuses a gift given later than today rather than keep it as a wish', () => {
		const later = { personId: 'c1', title: 'Kite', given: true, day: '2026-12-24', occasion: null };
		expect(write('add_gift', later)).toEqual({ error: GIVEN_LATER_THAN_TODAY });
		expect(
			write('mark_gift_given', { personId: 'c1', giftId: 'g1', day: '2026-12-24', occasion: null })
		).toEqual({ error: GIVEN_LATER_THAN_TODAY });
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
