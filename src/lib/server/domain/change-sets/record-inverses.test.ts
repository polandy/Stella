import { beforeEach, describe, expect, it } from 'bun:test';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { changeSetDb, commandWith } from '../testing/change-set-db';
import { applyChangeSet, undoChangeSet, type ChangeSetItem } from './change-sets';

// What takes back a change to a record that was already there (docs/dev/02 §2.28.5): it comes back with its id, author, times and visibility.

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const { note, noteMention, gift, todo, importantDate, activityIdea, contact } = schema;
const LONG_AGO = Date.UTC(2026, 9, 3, 12);
const times = { createdAt: LONG_AGO, updatedAt: LONG_AGO + 5 };
const onLea = { contactId: 'lea' };

let world: ReturnType<typeof changeSetDb>;
beforeEach(() => {
	world = changeSetDb(createServices);
	world.db
		.insert(contact)
		.values({ id: 'tom', householdId: 'h1', createdBy: 'u1', displayName: 'Tom' })
		.run();
});

const all = {
	note: () => world.db.select().from(note).all(),
	mention: () => world.db.select().from(noteMention).all(),
	gift: () => world.db.select().from(gift).all(),
	todo: () => world.db.select().from(todo).all(),
	plan: () => world.db.select().from(activityIdea).all(),
	date: () => world.db.select().from(importantDate).all()
};
const everything = () => Object.values(all).map((read) => read());

async function apply(...items: ChangeSetItem[]) {
	world.clock.advance(3_600_000);
	expect(await applyChangeSet(world.deps, actor, { id: 'set-1', items })).toEqual({
		status: 'applied',
		changeSetId: 'set-1'
	});
}
function undo() {
	world.clock.advance(3_600_000);
	return undoChangeSet(world.deps, actor, { id: 'set-1' });
}

const idea = {
	id: 'g1',
	...onLea,
	createdBy: 'u1',
	visibility: 'private' as const,
	hiddenFromRecipient: 0,
	state: 'idea' as const,
	title: 'Teleskop',
	whenKind: 'on_date' as const,
	whenOn: '2026-12-24',
	whenCheckedOn: '2026-11-01',
	value: 150,
	...times
};
const todoRow = { id: 't1', ...onLea, createdBy: 'u2', title: 'Rezept senden', ...times };
const planRow = {
	id: 'p1',
	...onLea,
	createdBy: 'u2',
	title: 'Zoo',
	bookedAt: LONG_AGO + 2,
	bookedBy: 'u2',
	...times
};
const noteRow = {
	id: 'n1',
	...onLea,
	createdBy: 'u1',
	visibility: 'private' as const,
	title: 'Titel',
	body: 'Spielt Cello mit @Tom',
	isPinned: 1,
	...times
};
const dateRow = {
	id: 'd1',
	...onLea,
	kind: 'custom' as const,
	label: 'Namenstag',
	date: '--06-12',
	recursYearly: 1,
	remind: 0,
	...times
};

function seed() {
	world.db.insert(gift).values(idea).run();
	world.db.insert(todo).values(todoRow).run();
	world.db.insert(activityIdea).values(planRow).run();
	world.db.insert(note).values(noteRow).run();
	world.db.insert(noteMention).values({ noteId: 'n1', contactId: 'tom' }).run();
	world.db.insert(importantDate).values(dateRow).run();
}

const commands = {
	bought: commandWith('gift.markBought', {
		...onLea,
		giftId: 'g1',
		bought: true,
		storedAt: 'Box 3',
		value: 120
	}),
	given: commandWith('gift.markGiven', {
		...onLea,
		giftId: 'g1',
		givenOn: '2026-12-24',
		occasion: 'christmas'
	}),
	giftRemove: commandWith('gift.remove', { ...onLea, giftId: 'g1' }),
	tick: commandWith('todo.tick', { ...onLea, todoId: 't1' }),
	todoRemove: commandWith('todo.remove', { ...onLea, todoId: 't1' }),
	done: commandWith('plan.done', { ...onLea, planId: 'p1' }),
	planRemove: commandWith('plan.remove', { ...onLea, planId: 'p1' }),
	noteRemove: commandWith('note.remove', { ...onLea, noteId: 'n1' }),
	dateRemove: commandWith('date.remove', { ...onLea, dateId: 'd1' })
};
const TITLES = {
	bought: 'Teleskop',
	given: 'Teleskop',
	giftRemove: 'Teleskop',
	tick: 'Rezept senden',
	todoRemove: 'Rezept senden',
	done: 'Zoo',
	planRemove: 'Zoo',
	noteRemove: 'Spielt Cello mit @Tom',
	dateRemove: 'Namenstag'
} as const;

describe('undo of a change to a record that was there', () => {
	it.each(Object.keys(commands) as (keyof typeof commands)[])(
		'%s puts everything back as it was, id, author, times and visibility included',
		async (name) => {
			seed();
			const before = everything();
			await apply({ command: commands[name], expect: TITLES[name] });
			expect(everything()).not.toEqual(before);
			expect(await undo()).toEqual({ status: 'undone', kept: [] });
			expect(everything()).toEqual(before);
		}
	);

	it('bought writes the place and the value, undo gives the old value back', async () => {
		seed();
		await apply({ command: commands.bought, expect: 'Teleskop' });
		expect(all.gift()).toMatchObject([{ state: 'bought', storedAt: 'Box 3', value: 120 }]);
		expect(await undo()).toEqual({ status: 'undone', kept: [] });
		expect(all.gift()).toMatchObject([{ state: 'idea', storedAt: null, value: 150 }]);
	});

	it('bought without a value keeps the idea’s own', async () => {
		seed();
		const bare = commandWith('gift.markBought', { ...onLea, giftId: 'g1', bought: true });
		await apply({ command: bare, expect: 'Teleskop' });
		expect(all.gift()).toMatchObject([{ state: 'bought', storedAt: null, value: 150 }]);
	});

	it('a removed note comes back with its mentions', async () => {
		seed();
		await apply({ command: commands.noteRemove, expect: TITLES.noteRemove });
		expect([all.note(), all.mention()]).toEqual([[], []]);
		await undo();
		expect(all.mention()).toEqual([{ noteId: 'n1', contactId: 'tom' }]);
		expect(all.note()).toMatchObject([
			{ id: 'n1', createdBy: 'u1', visibility: 'private', ...times }
		]);
	});

	it('leaves alone what was changed since and names it', async () => {
		seed();
		await apply({ command: commands.tick, expect: 'Rezept senden' });
		world.db.update(todo).set({ title: 'Rezept per Post senden' }).run();
		expect(await undo()).toEqual({
			status: 'undone',
			kept: [{ index: 0, type: 'todo.tick', contactId: 'lea', title: 'Rezept senden' }]
		});
		expect(all.todo()).toMatchObject([{ doneBy: 'u1' }]);
	});

	it('does not bring a removed record back where one stands in its place', async () => {
		seed();
		await apply({ command: commands.todoRemove, expect: 'Rezept senden' });
		world.db
			.insert(todo)
			.values({ ...todoRow, title: 'Anderes' })
			.run();
		expect(await undo()).toMatchObject({ kept: [{ type: 'todo.remove' }] });
		expect(all.todo()).toMatchObject([{ title: 'Anderes' }]);
	});
});
