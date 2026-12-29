import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { Command, CommandPayloads, CommandType } from '../../../commands/commands';
import { inEnglish } from '../../../i18n/phrase';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { dispatchCommand } from '../commands/dispatch';
import { changeSetDb } from '../testing/change-set-db';
import { undoChangeSet } from './change-sets';
import { CHANGE_SET_RETENTION_MS } from './store';

// An edit of an entry Stella already had takes that version's place (docs/dev/02 §2.18.2).

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const { contact, interaction, journalEntry, note } = schema;
const CHANGED = /can no longer be replaced/;

let world: ReturnType<typeof changeSetDb>;
beforeEach(() => {
	world = changeSetDb(createServices);
	world.db
		.insert(contact)
		.values({ id: 'tom', householdId: 'h1', createdBy: 'u1', displayName: 'Tom' })
		.run();
});

const dispatch = <T extends CommandType>(
	type: T,
	id: string,
	payload: CommandPayloads[T],
	by = actor
) =>
	dispatchCommand(world.commandDeps, by, {
		id,
		type,
		payload,
		issuedAt: world.clock.now()
	} as Command);

async function apply<T extends CommandType>(type: T, id: string, payload: CommandPayloads[T]) {
	const outcome = await dispatch(type, id, payload);
	if (outcome.status !== 'applied')
		throw new Error(outcome.status === 'refused' ? inEnglish(outcome.reason) : outcome.status);
	return outcome.result;
}

async function refusal(outcome: ReturnType<typeof dispatch>): Promise<string> {
	const answer = await outcome;
	if (answer.status !== 'refused') throw new Error(`Not refused but ${answer.status}`);
	return inEnglish(answer.reason);
}

type Moment = CommandPayloads['moment.capture'];
const moment = (body: string, over: Partial<Moment> = {}): Moment => ({
	body,
	entryDate: '2026-12-20',
	visibility: 'shared',
	newPeople: [],
	anchorId: 'lea',
	...over
});
const aNote = (body: string, over: Partial<CommandPayloads['note.add']> = {}) => ({
	contactId: 'lea',
	body,
	visibility: 'shared' as const,
	isPinned: false,
	...over
});
const call = (title: string, over: Partial<CommandPayloads['interaction.log']> = {}) => ({
	contactId: 'lea',
	kind: 'call' as const,
	happenedAt: '2026-12-20',
	title,
	description: null,
	visibility: 'shared' as const,
	participantIds: [],
	...over
});

const bodies = () =>
	world.db
		.select()
		.from(journalEntry)
		.all()
		.map((one) => one.body);
const notes = () => world.db.select().from(note).all();
const names = () =>
	world.db
		.select()
		.from(contact)
		.all()
		.map((one) => one.displayName)
		.toSorted();

