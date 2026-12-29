import { GiftGoneError } from '../gifts/gifts';
import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import * as v from 'valibot';
import { createDrizzleProposalRepository } from '../../db/change-set-repository';
import { createDrizzleEntryImmichPhotoReads } from '../../db/entry-immich-photos';
import { createDrizzleGiftRepository } from '../../db/gift-repository';
import { createDrizzleJournalPhotoReads } from '../../db/journal-photo-reads';
import { createDrizzleJournalRepository } from '../../db/journal-repository';
import { createDrizzleOwnPersonReads } from '../../db/own-person-reads';
import * as schema from '../../db/schema';
import { seedRelationshipTypes } from '../../db/seed';
import { ulidGenerator } from '../../id';
import { createServices } from '../../services/app-services';
import { changeSetCommands as add, changeSetDb } from '../testing/change-set-db';
import type { ChangeSetDeps } from './change-sets';
import {
	confirmChanges,
	KEEP_EMPTY,
	PROPOSAL_EXPIRED,
	PROPOSAL_LIFETIME_MS,
	proposeChanges,
	undoChanges,
	type ProposalAnswer,
	type ProposalDeps
} from './proposals';

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const other = { ...actor, userId: 'u2' };
const today = '2026-12-23';
const { note, gift, giftCoGiver, todo, importantDate, contactField, contact } = schema;
const plan = schema.activityIdea;
const { relationship, circleMembership, contactTag, journalEntry, journalSubject } = schema;

type Change = Record<string, unknown> & { key: string };

let world: ReturnType<typeof changeSetDb>;
let deps: ProposalDeps;
let handlers: ChangeSetDeps['handlers'];
beforeEach(() => {
	world = changeSetDb(createServices);
	seedRelationshipTypes(world.db);
	const person = { householdId: 'h1', createdBy: 'u1' };
	world.db
		.insert(contact)
		.values([
			{ id: 'tom', ...person, displayName: 'Tom Huber', firstName: 'Tom', lastName: 'Huber' },
			{ id: 'mia', ...person, displayName: 'Mia' },
			// Seen by u2 alone.
			{ id: 'eva', householdId: 'h1', createdBy: 'u2', visibility: 'private', displayName: 'Eva' }
		])
		.run();
	handlers = world.deps.handlers;
	deps = {
		proposals: createDrizzleProposalRepository(world.db),
		changeSets: world.deps,
		ownPeople: createDrizzleOwnPersonReads(world.db),
		moments: {
			journal: createDrizzleJournalRepository(world.db, ulidGenerator),
			photos: createDrizzleJournalPhotoReads(world.db),
			immichPhotos: createDrizzleEntryImmichPhotoReads(world.db)
		},
		ids: ulidGenerator
	};
});

async function propose(changes: Change[], as = actor): Promise<ProposalAnswer> {
	const answer = await proposeChanges(deps, as, { changes }, today);
	if ('error' in answer) throw new Error(answer.error);
	return answer;
}
const refusal = async (changes: Change[], as = actor) => {
	const answer = await proposeChanges(deps, as, { changes }, today);
	return 'error' in answer ? answer.error : null;
};
const confirm = (proposalId: string, keep: string[], as = actor) =>
	confirmChanges(deps, as, { proposalId, keep }, today);
/** Proposed and confirmed with every key kept. */
async function both(changes: Change[]) {
	const proposed = await propose(changes);
	const confirmed = await confirm(
		proposed.proposalId,
		changes.map((one) => one.key)
	);
	if ('error' in confirmed) throw new Error(String(confirmed.error));
	return { proposed, confirmed };
}
const onLea = (key: string, action: string, more: object = {}): Change => ({
	key,
	action,
	personId: 'lea',
	...more
});

