import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { inEnglish } from '../../../i18n/phrase';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { subjectKeyOf } from '../journal/subjects';
import { changeSetDb, commandWith } from '../testing/change-set-db';
import { applyChangeSet, undoChangeSet, type ChangeSetItem } from './change-sets';

// What takes back an own moment or note, a description, a gender and the circle commands (docs/dev/02 §2.28.5).

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const other = { ...actor, userId: 'u2' };
const { note, noteMention, journalEntry, journalSubject, journalMention, activityIdea } = schema;
const { entryTag, journalEntryTag, contact, circle, circleMembership, photo } = schema;
const LONG_AGO = Date.UTC(2026, 9, 3, 12);
const times = { createdAt: LONG_AGO, updatedAt: LONG_AGO + 5 };
const onLea = { contactId: 'lea' };

let world: ReturnType<typeof changeSetDb>;
beforeEach(() => {
	world = changeSetDb(createServices);
	const person = { householdId: 'h1', createdBy: 'u1' };
	world.db
		.insert(contact)
		.values([
			{ ...person, id: 'tom', displayName: 'Tom' },
			{ ...person, id: 'mia', displayName: 'Mia' }
		])
		.run();
});

const moment = {
	id: 'j1',
	...onLea,
	createdBy: 'u1',
	visibility: 'private' as const,
	entryDate: '2026-10-01',
	subjectKey: subjectKeyOf(['lea', 'tom']),
	title: 'Ausflug',
	body: 'Im #Zoo mit @{contact:mia}',
	...times
};
const noteRow = {
	id: 'n1',
	...onLea,
	createdBy: 'u1',
	visibility: 'private' as const,
	title: 'Titel',
	body: 'Spielt Cello mit @{contact:tom}',
	isPinned: 1,
	...times
};
const circleRow = {
	id: 'c1',
	householdId: 'h1',
	createdBy: 'u1',
	name: 'Choir',
	description: 'Tuesdays',
	kind: 'club' as const,
	color: 'green',
	startDate: '2020',
	...times
};
const membershipRow = {
	id: 'm1',
	circleId: 'c1',
	contactId: 'lea',
	role: 'Alto',
	note: 'kept',
	createdBy: 'u1',
	...times
};

function seed() {
	const { db } = world;
	db.insert(journalEntry).values(moment).run();
	db.insert(journalSubject).values({ journalEntryId: 'j1', contactId: 'tom' }).run();
	db.insert(journalMention).values({ journalEntryId: 'j1', contactId: 'mia' }).run();
	db.insert(entryTag).values({ id: 'e1', householdId: 'h1', name: 'Zoo', key: 'zoo' }).run();
	db.insert(journalEntryTag).values({ journalEntryId: 'j1', entryTagId: 'e1' }).run();
	db.insert(activityIdea)
		.values({ id: 'p1', ...onLea, createdBy: 'u1', title: 'Zoo', momentId: 'j1', ...times })
		.run();
	db.insert(note).values(noteRow).run();
	db.insert(noteMention).values({ noteId: 'n1', contactId: 'tom' }).run();
	db.insert(circle).values(circleRow).run();
	db.insert(circleMembership).values(membershipRow).run();
}

/** Everything the eight commands can write; a tag swept and made again gets a new id. */
const everything = () => {
	const { db } = world;
	return {
		entries: db.select().from(journalEntry).all(),
		subjects: db.select().from(journalSubject).all(),
		mentions: db.select().from(journalMention).all(),
		tags: db
			.select({ entry: journalEntryTag.journalEntryId, name: entryTag.name })
			.from(journalEntryTag)
			.innerJoin(entryTag, eq(journalEntryTag.entryTagId, entryTag.id))
			.all(),
		plans: db.select().from(activityIdea).all(),
		notes: db.select().from(note).all(),
		noteMentions: db.select().from(noteMention).all(),
		people: db.select().from(contact).all(),
		circles: db.select().from(circle).all(),
		members: db.select().from(circleMembership).all()
	};
};