describe('a moment that replaces its earlier version', () => {
	it('leaves one entry with the last text', async () => {
		await apply('moment.capture', 'a', moment('Skated'));
		await apply('moment.capture', 'b', moment('Skated far', { replaces: 'a' }));
		expect(bodies()).toEqual(['Skated far']);
	});

	it('moves with its day, its people and who sees it', async () => {
		await apply('moment.capture', 'a', moment('Skated'));
		await apply(
			'moment.capture',
			'b',
			moment('Swam', {
				replaces: 'a',
				anchorId: 'tom',
				entryDate: '2026-12-21',
				visibility: 'private'
			})
		);
		expect(world.db.select().from(journalEntry).all()).toMatchObject([
			{ body: 'Swam', contactId: 'tom', entryDate: '2026-12-21', visibility: 'private' }
		]);
	});

	it('takes only its own text out of a day that said something before', async () => {
		await apply('moment.capture', 'day', moment('Breakfast'));
		await apply('moment.capture', 'a', moment('Skated'));
		expect(bodies()).toEqual(['Breakfast\n\nSkated']);
		await apply('moment.capture', 'b', moment('Skated far', { replaces: 'a' }));
		expect(bodies()).toEqual(['Breakfast\n\nSkated far']);
	});

	it('adds the person it names for the first time once', async () => {
		const newPeople = [{ key: 'k', firstName: 'Nora', lastName: 'Berg', description: '' }];
		await apply('moment.capture', 'a', moment('Met @{contact:new:k}', { newPeople }));
		await apply(
			'moment.capture',
			'b',
			moment('Met @{contact:new:k} again', { newPeople, replaces: 'a' })
		);
		expect(names()).toEqual(['Lea', 'Nora Berg', 'Tom']);
		expect(bodies()).toHaveLength(1);
		expect(bodies()[0]).toEndWith(' again');
	});

	it('replaces the replacement in turn', async () => {
		await apply('moment.capture', 'a', moment('one'));
		await apply('moment.capture', 'b', moment('two', { replaces: 'a' }));
		await apply('moment.capture', 'c', moment('three', { replaces: 'b' }));
		expect(bodies()).toEqual(['three']);
	});

	it('still does after the day an undo is offered', async () => {
		await apply('moment.capture', 'a', moment('Skated'));
		world.clock.advance(CHANGE_SET_RETENTION_MS + 1);
		await apply('moment.capture', 'b', moment('Skated far', { replaces: 'a' }));
		expect(bodies()).toEqual(['Skated far']);
	});

	it('is refused when a person the first version added can no longer be taken back', async () => {
		const newPeople = [{ key: 'k', firstName: 'Nora', lastName: 'Berg', description: '' }];
		await apply('moment.capture', 'a', moment('Met @{contact:new:k}', { newPeople }));
		world.clock.advance(CHANGE_SET_RETENTION_MS + 1);
		const again = moment('Met @{contact:new:k} again', { newPeople, replaces: 'a' });
		expect(await refusal(dispatch('moment.capture', 'b', again))).toMatch(CHANGED);
		expect(names()).toEqual(['Lea', 'Nora Berg', 'Tom']);
		expect(bodies()).toHaveLength(1);
		expect(bodies()[0]).not.toEndWith(' again');
	});

	it('is refused past that day when the first version had joined another text', async () => {
		await apply('moment.capture', 'day', moment('Breakfast'));
		await apply('moment.capture', 'a', moment('Skated'));
		world.clock.advance(CHANGE_SET_RETENTION_MS + 1);
		const edit = moment('Skated far', { replaces: 'a' });
		expect(await refusal(dispatch('moment.capture', 'b', edit))).toMatch(CHANGED);
		expect(bodies()).toEqual(['Breakfast\n\nSkated']);
	});

	it('is refused, with nothing written, when the entry says something else since', async () => {
		await apply('moment.capture', 'a', moment('Skated'));
		world.db.update(journalEntry).set({ body: 'Corrected in Stella' }).run();
		const edit = moment('Skated far', { replaces: 'a' });
		expect(await refusal(dispatch('moment.capture', 'b', edit))).toMatch(CHANGED);
		expect(bodies()).toEqual(['Corrected in Stella']);
	});

	it('deletes the files an old undo kept only once the new text is written', async () => {
		const { media } = world.deps;
		world.services.media.journalPhotoDeps.media.put = async (key) => key;
		const inTransaction: boolean[] = [];
		media.delete = async () => void inTransaction.push(world.db.$client.inTransaction);
		const picture = new Uint8Array([0xff, 0xd8, 0xff, 0x00]);
		await apply('moment.capture', 'day', moment('Breakfast'));
		await apply('moment.capture', 'joined', moment('Lunch'));
		const joined = world.db.select().from(schema.changeSet).all().at(-1)!;
		await apply('moment.photo', 'p', {
			parentId: 'joined',
			image: picture,
			thumb: picture,
			width: 4,
			height: 3
		});
		await undoChangeSet(world.deps, actor, { id: joined.id });
		world.clock.advance(CHANGE_SET_RETENTION_MS + 1);
		await apply('moment.capture', 'a', moment('Skated', { replaces: 'never' }));
		expect(inTransaction).toEqual([false, false]);
	});

	it('stays applied, and logged, when a replaced file cannot be deleted', async () => {
		world.services.media.journalPhotoDeps.media.put = async (key) => key;
		const picture = new Uint8Array([0xff, 0xd8, 0xff, 0x00]);
		const photo = { parentId: 'a', image: picture, thumb: picture, width: 4, height: 3 };
		await apply('moment.capture', 'a', moment('Skated'));
		await apply('moment.photo', 'p', photo);
		const cause = new Error('EACCES');
		world.deps.media.delete = () => Promise.reject(cause);
		const causes: unknown[] = [];
		world.deps.log.error = (_msg, _fields, error) => void causes.push(error);
		const edit = moment('Skated far', { replaces: 'a' });
		const written = await apply('moment.capture', 'b', edit);
		expect(causes).toEqual([cause, cause]);
		world.clock.advance(60_001);
		expect(await dispatch('moment.capture', 'b', edit)).toMatchObject({ result: written });
		expect(bodies()).toEqual(['Skated far']);
	});

	it('keeps the files of the first version when the new text is refused', async () => {
		const { media } = world.deps;
		world.services.media.journalPhotoDeps.media.put = async (key) => key;
		const inTransaction: boolean[] = [];
		media.delete = async () => void inTransaction.push(world.db.$client.inTransaction);
		const picture = new Uint8Array([0xff, 0xd8, 0xff, 0x00]);
		const photo = { parentId: 'a', image: picture, thumb: picture, width: 4, height: 3 };
		await apply('moment.capture', 'a', moment('Skated'));
		await apply('moment.photo', 'p', photo);
		const edit = moment('Skated far', { replaces: 'a', anchorId: 'nobody' });
		await refusal(dispatch('moment.capture', 'b', edit));
		expect(inTransaction).toEqual([]);
		// Replaced for good, its image and thumbnail go once the new text is committed.
		await apply('moment.capture', 'c', moment('Skated far', { replaces: 'a' }));
		expect(inTransaction).toEqual([false, false]);
	});

	it('can be sent again when it failed after writing, as nothing of it stayed', async () => {
		await apply('moment.capture', 'a', moment('Skated'));
		const { inverses } = world.deps;
		const keep = inverses.keepInverse;
		inverses.keepInverse = async () => {
			throw new Error('disk full');
		};
		const edit = moment('Skated far', { replaces: 'a' });
		await expect(dispatch('moment.capture', 'b', edit)).rejects.toThrow(
			'Command b (moment.capture) failed'
		);
		expect(bodies()).toEqual(['Skated']);
		inverses.keepInverse = keep;
		await apply('moment.capture', 'b', edit);
		expect(bodies()).toEqual(['Skated far']);
	});

	it('keeps the first version when the new text is refused', async () => {
		await apply('moment.capture', 'a', moment('Skated'));
		const edit = moment('Skated far', { replaces: 'a', anchorId: 'nobody' });
		expect(await refusal(dispatch('moment.capture', 'b', edit))).not.toMatch(CHANGED);
		expect(bodies()).toEqual(['Skated']);
	});

	it('is added when the first version was removed or never arrived', async () => {
		await apply('moment.capture', 'a', moment('Skated'));
		world.db.delete(journalEntry).run();
		await apply('moment.capture', 'b', moment('Skated far', { replaces: 'a' }));
		await apply('note.add', 'n', aNote('Plays the cello', { replaces: 'never' }));
		expect(bodies()).toEqual(['Skated far']);
		expect(notes()).toHaveLength(1);
	});
});