describe('proposeChanges', () => {
	it('writes nothing and answers each change with its person, fields, effects and risk', async () => {
		await handlers['contact.setBirthday'](actor, add.setBirthday('2019-03-04').payload);
		const before = world.db.select().from(contact).all();
		const answer = await propose([
			onLea('n', 'note_add', { text: 'Plays the cello' }),
			onLea('b', 'birthday_set', { day: '2019-03-05' })
		]);
		expect(answer.expiresAt).toBe(new Date(world.clock.now() + PROPOSAL_LIFETIME_MS).toISOString());
		expect(answer.changes).toEqual([
			{
				key: 'n',
				action: 'note_add',
				person: { id: 'lea', name: 'Lea' },
				fields: [{ name: 'text', before: null, after: 'Plays the cello' }],
				effects: [],
				risk: 'adds'
			},
			{
				key: 'b',
				action: 'birthday_set',
				person: { id: 'lea', name: 'Lea' },
				fields: [{ name: 'birthday', before: '2019-03-04', after: '2019-03-05' }],
				effects: [],
				risk: 'changes'
			}
		]);
		expect([
			world.db.select().from(note).all(),
			world.db.select().from(importantDate).all(),
			world.db.select().from(contact).all()
		]).toEqual([[], [], before]);
	});

	it('refuses the whole proposal for a person the member does not see, naming the change', async () => {
		expect(
			await refusal([
				onLea('ok', 'note_add', { text: 'x' }),
				{ key: 'e', action: 'note_add', personId: 'eva', text: 'x' }
			])
		).toBe('Change e: no person the member sees has the id eva');
		expect(await refusal([{ key: 'g', action: 'note_add', personId: 'nobody', text: 'x' }])).toBe(
			'Change g: no person the member sees has the id nobody'
		);
		// The same person is there for the member who made it.
		expect(
			await refusal([{ key: 'e', action: 'note_add', personId: 'eva', text: 'x' }], other)
		).toBeNull();
	});

	it('refuses an unknown circle, an unknown tag, a giver nobody sees and a record that is not there', async () => {
		expect(await refusal([onLea('c', 'circle_join', { circleId: 'nope' })])).toBe(
			'Change c: no circle the member sees has the id nope'
		);
		expect(await refusal([onLea('t', 'tag_add', { tag: 'Chor' })])).toBe(
			'Change t: the household has no tag Chor'
		);
		expect(await refusal([onLea('g', 'gift_wish', { text: 'Kite', otherId: 'eva' })])).toBe(
			'Change g: no person the member sees has the id eva'
		);
		expect(await refusal([onLea('r', 'todo_done', { recordId: 'no-such' })])).toBe(
			'Change r: no record the member sees has the id no-such'
		);
		expect(await refusal([onLea('f', 'contact_remove', { recordId: 'no-such' })])).toBe(
			'Change f: no contact field the member sees has the id no-such'
		);
	});

	it('refuses a field the action does not take, and a new person nobody adds', async () => {
		expect(await refusal([onLea('n', 'note_add', { text: 'x', day: today })])).toBe(
			'Change n does not fit: day: Invalid key: Expected never but received "day".'
		);
		expect(await refusal([{ key: 'n', action: 'note_add', personId: 'new:zoe', text: 'x' }])).toBe(
			'Change n: no person_add of this proposal adds new:zoe'
		);
	});

	it('marks a change on the member’s own private record as private, and a shared one not', async () => {
		const { giftId: own } = await handlers['gift.add'](actor, {
			...add.gift('Diary').payload,
			visibility: 'private'
		});
		const { giftId: shared } = await handlers['gift.add'](actor, add.gift('Kite').payload);
		const answer = await propose([
			onLea('own', 'gift_remove', { recordId: own }),
			onLea('shared', 'gift_remove', { recordId: shared }),
			onLea('made', 'note_add', { text: 'Secret', visibility: 'private' })
		]);
		expect(answer.changes.map((one) => [one.key, one.private ?? false, one.risk])).toEqual([
			['own', true, 'removes'],
			['shared', false, 'removes'],
			['made', true, 'adds']
		]);
		expect(answer.changes[0]?.fields).toEqual([{ name: 'record', before: 'Diary', after: null }]);
	});

	it('says what is on record already, and confirming leaves it out', async () => {
		await handlers['note.add'](actor, add.note('Plays the cello').payload);
		const answer = await propose([
			onLea('n', 'note_add', { text: 'Plays the cello' }),
			onLea('t', 'todo_add', { text: 'Call' })
		]);
		expect(answer.changes[0]).toMatchObject({
			effects: [{ type: 'onRecord' }],
			fields: [{ before: 'Plays the cello' }]
		});
		const confirmed = await confirm(answer.proposalId, ['n', 't']);
		expect(confirmed).toMatchObject({ unchanged: ['n'], done: [{ key: 't' }] });
		expect(world.db.select().from(note).all()).toHaveLength(1);
	});

	it('says a yearly date and a contact detail on record already, and adds a date of another day beside it', async () => {
		await handlers['field.add'](actor, {
			contactId: 'lea',
			kind: 'phone',
			label: null,
			value: '079 111 22 33'
		});
		await handlers['date.add'](actor, {
			contactId: 'lea',
			kind: 'anniversary',
			label: null,
			date: '2010-05-01',
			recursYearly: true,
			remind: false
		});
		const answer = await propose([
			onLea('p', 'contact_set', { kind: 'phone', text: '079 111 22 33' }),
			onLea('a', 'yearly_date_add', { dateKind: 'anniversary', day: '2010-05-01' }),
			onLea('d', 'yearly_date_add', { dateKind: 'anniversary', day: '2012-07-07' })
		]);
		expect(answer.changes.map((one) => [one.key, one.risk, one.effects, one.fields])).toEqual([
			[
				'p',
				'adds',
				[{ type: 'onRecord' }],
				[{ name: 'phone', before: '079 111 22 33', after: '079 111 22 33' }]
			],
			[
				'a',
				'adds',
				[{ type: 'onRecord' }],
				[
					{ name: 'kind', before: 'anniversary', after: 'anniversary' },
					{ name: 'date', before: '2010-05-01', after: '2010-05-01' }
				]
			],
			[
				'd',
				'adds',
				[],
				[
					{ name: 'kind', before: null, after: 'anniversary' },
					{ name: 'date', before: null, after: '2012-07-07' }
				]
			]
		]);
		const confirmed = await confirm(answer.proposalId, ['p', 'a', 'd']);
		expect(confirmed).toMatchObject({ unchanged: ['p', 'a'], done: [{ key: 'd' }] });
		expect([
			world.db.select().from(contactField).all().length,
			world.db
				.select()
				.from(importantDate)
				.all()
				.map((one) => one.date)
		]).toEqual([1, ['2010-05-01', '2012-07-07']]);
	});

	it('says a yearly date on record when another of its kind and label comes first', async () => {
		for (const date of ['2010-05-01', '2012-07-07'])
			await handlers['date.add'](actor, {
				contactId: 'lea',
				kind: 'anniversary',
				label: null,
				date,
				recursYearly: true,
				remind: false
			});
		const answer = await propose([
			onLea('a', 'yearly_date_add', { dateKind: 'anniversary', day: '2012-07-07' })
		]);
		expect(answer.changes[0]?.effects).toEqual([{ type: 'onRecord' }]);
		expect(await confirm(answer.proposalId, ['a'])).toEqual({
			error: 'Every kept change is on record already; nothing was written.'
		});
		expect(world.db.select().from(importantDate).all()).toHaveLength(2);
	});

	it('refuses a second moment in one proposal by its key', async () => {
		expect(
			await refusal([
				{ key: 'm1', action: 'moment_add', personIds: ['lea'], text: 'Zoo' },
				{ key: 'm2', action: 'moment_add', personIds: ['tom'], text: 'Cinema' }
			])
		).toBe('Change m2: one moment per proposal; propose the other one on its own');
	});

	it('marks the changes about a new private person as private', async () => {
		const answer = await propose([
			{ key: 'p', action: 'person_add', newKey: 'zoe', firstName: 'Zoe', visibility: 'private' },
			{ key: 'n', action: 'note_add', personId: 'new:zoe', text: 'Sings' },
			{ key: 'q', action: 'person_add', newKey: 'max', firstName: 'Max' },
			{ key: 'o', action: 'note_add', personId: 'new:max', text: 'Runs' }
		]);
		expect(answer.changes.map((one) => [one.key, one.private ?? false])).toEqual([
			['p', true],
			['n', true],
			['q', false],
			['o', false]
		]);
		const named = await propose([
			{ key: 'p', action: 'person_add', newKey: 'zoe', firstName: 'Zoe', visibility: 'private' },
			onLea('r', 'relation_set', { otherId: 'new:zoe', relation: 'friend' }),
			{ key: 'm', action: 'moment_add', personIds: ['lea', 'new:zoe'], text: 'Met Zoe' },
			onLea('n', 'note_add', { text: 'Sings' })
		]);
		expect(named.changes.map((one) => [one.key, one.private ?? false])).toEqual([
			['p', true],
			['r', true],
			['m', true],
			['n', false]
		]);
	});
});

