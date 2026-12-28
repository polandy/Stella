import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { Command, CommandType } from '../../../commands/commands';
import { inEnglish } from '../../../i18n/phrase';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { dispatchCommand } from '../commands/dispatch';
import { seedMemberSurprise } from '../../testing/member-surprise';
import { changeSetCommands, changeSetDb } from '../testing/change-set-db';
import { undoChangeSet } from './change-sets';

// A gift idea, a to-do and an outing added by hand are each a change set of one (docs/dev/02 §2.23).

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const other = { ...actor, userId: 'u2' };

let world: ReturnType<typeof changeSetDb>;
beforeEach(() => {
	world = changeSetDb(createServices);
});

async function send(command: Command) {
	const outcome = await dispatchCommand(world.commandDeps, actor, command);
	if (outcome.status !== 'applied') throw new Error(outcome.status);
	return outcome.result as { changeSetId?: string };
}
const sets = () => world.db.select().from(schema.changeSet).all();

const cases = [
	{
		what: 'a gift idea',
		type: 'gift.add' satisfies CommandType,
		command: () => changeSetCommands.gift(),
		rows: () => world.db.select().from(schema.gift).all()
	},
	{
		what: 'a to-do',
		type: 'todo.add' satisfies CommandType,
		command: () => changeSetCommands.todo(),
		rows: () => world.db.select().from(schema.todo).all()
	},
	{
		what: 'an outing',
		type: 'plan.add' satisfies CommandType,
		command: () => changeSetCommands.plan(),
		rows: () => world.db.select().from(schema.activityIdea).all()
	}
];

describe.each(cases)('$what added by hand', ({ type, command, rows }) => {
	it('is a set of one and its undo removes it', async () => {
		const { changeSetId } = await send(command());
		expect(sets()).toMatchObject([{ id: changeSetId, memberId: 'u1', undoneAt: null }]);
		expect(JSON.parse(String(sets()[0]!.inverse))).toMatchObject([{ type, contactId: 'lea' }]);
		expect(rows()).toHaveLength(1);

		const outcome = await undoChangeSet(world.deps, actor, { id: changeSetId! });
		expect(outcome).toEqual({ status: 'undone', kept: [] });
		expect(rows()).toHaveLength(0);
	});

	it('another member cannot undo it', async () => {
		const { changeSetId } = await send(command());
		expect(changeSetId).toBeString();

		const outcome = await undoChangeSet(world.deps, other, { id: changeSetId! });
		if (outcome.status !== 'refused') throw new Error('The undo was not refused');
		expect(inEnglish(outcome.reason)).toBe('This can no longer be undone');
		expect(rows()).toHaveLength(1);
	});
});

it('an idea that joined a surprise since stays, so that its undo gives nothing away', async () => {
	const ben = { id: 'ben', householdId: 'h1', createdBy: 'u1', displayName: 'Ben' };
	world.db.insert(schema.contact).values(ben).run();
	const { changeSetId } = await send(changeSetCommands.gift());
	seedMemberSurprise(world.db, { householdId: 'h1', createdBy: 'u1' }, ['lea', 'ben']);
	const { gift } = schema;
	world.db.delete(gift).where(eq(gift.id, 'gift-lea')).run();
	world.db.update(gift).set({ groupId: 'surprise' }).where(eq(gift.title, 'Fondue set')).run();

	const outcome = await undoChangeSet(world.deps, actor, { id: changeSetId! });
	expect(outcome).toMatchObject({ status: 'undone', kept: [{ index: 0, type: 'gift.add' }] });
	expect(world.db.select().from(gift).all()).toHaveLength(2);
});

it('a gift noted as given already is no set', async () => {
	const command = changeSetCommands.gift('Fondue set', '2026-12-01');
	const result = await send(command);
	expect(result.changeSetId).toBeUndefined();
	expect(sets()).toHaveLength(0);
});