describe('a note that replaces its earlier version', () => {
	it('leaves one note with the last text, audience and pin', async () => {
		await apply('note.add', 'a', aNote('Plays the cello'));
		const last = aNote('Plays the viola', { visibility: 'private', isPinned: true });
		await apply('note.add', 'b', { ...last, replaces: 'a' });
		expect(notes()).toMatchObject([
			{ body: 'Plays the viola', visibility: 'private', isPinned: 1 }
		]);
	});

	it('is refused when the note was edited in Stella since', async () => {
		await apply('note.add', 'a', aNote('Plays the cello'));
		const id = notes()[0]!.id;
		world.clock.advance(1);
		await apply('note.edit', 'e', {
			contactId: 'lea',
			noteId: id,
			title: null,
			body: 'Plays the cello well'
		});
		const edit = aNote('Plays the viola', { replaces: 'a' });
		expect(await refusal(dispatch('note.add', 'b', edit))).toMatch(CHANGED);
		expect(notes()).toMatchObject([{ body: 'Plays the cello well' }]);
	});

	it('never touches what another member or another kind of command wrote', async () => {
		await apply('note.add', 'a', aNote('Plays the cello'));
		const edit = aNote('Plays the viola', { replaces: 'a' });
		const other = { ...actor, userId: 'u2' };
		expect(await refusal(dispatch('note.add', 'b', edit, other))).toMatch(CHANGED);
		expect(
			await refusal(dispatch('interaction.log', 'c', call('Cello', { replaces: 'a' })))
		).toMatch(CHANGED);
		expect(notes()).toMatchObject([{ body: 'Plays the cello' }]);
	});
});

describe('a call that replaces its earlier version', () => {
	it('leaves one call with the last words, day and audience', async () => {
		await apply('interaction.log', 'a', call('Birthday'));
		const last = call('Christmas', { happenedAt: '2026-12-22', visibility: 'private' });
		await apply('interaction.log', 'b', { ...last, replaces: 'a' });
		expect(world.db.select().from(interaction).all()).toMatchObject([
			{ title: 'Christmas', happenedAt: '2026-12-22', visibility: 'private' }
		]);
	});

	it('is refused when the call was edited in Stella since', async () => {
		await apply('interaction.log', 'a', call('Birthday'));
		world.db
			.update(interaction)
			.set({ title: 'Corrected', updatedAt: world.clock.now() + 1 })
			.where(eq(interaction.contactId, 'lea'))
			.run();
		const edit = call('Christmas', { replaces: 'a' });
		expect(await refusal(dispatch('interaction.log', 'b', edit))).toMatch(CHANGED);
		expect(world.db.select().from(interaction).all()).toMatchObject([{ title: 'Corrected' }]);
	});
});