describe('confirmChanges', () => {
	it('answers an unknown, an expired and another member’s proposal alike, and writes nothing', async () => {
		const { proposalId } = await propose([onLea('n', 'note_add', { text: 'Cello' })]);
		expect(await confirm('no-such', ['n'])).toEqual({ error: PROPOSAL_EXPIRED });
		expect(await confirm(proposalId, ['n'], other)).toEqual({ error: PROPOSAL_EXPIRED });
		world.clock.advance(PROPOSAL_LIFETIME_MS);
		expect(await confirm(proposalId, ['n'])).toMatchObject({ done: [{ key: 'n' }] });
		const late = await propose([onLea('m', 'note_add', { text: 'Piano' })]);
		world.clock.advance(PROPOSAL_LIFETIME_MS + 1);
		expect(await confirm(late.proposalId, ['m'])).toEqual({ error: PROPOSAL_EXPIRED });
		expect(
			world.db
				.select()
				.from(note)
				.all()
				.map((one) => one.body)
		).toEqual(['Cello']);
	});

	it('refuses an empty keep and a key the proposal does not hold', async () => {
		const { proposalId } = await propose([onLea('n', 'note_add', { text: 'Cello' })]);
		expect(await confirm(proposalId, [])).toEqual({ error: KEEP_EMPTY });
		expect(await confirm(proposalId, ['x'])).toEqual({
			error: 'keep names x, which the proposal does not hold.'
		});
		expect(await confirm(proposalId, ['n'])).toMatchObject({ done: [{ key: 'n' }] });
	});

	it('leaves out a removing key keep does not name, and a kept one is applied', async () => {
		const { todoId } = await handlers['todo.add'](actor, add.todo('Old').payload);
		const { noteId } = await handlers['note.add'](actor, add.note('Old note').payload);
		const answer = await propose([
			onLea('t', 'todo_remove', { recordId: todoId }),
			onLea('r', 'note_remove', { recordId: noteId }),
			onLea('n', 'note_add', { text: 'New note' })
		]);
		expect(await confirm(answer.proposalId, ['n', 'r'])).toMatchObject({
			done: [{ key: 'r' }, { key: 'n' }]
		});
		expect(
			world.db
				.select()
				.from(todo)
				.all()
				.map((one) => one.title)
		).toEqual(['Old']);
		expect(
			world.db
				.select()
				.from(note)
				.all()
				.map((one) => one.body)
		).toEqual(['New note']);
	});

	it('the same proposal confirmed twice answers the first result and writes once', async () => {
		const { proposalId } = await propose([onLea('n', 'note_add', { text: 'Cello' })]);
		const first = await confirm(proposalId, ['n']);
		expect(first).toEqual({
			changeSetId: proposalId,
			done: [{ key: 'n', action: 'note_add', personId: 'lea' }],
			unchanged: []
		});
		world.clock.advance(PROPOSAL_LIFETIME_MS + 1);
		expect(await confirm(proposalId, ['n'])).toEqual(first);
		expect(world.db.select().from(note).all()).toHaveLength(1);
	});

	it('writes nothing over a value changed meanwhile, and answers a new proposal with it', async () => {
		await handlers['field.add'](actor, add.school('1. Klasse (2026/27)').payload);
		const first = await propose([
			onLea('n', 'note_add', { text: 'Cello' }),
			onLea('s', 'school_set', { text: '2. Klasse' })
		]);
		expect(first.changes[1]?.fields).toEqual([
			{ name: 'school', before: '1. Klasse (2026/27)', after: '2. Klasse (2026/27)' }
		]);
		const [school] = world.db.select().from(contactField).all();
		world.db
			.update(contactField)
			.set({ value: '3. Klasse (2026/27)' })
			.where(eq(contactField.id, school?.id ?? ''))
			.run();
		const stale = await confirm(first.proposalId, ['n', 's']);
		expect(stale).toMatchObject({
			message:
				'A value changed meanwhile, so nothing was written; show the new proposal to your user.',
			stale: [{ key: 's', current: '3. Klasse (2026/27)' }],
			proposal: {
				changes: [{ key: 'n' }, { key: 's', fields: [{ before: '3. Klasse (2026/27)' }] }]
			}
		});
		expect(world.db.select().from(note).all()).toEqual([]);
		// Asked again, the same answer; the new proposal is the one to confirm.
		expect(await confirm(first.proposalId, ['n', 's'])).toEqual(stale);
		const { proposal } = v.parse(
			v.object({ proposal: v.object({ proposalId: v.string() }) }),
			stale
		);
		const again = await confirm(proposal.proposalId, ['n', 's']);
		expect(again).toMatchObject({ done: [{ key: 'n' }, { key: 's' }] });
		expect(
			world.db
				.select()
				.from(contactField)
				.all()
				.map((one) => one.value)
		).toEqual(['2. Klasse (2026/27)']);
	});

	it('answers a refused change by its key and writes nothing', async () => {
		const { proposalId } = await propose([
			onLea('n', 'note_add', { text: 'Cello' }),
			{ key: 'p', action: 'person_add', newKey: 'zoe', firstName: 'Zoe' }
		]);
		expect(await confirm(proposalId, ['n', 'p'])).toEqual({
			error:
				'Change p: Add a last name or a description, so this person can be told apart from others of the same name later.'
		});
		expect(world.db.select().from(note).all()).toEqual([]);
	});

	it('refuses to keep a change on a new person whose person_add is left out', async () => {
		const { proposalId } = await propose([
			{ key: 'p', action: 'person_add', newKey: 'zoe', firstName: 'Zoe', lastName: 'Keller' },
			{ key: 'n', action: 'note_add', personId: 'new:zoe', text: 'Sings' }
		]);
		expect(await confirm(proposalId, ['n'])).toEqual({
			error: 'Change n names new:zoe, whose change p is not kept.'
		});
	});
});

describe('undoChanges', () => {
	it('takes the set back, and a second time is too late', async () => {
		const { confirmed } = await both([
			onLea('n', 'note_add', { text: 'Cello' }),
			onLea('t', 'todo_add', { text: 'Call' })
		]);
		if (!('changeSetId' in confirmed)) throw new Error('not applied');
		const id = String(confirmed.changeSetId);
		expect(await undoChanges(deps, other, { changeSetId: id })).toEqual({
			error: 'This can no longer be undone'
		});
		expect(await undoChanges(deps, actor, { changeSetId: id })).toEqual({ undone: id, kept: [] });
		expect([world.db.select().from(note).all(), world.db.select().from(todo).all()]).toEqual([
			[],
			[]
		]);
		expect(await undoChanges(deps, actor, { changeSetId: id })).toEqual({
			error: 'This can no longer be undone'
		});
		expect(await undoChanges(deps, actor, {})).toEqual({
			error: 'The arguments do not fit the tool.'
		});
	});
});