const run = (...items: ChangeSetItem[]) => {
	world.clock.advance(3_600_000);
	return applyChangeSet(world.deps, actor, { id: 'set-1', items });
};
async function apply(...items: ChangeSetItem[]) {
	expect(await run(...items)).toEqual({ status: 'applied', changeSetId: 'set-1' });
}
function undo(by = actor) {
	world.clock.advance(3_600_000);
	return undoChangeSet(world.deps, by, { id: 'set-1' });
}

const BODY = moment.body;
const commands = {
	reword: commandWith('journal.edit', {
		...onLea,
		entryId: 'j1',
		body: 'Im #Museum',
		title: null
	}),
	retitle: commandWith('journal.edit', { ...onLea, entryId: 'j1', body: 'x', title: 'Neu' }),
	removeMoment: commandWith('journal.remove', { ...onLea, entryId: 'j1' }),
	note: commandWith('note.edit', {
		...onLea,
		noteId: 'n1',
		body: 'Spielt Bass',
		title: null,
		visibility: 'shared'
	}),
	describe: commandWith('contact.describe', { ...onLea, description: 'Neighbour' }),
	gender: commandWith('contact.setGender', { ...onLea, gender: 'female' }),
	create: commandWith('circle.create', { name: 'Judo' }),
	rename: commandWith('circle.rename', { circleId: 'c1', name: 'Big Choir' }),
	role: commandWith('circle.setRole', { ...onLea, circleId: 'c1', role: 'Bass' })
};
const leave = commandWith('circle.leave', { ...onLea, circleId: 'c1' });
type Key = keyof typeof commands;
const EXPECT: Record<Key, string | null> = {
	reword: BODY,
	retitle: `${BODY}\nAusflug`,
	removeMoment: BODY,
	note: `${noteRow.body}\nTitel`,
	describe: null,
	gender: null,
	create: null,
	rename: 'Choir',
	role: 'Alto'
};
const item = (key: Key): ChangeSetItem => ({ command: commands[key], expect: EXPECT[key] });

describe('each of the eight, applied and taken back', () => {
	it.each(Object.keys(EXPECT) as Key[])('%s', async (key) => {
		seed();
		const before = everything();
		await apply(item(key));
		expect(everything()).not.toEqual(before);
		expect(await undo()).toEqual({ status: 'undone', kept: [] });
		expect(everything()).toEqual(before);
	});

	it('takes back a description and a gender that were on record', async () => {
		world.db
			.update(contact)
			.set({ description: 'Old', gender: 'male', updatedAt: LONG_AGO })
			.where(eq(contact.id, 'lea'))
			.run();
		const before = everything();
		await apply(
			{ command: commands.describe, expect: 'Old' },
			{ command: commands.gender, expect: 'male' }
		);
		expect(await undo()).toEqual({ status: 'undone', kept: [] });
		expect(everything()).toEqual(before);
	});

	it('dates the person with the undo when something else about them changed since', async () => {
		await apply(item('describe'));
		world.db.update(contact).set({ updatedAt: LONG_AGO }).where(eq(contact.id, 'lea')).run();
		expect(await undo()).toEqual({ status: 'undone', kept: [] });
		const lea = world.db.select().from(contact).where(eq(contact.id, 'lea')).get()!;
		expect([lea.description, lea.updatedAt]).toEqual([null, world.clock.now()]);
	});

	it('gives a member without a role none again', async () => {
		seed();
		world.db.update(circleMembership).set({ role: null }).run();
		await apply({ command: commands.role, expect: null });
		await undo();
		expect(everything().members).toMatchObject([{ role: null, updatedAt: times.updatedAt }]);
	});
});

