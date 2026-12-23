import { beforeEach, describe, expect, it } from 'bun:test';
import type { Command, CommandPayloads, CommandType } from '../../../commands/commands';
import { createServices } from '../../services/app-services';
import { changeSetCommands as add, changeSetDb, commandWith } from '../testing/change-set-db';
import { currentValue } from './expectations';

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };

let world: ReturnType<typeof changeSetDb>;
beforeEach(() => {
	world = changeSetDb(createServices);
});

const read = async (command: Command) =>
	(await currentValue(world.deps.reads, { id: 'u1', householdId: 'h1' }, command))?.current;
/** Stored through the real handler, so the read meets what is really on record. */
const store = <T extends CommandType>(
	command: { type: T; payload: CommandPayloads[T] },
	by = actor
) => world.deps.handlers[command.type](by, command.payload);
const { note, gift, todo, date, birthday, plan, birthYear, school } = add;

const MENTION = 'With @{contact:lea}';
/** The command, the value it then reads, another command and what that one reads. */
const CASES: [string, Command, string, Command, string | null][] = [
	['note.add', note('Plays the cello'), 'Plays the cello', note('Plays the piano'), null],
	['note.add, other case', note('Cello'), 'Cello', note(' cello '), 'Cello'],
	['note.add, typed mention', note('With @Lea'), MENTION, note(MENTION), MENTION],
	['gift.add of an idea', gift('Fondue set'), 'Fondue set', gift('Raclette set'), null],
	['gift.add given', gift('Book', '2026-12-24'), 'Book', gift('Book', '2025-12-24'), null],
	['gift.add of the idea now given', gift('Book'), 'Book', gift('Book', '2026-12-24'), null],
	['todo.add', todo('Send the recipe'), 'Send the recipe', todo('Call Lea'), null],
	['plan.add', plan('Go to the zoo'), 'Go to the zoo', plan('Go skiing'), null],
	['date.add', date('--06-12'), '--06-12', date('--07-01'), '--06-12'],
	['date.add, other label', date('--06-12'), '--06-12', date('--06-12', 'Start'), null],
	['birthday', birthday('2019-03-04'), '2019-03-04', birthday('--05-06'), '2019-03-04'],
	['contact.birthEstimate', birthYear('2019'), '2019', birthYear('2018'), '2019'],
	['field.add', school('2. Klasse'), '2. Klasse', school('3. Klasse'), '2. Klasse']
];

describe('currentValue', () => {
	it.each(CASES)('%s: nothing, the same, another', async (_name, command, value, other, there) => {
		expect(await read(command)).toBeNull();
		await store(command);
		expect(await read(command)).toBe(value);
		expect(await read(other)).toBe(there);
	});

	it('leaves out a to-do ticked and an outing done', async () => {
		const { todoId } = await store(todo('Call Lea'));
		const { planId } = await store(plan('Go skiing'));
		await store(commandWith('todo.tick', { contactId: 'lea', todoId }));
		await store(commandWith('plan.done', { contactId: 'lea', planId }));
		expect([await read(todo('Call Lea')), await read(plan('Go skiing'))]).toEqual([null, null]);
	});

	it('an estimated birth year is replaced by a full day only, and hidden by any birthday', async () => {
		await store(birthYear('2019'));
		expect(await read(birthday('2019-03-04'))).toBe('2019');
		expect(await read(birthday('--03-04'))).toBeNull();
		await store(birthday('--03-04'));
		expect(await read(birthYear('2018'))).toBe('--03-04');
	});

	it('reads as the member: a private note of somebody else is not told', async () => {
		const { type, payload } = note('Plays the cello');
		const secret = { ...payload, visibility: 'private' as const };
		await store({ type, payload: secret }, { ...actor, userId: 'u2' });
		expect(await read(note('Plays the cello'))).toBeNull();
	});

	it('has none for a contact field other than the school, nor for any other command', async () => {
		const phone = { contactId: 'lea', kind: 'phone' as const, label: null, value: '079' };
		expect(await read(commandWith('field.add', phone))).toBeUndefined();
		const todoRef = { contactId: 'lea', todoId: 't1' };
		expect(await read(commandWith('todo.remove', todoRef))).toBeUndefined();
	});
});