describe('each action through both calls', () => {
	it('moment_add about two people, inside the set and taken back with it', async () => {
		const { confirmed } = await both([
			{
				key: 'm',
				action: 'moment_add',
				personIds: ['lea', 'tom'],
				text: 'Zoo with Lea and Tom',
				day: '2026-12-20'
			},
			onLea('n', 'note_add', { text: 'Likes penguins' })
		]);
		const [entry] = world.db.select().from(journalEntry).all();
		expect([entry?.contactId, entry?.entryDate, entry?.body]).toEqual([
			'lea',
			'2026-12-20',
			'Zoo with Lea and Tom'
		]);
		expect(
			world.db
				.select()
				.from(journalSubject)
				.all()
				.map((one) => one.contactId)
		).toEqual(['tom']);
		if (!('changeSetId' in confirmed)) throw new Error('not applied');
		await undoChanges(deps, actor, { changeSetId: String(confirmed.changeSetId) });
		expect([
			world.db.select().from(journalEntry).all(),
			world.db.select().from(note).all()
		]).toEqual([[], []]);
	});

	it('a moment alone is a set of its own, today when no day is given', async () => {
		await both([{ key: 'm', action: 'moment_add', personIds: ['lea'], text: 'Zoo' }]);
		expect(
			world.db
				.select()
				.from(journalEntry)
				.all()
				.map((one) => one.entryDate)
		).toEqual([today]);
	});

	it('note_add, school_set, birthday_set by day and by age, person_died', async () => {
		await both([
			onLea('n', 'note_add', { text: 'Cello' }),
			onLea('s', 'school_set', { text: '2. Klasse' })
		]);
		await both([{ key: 'b', action: 'birthday_set', personId: 'tom', day: '--03-04' }]);
		await both([onLea('a', 'birthday_set', { age: 7 })]);
		await both([{ key: 'd', action: 'person_died', personId: 'mia', day: '2026-12-01' }]);
		expect(
			world.db
				.select()
				.from(note)
				.all()
				.map((one) => one.body)
		).toEqual(['Cello']);
		expect(
			world.db
				.select()
				.from(contactField)
				.all()
				.map((one) => one.value)
		).toEqual(['2. Klasse (2026/27)']);
		// The birthday lands in the profile, never as a date (ADR-152).
		expect(world.db.select().from(importantDate).all()).toEqual([]);
		const people = Object.fromEntries(
			world.db
				.select()
				.from(contact)
				.all()
				.map((one) => [one.id, one])
		);
		expect([
			people.tom?.birthDate,
			people.tom?.birthDatePrecision,
			people.lea?.birthYearEstimate,
			Boolean(people.mia?.isDeceased),
			people.mia?.deathDate
		]).toEqual(['--03-04', 'month_day', '2019', true, '2026-12-01']);
	});

	it('person_archive and person_restore, each saying what it was before', async () => {
		const archivedAt = () =>
			world.db.select().from(contact).where(eq(contact.id, 'tom')).get()?.archivedAt ?? null;
		const tom = (action: string) => [{ key: 'a', action, personId: 'tom' }];
		const { proposed } = await both(tom('person_archive'));
		expect(proposed.changes[0]).toEqual({
			key: 'a',
			action: 'person_archive',
			person: { id: 'tom', name: 'Tom Huber' },
			fields: [{ name: 'archived', before: null, after: 'archived' }],
			effects: [],
			risk: 'changes'
		});
		expect(archivedAt()).not.toBeNull();
		// No list shows them any more, and a restore still finds them; any other change does not.
		expect(await refusal([{ key: 'n', action: 'note_add', personId: 'tom', text: 'x' }])).toBe(
			'Change n: no person the member sees has the id tom'
		);
		const back = await both(tom('person_restore'));
		expect(back.proposed.changes[0]).toMatchObject({
			fields: [{ name: 'archived', before: 'archived', after: null }],
			risk: 'changes'
		});
		expect(archivedAt()).toBeNull();
		await undoChanges(deps, actor, { changeSetId: back.proposed.proposalId });
		expect(archivedAt()).not.toBeNull();
	});

	it('person_archive of somebody only another member sees is refused', async () => {
		expect(await refusal([{ key: 'e', action: 'person_archive', personId: 'eva' }])).toBe(
			'Change e: no person the member sees has the id eva'
		);
	});

	it('gift_wish with a giver and co-givers, gift_given, and given from an open idea', async () => {
		await both([
			onLea('w', 'gift_wish', { text: 'Kite', otherId: 'tom', coGiverIds: ['mia', 'lea', 'tom'] }),
			onLea('g', 'gift_given', { text: 'Book', day: '2026-12-24', occasion: 'christmas' })
		]);
		const gifts = world.db.select().from(gift).all();
		expect(
			gifts.map((one) => [one.title, one.state, one.givenOn, one.occasion, one.giverContactId])
		).toEqual([
			['Kite', 'idea', null, null, 'tom'],
			['Book', 'given', '2026-12-24', 'christmas', null]
		]);
		expect(
			world.db
				.select()
				.from(giftCoGiver)
				.all()
				.map((one) => one.contactId)
		).toEqual(['mia']);
		const kite = gifts[0]?.id ?? '';
		await both([onLea('b', 'gift_bought', { recordId: kite, place: 'Attic', value: 30 })]);
		expect(world.db.select().from(gift).where(eq(gift.id, kite)).get()).toMatchObject({
			state: 'bought',
			storedAt: 'Attic',
			value: 30
		});
		await both([onLea('x', 'gift_given', { recordId: kite })]);
		expect(world.db.select().from(gift).where(eq(gift.id, kite)).get()).toMatchObject({
			state: 'given',
			givenOn: today
		});
	});

	it('todo_add, outing_add by day and by month, yearly_date_add', async () => {
		await both([
			onLea('t', 'todo_add', { text: 'Call', day: '2027-01-05' }),
			onLea('o', 'outing_add', { text: 'Zoo', day: '2027-02-01' }),
			onLea('p', 'outing_add', { text: 'Lake', month: '2027-06' }),
			onLea('d', 'yearly_date_add', { dateKind: 'custom', text: 'Name day', day: '--06-12' }),
			onLea('a', 'yearly_date_add', { dateKind: 'anniversary', day: '2010-05-01' })
		]);
		expect(
			world.db
				.select()
				.from(todo)
				.all()
				.map((one) => [one.title, one.dueOn])
		).toEqual([['Call', '2027-01-05']]);
		expect(
			world.db
				.select()
				.from(plan)
				.all()
				.map((one) => [one.title, one.whenKind, one.whenOn])
		).toEqual([
			['Zoo', 'on_date', '2027-02-01'],
			['Lake', 'in_month', '2027-06']
		]);
		expect(
			world.db
				.select()
				.from(importantDate)
				.all()
				.map((one) => [one.kind, one.label, one.date])
		).toEqual([
			['custom', 'Name day', '--06-12'],
			['anniversary', null, '2010-05-01']
		]);
	});

	it('todo_done, outing_done, and each removal of a record', async () => {
		const { todoId } = await handlers['todo.add'](actor, add.todo('Call').payload);
		const { todoId: gone } = await handlers['todo.add'](actor, add.todo('Old').payload);
		const { planId } = await handlers['plan.add'](actor, add.plan('Zoo').payload);
		const { planId: off } = await handlers['plan.add'](actor, add.plan('Lake').payload);
		const { giftId } = await handlers['gift.add'](actor, add.gift('Kite').payload);
		const { noteId } = await handlers['note.add'](actor, add.note('Old').payload);
		const { dateId } = await handlers['date.add'](actor, add.date().payload);
		const changes = [
			onLea('td', 'todo_done', { recordId: todoId }),
			onLea('tr', 'todo_remove', { recordId: gone }),
			onLea('od', 'outing_done', { recordId: planId }),
			onLea('or', 'outing_remove', { recordId: off }),
			onLea('gr', 'gift_remove', { recordId: giftId }),
			onLea('nr', 'note_remove', { recordId: noteId }),
			onLea('dr', 'yearly_date_remove', { recordId: dateId })
		];
		const { proposed } = await both(changes);
		expect(proposed.changes.map((one) => [one.key, one.risk])).toEqual([
			['td', 'changes'],
			['tr', 'removes'],
			['od', 'changes'],
			['or', 'removes'],
			['gr', 'removes'],
			['nr', 'removes'],
			['dr', 'removes']
		]);
		expect(
			world.db
				.select()
				.from(todo)
				.all()
				.map((one) => [one.title, one.doneAt !== null])
		).toEqual([['Call', true]]);
		expect(
			world.db
				.select()
				.from(plan)
				.all()
				.map((one) => [one.title, one.doneAt !== null])
		).toEqual([['Zoo', true]]);
		expect([
			world.db.select().from(gift).all(),
			world.db.select().from(note).all(),
			world.db.select().from(importantDate).all()
		]).toEqual([[], [], []]);
	});

	it('rename, contact_set added, edited and as a job, contact_remove of a field and of the job', async () => {
		const { fieldId } = await handlers['field.add'](actor, {
			contactId: 'tom',
			kind: 'phone',
			label: null,
			value: '079 111 22 33'
		});
		const { proposed } = await both([
			{ key: 'r', action: 'rename', personId: 'tom', lastName: 'Keller', formerName: 'Huber' },
			{
				key: 'e',
				action: 'contact_set',
				personId: 'tom',
				kind: 'phone',
				text: '079 999 88 77',
				recordId: fieldId
			},
			onLea('m', 'contact_set', { kind: 'email', text: 'lea@example.test', label: 'Home' }),
			onLea('j', 'contact_set', { kind: 'job', title: 'Baker', company: 'Beck' })
		]);
		expect(proposed.changes[0]?.fields).toEqual([
			{ name: 'lastName', before: 'Huber', after: 'Keller' },
			{ name: 'formerName', before: null, after: 'Huber' }
		]);
		expect(proposed.changes[1]?.fields[0]).toEqual({
			name: 'phone',
			before: '079 111 22 33',
			after: '079 999 88 77'
		});
		const people = () =>
			Object.fromEntries(
				world.db
					.select()
					.from(contact)
					.all()
					.map((one) => [one.id, one])
			);
		expect([
			people().tom?.lastName,
			people().tom?.formerName,
			people().lea?.jobTitle,
			people().lea?.company
		]).toEqual(['Keller', 'Huber', 'Baker', 'Beck']);
		expect(
			world.db
				.select()
				.from(contactField)
				.all()
				.map((one) => [one.contactId, one.kind, one.value])
		).toEqual([
			['tom', 'phone', '079 999 88 77'],
			['lea', 'email', 'lea@example.test']
		]);
		const email =
			world.db.select().from(contactField).where(eq(contactField.kind, 'email')).get()?.id ?? '';
		await both([
			onLea('f', 'contact_remove', { recordId: email }),
			onLea('x', 'contact_remove', { kind: 'job' })
		]);
		expect([
			world.db.select().from(contactField).all().length,
			people().lea?.jobTitle,
			people().lea?.company
		]).toEqual([1, null, null]);
	});

	it('relation_set adds and changes a link, relation_ended ends it, relation_remove takes it off', async () => {
		const { proposed } = await both([
			onLea('s', 'relation_set', { otherId: 'tom', relation: 'friend' })
		]);
		expect(proposed.changes[0]?.effects).toEqual([{ type: 'bothPages', otherId: 'tom' }]);
		const links = () =>
			world.db
				.select()
				.from(relationship)
				.all()
				.map((one) => [one.typeId, one.status, one.untilDate]);
		expect(links()).toEqual([['friend', 'current', null]]);
		const again = await propose([
			onLea('s', 'relation_set', { otherId: 'tom', relation: 'friend' })
		]);
		expect(again.changes[0]?.effects[0]).toEqual({ type: 'onRecord' });
		await both([onLea('e', 'relation_ended', { otherId: 'tom', day: '2026-12-01' })]);
		expect(links()).toEqual([['friend', 'former', '2026-12-01']]);
		await both([onLea('r', 'relation_remove', { otherId: 'tom' })]);
		expect(links()).toEqual([]);
		expect(await refusal([onLea('r', 'relation_remove', { otherId: 'tom' })])).toBe(
			'Change r: no link between them to change'
		);
	});

	it('circle_join and circle_leave by id, tag_add and tag_remove by an existing name', async () => {
		await handlers['circle.join'](actor, { contactId: 'tom', circleName: 'Chor', role: null });
		await handlers['tag.assign'](actor, { contactId: 'tom', name: 'Musik', color: null });
		const [circle] = world.db.select().from(schema.circle).all();
		const circleId = circle?.id ?? '';
		await both([onLea('c', 'circle_join', { circleId }), onLea('t', 'tag_add', { tag: '#musik' })]);
		const memberships = () =>
			world.db
				.select()
				.from(circleMembership)
				.all()
				.map((one) => one.contactId)
				.sort();
		const tagged = () =>
			world.db
				.select()
				.from(contactTag)
				.all()
				.map((one) => one.contactId)
				.sort();
		expect([memberships(), tagged()]).toEqual([
			['lea', 'tom'],
			['lea', 'tom']
		]);
		await both([
			onLea('c', 'circle_leave', { circleId }),
			onLea('t', 'tag_remove', { tag: 'Musik' })
		]);
		expect([memberships(), tagged()]).toEqual([['tom'], ['tom']]);
	});

	it('person_add, named by the other changes of the same proposal, with the id it got in the answer', async () => {
		const { proposed, confirmed } = await both([
			{
				key: 'p',
				action: 'person_add',
				newKey: 'zoe',
				firstName: 'Zoe',
				lastName: 'Keller',
				nickname: 'Zo'
			},
			{ key: 'n', action: 'note_add', personId: 'new:zoe', text: 'Sings' },
			onLea('g', 'gift_wish', { text: 'Kite', otherId: 'new:zoe' }),
			{ key: 'm', action: 'moment_add', personIds: ['new:zoe', 'lea'], text: 'Met Zoe' }
		]);
		expect(proposed.changes[0]).toMatchObject({
			person: { id: 'new:zoe', name: 'Zoe Keller' },
			risk: 'adds'
		});
		const zoe = world.db.select().from(contact).where(eq(contact.firstName, 'Zoe')).get();
		if (!zoe) throw new Error('Zoe was not added');
		expect(zoe.nickname).toBe('Zo');
		expect(confirmed).toMatchObject({
			done: [
				{ key: 'p', personId: zoe.id },
				{ key: 'n', personId: zoe.id },
				{ key: 'g' },
				{ key: 'm', personId: zoe.id }
			]
		});
		expect(
			world.db
				.select()
				.from(note)
				.all()
				.map((one) => one.contactId)
		).toEqual([zoe.id]);
		expect(
			world.db
				.select()
				.from(gift)
				.all()
				.map((one) => one.giverContactId)
		).toEqual([zoe.id]);
		expect(
			world.db
				.select()
				.from(journalEntry)
				.all()
				.map((one) => one.contactId)
		).toEqual([zoe.id]);
	});
});