const edit = {
	moment: () => world.db.update(journalEntry).set({ body: 'By hand' }).run(),
	mentions: () =>
		world.db.insert(journalMention).values({ journalEntryId: 'j1', contactId: 'mia' }).run(),
	note: () => world.db.update(note).set({ body: 'By hand' }).run(),
	describe: () => world.db.update(contact).set({ description: 'By hand' }).run(),
	gender: () => world.db.update(contact).set({ gender: 'diverse' }).run(),
	rename: () => world.db.update(circle).set({ description: 'By hand' }).run(),
	role: () => world.db.update(circleMembership).set({ role: 'Tenor' }).run(),
	newCircle: () => world.db.update(circle).set({ description: 'By hand' }).run()
};

describe('what was changed or removed since stays', () => {
	it.each<[Key, () => unknown, string]>([
		['reword', edit.moment, 'Im #Museum'],
		['reword', edit.mentions, 'Im #Museum'],
		['reword', () => world.db.delete(journalEntry).run(), 'Im #Museum'],
		['note', edit.note, 'Spielt Bass'],
		['note', () => world.db.delete(note).run(), 'Spielt Bass'],
		['describe', edit.describe, 'Lea'],
		['gender', edit.gender, 'Lea'],
		['create', edit.newCircle, 'Judo'],
		['create', () => world.db.delete(circle).run(), 'Judo'],
		['rename', edit.rename, 'Big Choir'],
		['rename', () => world.db.delete(circle).run(), 'Big Choir'],
		['role', edit.role, 'Choir'],
		['role', () => world.db.delete(circleMembership).run(), 'Choir']
	])('%s, then another change', async (key, since, title) => {
		seed();
		await apply(item(key));
		since();
		const now = everything();
		expect(await undo()).toMatchObject({
			status: 'undone',
			kept: [{ index: 0, type: commands[key].type, title }]
		});
		expect(everything()).toEqual(now);
	});

	it.each<[string, () => unknown]>([
		[
			'another moment took its day',
			() =>
				world.db
					.insert(journalEntry)
					.values({ ...moment, id: 'j2' })
					.run()
		],
		['a person of it is gone', () => world.db.delete(contact).where(eq(contact.id, 'tom')).run()],
		[
			'somebody it mentions is out of sight',
			() =>
				world.db
					.update(contact)
					.set({ visibility: 'private', createdBy: 'u2' })
					.where(eq(contact.id, 'mia'))
					.run()
		]
	])('leaves a removed moment removed when %s', async (_name, since) => {
		seed();
		await apply(item('removeMoment'));
		since();
		const now = everything();
		expect(await undo()).toMatchObject({ kept: [{ type: 'journal.remove', title: BODY }] });
		expect(everything()).toEqual(now);
	});

	it('leaves a note as edited when somebody its old text named is out of sight', async () => {
		seed();
		await apply(item('note'));
		world.db
			.update(contact)
			.set({ visibility: 'private', createdBy: 'u2' })
			.where(eq(contact.id, 'tom'))
			.run();
		const now = everything();
		expect(await undo()).toMatchObject({ kept: [{ type: 'note.edit', title: 'Spielt Bass' }] });
		expect(everything()).toEqual(now);
	});

	it.each<Key>(['reword', 'removeMoment', 'note', 'describe', 'gender', 'role'])(
		'%s of a person the member no longer sees',
		async (key) => {
			seed();
			await apply(item(key));
			world.db
				.update(contact)
				.set({ visibility: 'private', createdBy: 'u2' })
				.where(eq(contact.id, 'lea'))
				.run();
			const now = everything();
			expect(await undo()).toMatchObject({ kept: [{ type: commands[key].type }] });
			expect(everything()).toEqual(now);
		}
	);
});