describe('a gift with a giver for another member (§2.28.10)', () => {
	const U1 = { id: 'u1', householdId: 'h1' };
	const U2 = { id: 'u2', householdId: 'h1' };
	const titlesFor = async (viewer: typeof U1) =>
		(await createDrizzleGiftRepository(world.db).listForContactVisibleTo(viewer, 'lea')).map(
			({ title }) => title
		);
	const own = (contactId: string, member: string) =>
		world.db
			.update(schema.user)
			.set({ selfContactId: contactId })
			.where(eq(schema.user.id, member))
			.run();
	const bike = { text: 'Bike', otherId: 'mia' };

	it('is kept from that member, and the proposal says so', async () => {
		own('lea', 'u2');
		const { proposed } = await both([onLea('w', 'gift_wish', bike)]);
		expect(proposed.changes[0]?.effects).toEqual([{ type: 'surprise' }]);
		expect(await titlesFor(U2)).toEqual([]);
		expect(await titlesFor(U1)).toEqual(['Bike']);
	});

	it('is kept from them when the household gives with others, or on a day to come', async () => {
		own('lea', 'u2');
		await both([
			onLea('w', 'gift_wish', { text: 'Tent', coGiverIds: ['mia'] }),
			onLea('g', 'gift_given', { ...bike, day: '2026-12-24' })
		]);
		expect(await titlesFor(U2)).toEqual([]);
		expect(await titlesFor(U1)).toHaveLength(2);
	});

	it.each([
		['a wish nobody is named for', 'gift_wish', { text: 'Bike' }],
		['a gift given by today', 'gift_given', { ...bike, day: today }]
	])('%s stays open to them', async (_, action, fields) => {
		own('lea', 'u2');
		const { proposed } = await both([onLea('w', action, fields)]);
		expect(proposed.changes[0]?.effects).toEqual([]);
		expect(await titlesFor(U2)).toEqual(['Bike']);
	});

	it('is no surprise on the member’s own person, on nobody’s, or when private', async () => {
		const plain = await both([onLea('w', 'gift_wish', bike)]);
		expect(plain.proposed.changes[0]?.effects).toEqual([]);
		expect(await titlesFor(U2)).toEqual(['Bike']);
		own('lea', 'u1');
		const mine = await both([onLea('w', 'gift_wish', { ...bike, text: 'Tent' })]);
		expect(mine.proposed.changes[0]?.effects).toEqual([]);
		expect(await titlesFor(U1)).toEqual(expect.arrayContaining(['Bike', 'Tent']));
		own('mia', 'u1');
		own('lea', 'u2');
		const hidden = await both([
			onLea('w', 'gift_wish', { ...bike, text: 'Ring', visibility: 'private' })
		]);
		expect(hidden.proposed.changes[0]?.effects).toEqual([]);
		expect(await titlesFor(U2)).toEqual(expect.not.arrayContaining(['Ring']));
	});
});

describe('a gift for several with a giver (§2.25.11, §2.28.10)', () => {
	const several = { key: 'g', action: 'gift_group', personIds: ['lea', 'tom'], text: 'Kite' };
	const own = (contactId: string, member: string) =>
		world.db
			.update(schema.user)
			.set({ selfContactId: contactId })
			.where(eq(schema.user.id, member))
			.run();
	const groupId = async () => world.db.select().from(schema.giftGroup).all()[0]!.id;
	const stored = () =>
		world.db
			.select()
			.from(gift)
			.all()
			.map((g) => [g.contactId, g.giverContactId, g.hiddenFromRecipient])
			.sort();

	it('writes the giver on each gift and shows it', async () => {
		const { proposed } = await both([{ ...several, otherId: 'mia' }]);
		expect(proposed.changes[0]?.fields.map((f) => f.name)).toEqual(['title', 'with', 'from']);
		expect(stored()).toEqual([
			['lea', 'mia', 0],
			['tom', 'mia', 0]
		]);
		expect(world.db.select().from(giftCoGiver).all()).toEqual([]);
	});

	it('writes those giving with them, but none it is for', async () => {
		world.db
			.insert(contact)
			.values({ id: 'oma', householdId: 'h1', createdBy: 'u1', displayName: 'Oma' })
			.run();
		await both([{ ...several, otherId: 'mia', coGiverIds: ['tom', 'oma'] }]);
		expect(
			world.db
				.select()
				.from(giftCoGiver)
				.all()
				.map((g) => g.contactId)
		).toEqual(['oma', 'oma']);
	});

	it('is kept from the members it is for', async () => {
		own('lea', 'u2');
		const { proposed } = await both([{ ...several, otherId: 'mia' }]);
		expect(proposed.changes[0]?.effects).toEqual([{ type: 'surprise' }]);
		expect(stored().map(([, , hidden]) => hidden)).toEqual([1, 1]);
	});

	it('is no surprise where one of them is the asker: nobody keeps it from themselves', async () => {
		own('lea', 'u2');
		own('tom', 'u1');
		const { proposed } = await both([{ ...several, otherId: 'mia' }]);
		expect(proposed.changes[0]?.effects).toEqual([]);
		expect(stored().map(([, , hidden]) => hidden)).toEqual([0, 0]);
	});

	it('lets the giver of its ideas be set later, never by the member it is kept from', async () => {
		own('lea', 'u2');
		await both([several]);
		await handlers['giftGroup.assignGiver'](
			actor,
			{ groupId: await groupId(), giver: { contactId: 'mia' }, hiddenFromRecipient: true },
			0
		);
		expect(stored()).toEqual([
			['lea', 'mia', 1],
			['tom', 'mia', 1]
		]);
		const theirs = handlers['giftGroup.assignGiver'](
			other,
			{ groupId: await groupId(), giver: { household: true } },
			0
		);
		await expect(theirs).rejects.toBeInstanceOf(GiftGoneError);
	});

	it('refuses a giver who is one of those it is for, and one out of view', async () => {
		expect(await refusal([{ ...several, otherId: 'tom' }])).toBe(
			'Change g: a gift is not given by the one it is for'
		);
		expect(await refusal([{ ...several, otherId: 'eva' }])).not.toBeNull();
		expect(stored()).toEqual([]);
	});
});