describe('a new circle', () => {
	const created = () => world.db.select().from(circle).where(eq(circle.name, 'Judo')).get()!;

	it.each<[string, (id: string) => unknown]>([
		[
			'somebody joined, also someone the member does not see',
			(circleId) => {
				world.db
					.update(contact)
					.set({ visibility: 'private', createdBy: 'u2' })
					.where(eq(contact.id, 'tom'))
					.run();
				world.db
					.insert(circleMembership)
					.values({ id: 'm9', circleId, contactId: 'tom', createdBy: 'u2' })
					.run();
			}
		],
		[
			'another circle was put into it',
			(parentCircleId) => {
				world.db
					.insert(circle)
					.values({ ...circleRow, parentCircleId })
					.run();
			}
		],
		[
			'a photo was added to it',
			(circleId) => {
				world.db
					.insert(photo)
					.values({
						id: 'ph1',
						householdId: 'h1',
						circleId,
						createdBy: 'u1',
						filePath: 'f',
						thumbPath: 't',
						mime: 'image/jpeg',
						sizeBytes: 1,
						width: 1,
						height: 1
					})
					.run();
			}
		]
	])('stays once %s', async (_name, since) => {
		await apply(item('create'));
		since(created().id);
		const now = everything();
		expect(await undo()).toMatchObject({ kept: [{ type: 'circle.create', title: 'Judo' }] });
		expect(everything()).toEqual(now);
	});
});

describe('who and what a set may take', () => {
	it.each(Object.keys(EXPECT) as Key[])('nobody else takes back %s', async (key) => {
		seed();
		await apply(item(key));
		const now = everything();
		const outcome = await undo(other);
		if (outcome.status !== 'refused') throw new Error(outcome.status);
		expect(inEnglish(outcome.reason)).toBe('This can no longer be undone');
		expect(everything()).toEqual(now);
	});

	it.each<[string, Key, () => unknown, string]>([
		[
			'another member’s moment',
			'reword',
			() => world.db.update(journalEntry).set({ createdBy: 'u2', visibility: 'shared' }).run(),
			'This entry is no longer there.'
		],
		[
			'another member’s note',
			'note',
			() => world.db.update(note).set({ createdBy: 'u2', visibility: 'shared' }).run(),
			'This note is no longer there.'
		],
		[
			'a moment with a photo',
			'removeMoment',
			() =>
				world.db
					.insert(photo)
					.values({
						id: 'ph1',
						householdId: 'h1',
						journalEntryId: 'j1',
						createdBy: 'u1',
						filePath: 'f',
						thumbPath: 't',
						mime: 'image/jpeg',
						sizeBytes: 1,
						width: 1,
						height: 1
					})
					.run(),
			'This moment holds photos, so it stays. Open its page to remove it.'
		],
		[
			'the role of somebody not in the circle',
			'role',
			() => world.db.delete(circleMembership).run(),
			'This person isn’t in that circle (any more).'
		]
	])('refuses %s', async (_name, key, arrange, reason) => {
		seed();
		arrange();
		const expectation = key === 'role' ? null : EXPECT[key];
		const before = everything();
		const outcome = await run({ command: commands[key], expect: expectation });
		if (outcome.status !== 'refused') throw new Error(outcome.status);
		expect([outcome.index, inEnglish(outcome.reason)]).toEqual([0, reason]);
		expect(everything()).toEqual(before);
	});

	it.each<[string, ChangeSetItem, ChangeSetItem]>([
		['role beside leave', item('role'), { command: leave, expect: 'Alto' }],
		['leave beside role', { command: leave, expect: 'Alto' }, item('role')]
	])('takes a membership once: %s', async (_name, first, second) => {
		seed();
		const before = everything();
		const outcome = await run(first, second);
		if (outcome.status !== 'refused') throw new Error(outcome.status);
		expect([outcome.index, inEnglish(outcome.reason)]).toEqual([
			1,
			'Another row already changes this value. Save only one of them.'
		]);
		expect(everything()).toEqual(before);
	});

	it.each<[Key, Key]>([
		['reword', 'removeMoment'],
		['note', 'note'],
		['describe', 'describe'],
		['gender', 'gender'],
		['rename', 'rename'],
		['role', 'role']
	])('takes a value once: %s beside %s', async (first, second) => {
		seed();
		const outcome = await run(item(first), item(second));
		if (outcome.status !== 'refused') throw new Error(outcome.status);
		expect(outcome.index).toBe(1);
		expect(inEnglish(outcome.reason)).toBe(
			'Another row already changes this value. Save only one of them.'
		);
	});
});