describe('own moments, notes, a description and a gender (§2.28.16)', () => {
	const moment = (id: string, createdBy = 'u1', visibility: 'shared' | 'private' = 'shared') => {
		const entryDate = createdBy === 'u1' ? '2026-12-20' : '2026-12-19';
		world.db
			.insert(journalEntry)
			.values({
				...{ id, householdId: 'h1', contactId: 'lea', createdBy, visibility },
				...{ entryDate, body: 'At the cinema', subjectKey: 'lea' }
			})
			.run();
	};
	const someNote = (id: string, createdBy = 'u1', visibility: 'shared' | 'private' = 'shared') =>
		world.db
			.insert(note)
			.values({
				...{ id, householdId: 'h1', contactId: 'lea', createdBy, visibility },
				...{ title: 'Music', body: 'Plays the cello' }
			})
			.run();
	const momentsNow = () => world.db.select().from(journalEntry).all();
	const lea = () => world.db.select().from(contact).where(eq(contact.id, 'lea')).get();

	it('moment_change says the text before and after, and undo brings it back', async () => {
		moment('m1');
		const change = onLea('m', 'moment_change', { recordId: 'm1', text: 'At the theatre' });
		const { proposed, confirmed } = await both([change]);
		expect(proposed.changes).toMatchObject([
			{
				action: 'moment_change',
				fields: [{ name: 'text', before: 'At the cinema', after: 'At the theatre' }],
				risk: 'changes'
			}
		]);
		expect(momentsNow().map(({ body }) => body)).toEqual(['At the theatre']);
		if (!('changeSetId' in confirmed)) throw new Error('not applied');
		await undoChanges(deps, actor, { changeSetId: String(confirmed.changeSetId) });
		expect(momentsNow().map(({ body }) => body)).toEqual(['At the cinema']);
	});

	it('moment_remove names the moment as a removal, and only a kept one is taken off', async () => {
		moment('m1');
		const { proposed } = await both([onLea('m', 'moment_remove', { recordId: 'm1' })]);
		expect(proposed.changes).toMatchObject([{ action: 'moment_remove', risk: 'removes' }]);
		expect(JSON.stringify(proposed.changes)).toContain('At the cinema');
		expect(momentsNow()).toEqual([]);
	});

	it('moment_remove is refused where the moment holds a photo, its own or from Immich', async () => {
		const reason = 'Change m: the moment holds photos; it is removed on its page only';
		const remove = [onLea('m', 'moment_remove', { recordId: 'm1' })];
		moment('m1');
		world.db
			.insert(schema.journalImmichPhoto)
			.values({ journalEntryId: 'm1', assetId: 'a1' })
			.run();
		expect(await refusal(remove)).toBe(reason);
		world.db.delete(schema.journalImmichPhoto).run();
		expect(await refusal(remove)).toBeNull();
		world.db
			.insert(schema.photo)
			.values({
				...{ id: 'p1', householdId: 'h1', createdBy: 'u1', contactId: 'lea' },
				...{ journalEntryId: 'm1', filePath: 'a', thumbPath: 'b', mime: 'image/webp' }
			})
			.run();
		expect(await refusal(remove)).toBe(reason);
		// Its text may still be corrected.
		const correct = onLea('m', 'moment_change', { recordId: 'm1', text: 'x' });
		expect(await refusal([correct])).toBeNull();
	});

	it('note_change keeps the title of the note', async () => {
		someNote('n1');
		const change = onLea('n', 'note_change', { recordId: 'n1', text: 'Plays the violin' });
		const { proposed } = await both([change]);
		expect(proposed.changes).toMatchObject([{ action: 'note_change', risk: 'changes' }]);
		expect(
			world.db
				.select()
				.from(note)
				.all()
				.map(({ title, body }) => [title, body])
		).toEqual([['Music', 'Plays the violin']]);
	});

	it('refuses somebody else’s moment and note, and one the member does not see', async () => {
		moment('theirs', 'u2');
		moment('hidden', 'u2', 'private');
		someNote('theirNote', 'u2');
		someNote('hiddenNote', 'u2', 'private');
		const cases = [
			['moment_change', 'theirs', 'hidden', { text: 'x' }],
			['moment_remove', 'theirs', 'hidden', {}],
			['note_change', 'theirNote', 'hiddenNote', { text: 'x' }]
		] as const;
		for (const [action, seen, unseen, more] of cases) {
			expect(await refusal([onLea('k', action, { recordId: seen, ...more })])).toBe(
				'Change k: only the person who wrote it can change or remove it'
			);
			expect(await refusal([onLea('k', action, { recordId: unseen, ...more })])).toBe(
				`Change k: no record the member sees has the id ${unseen}`
			);
		}
	});

	it('marks a change to the member’s own private moment and note as private', async () => {
		moment('m1', 'u1', 'private');
		someNote('n1', 'u1', 'private');
		const { changes } = await propose([
			onLea('m', 'moment_change', { recordId: 'm1', text: 'x' }),
			onLea('n', 'note_change', { recordId: 'n1', text: 'x' })
		]);
		expect(changes.map((one) => one.private)).toEqual([true, true]);
	});

	it('describe and gender_set are corrections, also where nothing is on record yet', async () => {
		const { proposed } = await both([
			onLea('d', 'describe', { text: 'Neighbour' }),
			onLea('g', 'gender_set', { gender: 'female' })
		]);
		expect(proposed.changes.map(({ risk }) => risk)).toEqual(['changes', 'changes']);
		expect(lea()).toMatchObject({ description: 'Neighbour', gender: 'female' });
		// What *Sort it out* shows as the value before.
		const viewer = { id: 'u1', householdId: 'h1' };
		expect(await deps.changeSets.reads.facts.recordedPerson(viewer, 'lea')).toMatchObject({
			description: 'Neighbour',
			gender: 'female'
		});
		const again = await propose([
			onLea('d', 'describe', { text: 'Colleague' }),
			onLea('g', 'gender_set', { gender: 'female' })
		]);
		expect(again.changes[0]?.fields).toEqual([
			{ name: 'description', before: 'Neighbour', after: 'Colleague' }
		]);
		expect(again.changes[1]?.effects).toEqual([{ type: 'onRecord' }]);
	});

	it('gender_set takes only the genders Stella has', async () => {
		expect(await refusal([onLea('g', 'gender_set', { gender: 'woman' })])).toStartWith(
			'Change g does not fit: gender: '
		);
	});
});

describe('circles: make, rename and a role (§2.28.16)', () => {
	const circles = () => world.db.select().from(schema.circle).all();
	const memberOf = async (name = 'Chor') => {
		await handlers['circle.join'](actor, { contactId: 'tom', circleName: name, role: null });
		return circles().find((one) => one.name === name)?.id ?? '';
	};
	const roleOf = (contactId: string) =>
		world.db
			.select()
			.from(circleMembership)
			.all()
			.find((one) => one.contactId === contactId)?.role;

	it('circle_create is an addition about nobody, and undo takes the circle away again', async () => {
		const { proposed, confirmed } = await both([
			{ key: 'c', action: 'circle_create', text: 'Hiking group' }
		]);
		expect(proposed.changes).toMatchObject([
			{
				...{ action: 'circle_create', risk: 'adds', person: { id: '', name: '' } },
				fields: [{ name: 'circle', before: null, after: 'Hiking group' }]
			}
		]);
		expect(circles().map(({ name }) => name)).toEqual(['Hiking group']);
		if (!('changeSetId' in confirmed)) throw new Error('not applied');
		await undoChanges(deps, actor, { changeSetId: String(confirmed.changeSetId) });
		expect(circles()).toEqual([]);
	});

	it('circle_create finds the name taken, in any case, and writes nothing', async () => {
		await memberOf();
		const proposed = await propose([{ key: 'c', action: 'circle_create', text: ' chor ' }]);
		expect(proposed.changes[0]?.effects).toEqual([{ type: 'onRecord' }]);
		const answer = await confirm(proposed.proposalId, ['c']);
		expect(JSON.stringify(answer)).toContain('on record');
		expect(circles()).toHaveLength(1);
	});

	it('circle_rename shows the old name, renames, and undo brings the old one back', async () => {
		const circleId = await memberOf();
		const { proposed, confirmed } = await both([
			{ key: 'r', action: 'circle_rename', circleId, text: 'Kirchenchor' }
		]);
		expect(proposed.changes).toMatchObject([
			{
				risk: 'changes',
				fields: [{ name: 'circle', before: 'Chor', after: 'Kirchenchor' }]
			}
		]);
		expect(circles().map(({ name }) => name)).toEqual(['Kirchenchor']);
		if (!('changeSetId' in confirmed)) throw new Error('not applied');
		await undoChanges(deps, actor, { changeSetId: String(confirmed.changeSetId) });
		expect(circles().map(({ name }) => name)).toEqual(['Chor']);
	});

	it('circle_rename to the name it has is on record, and an unseen circle is refused', async () => {
		const circleId = await memberOf();
		const same = await propose([{ key: 'r', action: 'circle_rename', circleId, text: 'Chor' }]);
		expect(same.changes[0]?.effects).toEqual([{ type: 'onRecord' }]);
		world.db
			.insert(schema.circle)
			.values({
				...{ id: 'hidden', name: 'Geheim', householdId: 'h1', createdBy: 'u2' },
				visibility: 'private'
			})
			.run();
		const refused = await refusal([
			{ key: 'r', action: 'circle_rename', circleId: 'hidden', text: 'Offen' }
		]);
		expect(refused).toBe('Change r: no circle the member sees has the id hidden');
	});

	it('circle_role sets the role of a member, shows the one it replaces, and undo restores it', async () => {
		const circleId = await memberOf();
		await handlers['circle.setRole'](actor, { contactId: 'tom', circleId, role: 'Cashier' });
		const { proposed, confirmed } = await both([
			{ key: 'k', action: 'circle_role', personId: 'tom', circleId, text: 'Conductor' }
		]);
		expect(proposed.changes[0]?.fields).toEqual([
			{ name: 'role', before: 'Cashier', after: 'Conductor' },
			{ name: 'circle', before: null, after: 'Chor' }
		]);
		expect(roleOf('tom')).toBe('Conductor');
		if (!('changeSetId' in confirmed)) throw new Error('not applied');
		await undoChanges(deps, actor, { changeSetId: String(confirmed.changeSetId) });
		expect(roleOf('tom')).toBe('Cashier');
	});

	it('circle_role is refused for somebody who is not in the circle, and for an unseen circle', async () => {
		const circleId = await memberOf();
		expect(
			await refusal([{ key: 'k', action: 'circle_role', personId: 'mia', circleId, text: 'Boss' }])
		).toBe('Change k: the person is not in the circle Chor');
		expect(
			await refusal([
				{ key: 'k', action: 'circle_role', personId: 'tom', circleId: 'nope', text: 'Boss' }
			])
		).toBe('Change k: no circle the member sees has the id nope');
	});

	it('circle_role with the role the person has is on record', async () => {
		const circleId = await memberOf();
		await handlers['circle.setRole'](actor, { contactId: 'tom', circleId, role: 'Cashier' });
		const proposed = await propose([
			{ key: 'k', action: 'circle_role', personId: 'tom', circleId, text: 'Cashier' }
		]);
		expect(proposed.changes[0]?.effects).toEqual([{ type: 'onRecord' }]);
	});

	it('fields it does not know are refused, naming the change', async () => {
		expect(
			await refusal([{ key: 'c', action: 'circle_create', text: 'X', personId: 'tom' }])
		).toStartWith('Change c does not fit');
		expect(await refusal([{ key: 'r', action: 'circle_rename', text: 'X' }])).toStartWith(
			'Change r does not fit: circleId'
		);
	});
});
