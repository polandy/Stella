import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { createTranslator } from '../../i18n/translate';
import type { CommandDeps, CommandReceipt } from '../domain/commands/dispatch';
import { MomentNeedsPersonError, type CapturedMoment } from '../domain/moments/moments';
import { RelationshipsRefusedError } from '../domain/relationships/add-many';
import { phrase } from '../../i18n/phrase';
import { COMMAND_SCHEMA_VERSION, MAX_COMMAND_BATCH } from '../../commands/commands';
import { readBatch, receiveQueued } from './receive';

// A command that cannot be read or may not be queued is refused on its own (docs/dev/04 §4.11.2); the rest of the batch is still applied, in order.

const t = createTranslator('en');
const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const captured: CapturedMoment = {
	entryId: 'e1',
	anchorContactId: 'julia',
	mentionedContactIds: [],
	createdContactIds: [],
	linkSuggestion: null
};

const result = { ...captured, visibility: 'shared' as const };

const ids = [
	'01K6A5ZQ3V9W8X7Y6Z5A4B3C21',
	'01K6A5ZQ3V9W8X7Y6Z5A4B3C22',
	'01K6A5ZQ3V9W8X7Y6Z5A4B3C23'
];
const moment = (id: string, body = 'Coffee with @Julia') => ({
	id,
	type: 'moment.capture',
	payload: { body, entryDate: '2026-09-27', visibility: 'shared', newPeople: [] },
	issuedAt: 500
});

function fakes() {
	const receipts = new Map<string, CommandReceipt>();
	const bodies: string[] = [];
	const deps: CommandDeps = {
		clock: { now: () => 1_000 },
		receipts: {
			async find(id) {
				return receipts.get(id) ?? null;
			},
			async claim(r) {
				const existing = receipts.get(r.id);
				if (existing) return existing;
				receipts.set(r.id, { ...r, status: 'pending', result: null });
				return null;
			},
			async reclaim() {
				return false;
			},
			async complete(id, result) {
				Object.assign(receipts.get(id)!, { status: 'applied', result });
			},
			async release(id) {
				receipts.delete(id);
			},
			async pruneBefore() {
				return 0;
			}
		},
		handlers: {
			'moment.capture': async (_actor, payload) => {
				if (payload.body.includes('nobody')) throw new MomentNeedsPersonError();
				if (payload.body.includes('crash')) throw new Error('disk full');
				bodies.push(payload.body);
				return { ...captured, visibility: payload.visibility };
			},
			'moment.photo': async () => 'photo',
			'note.add': async () => ({ noteId: 'n' }),
			'journal.edit': async () => ({ entryId: 'e' }),
			'journal.remove': async () => ({ entryId: 'e' }),
			'note.edit': async () => ({ noteId: 'n' }),
			'contact.describe': async () => ({ contactId: 'c' }),
			'contact.setGender': async () => ({ contactId: 'c' }),
			'circle.create': async () => ({ circleId: 'k' }),
			'circle.rename': async () => ({ circleId: 'k' }),
			'circle.setRole': async () => ({ circleId: 'k' }),
			'interaction.log': async () => ({ interactionId: 'i' }),
			'gift.add': async () => ({ giftId: 'g' }),
			'gift.edit': async () => ({ giftId: 'g' }),
			'gift.markGiven': async () => ({ giftId: 'g' }),
			'gift.markBought': async () => ({ giftId: 'g' }),
			'gift.assign': async () => ({ giftId: 'g' }),
			'gift.move': async () => ({ giftId: 'g' }),
			'gift.answerWhen': async () => ({ giftId: 'g' }),
			'gift.remove': async () => ({ giftId: 'g' }),
			'giftGroup.add': async () => ({ groupId: 'gg', giftIds: [], skipped: [] }),
			'giftGroup.addRecipients': async () => ({ groupId: 'gg', giftIds: [], skipped: [] }),
			'giftGroup.edit': async () => ({ groupId: 'gg', giftIds: [], kept: [] }),
			'giftGroup.assignGiver': async () => ({ groupId: 'gg', giftIds: [] }),
			'giftGroup.markBought': async () => ({ groupId: 'gg', giftIds: [] }),
			'giftGroup.dissolve': async () => ({ groupId: 'gg', giftIds: [] }),
			'giftGroup.detach': async () => ({ groupId: 'gg', giftId: 'g' }),
			'giftGroup.removeOpen': async () => ({ groupId: 'gg', giftIds: [] }),
			'stock.add': async () => ({ stockItemId: 's', raisedBy: null }),
			'stock.edit': async () => ({ stockItemId: 's' }),
			'stock.remove': async () => ({ stockItemId: 's' }),
			'stock.assign': async () => ({ giftIds: ['g'] }),
			'stock.pictureFor': async () => ({ stockItemId: 's', raisedBy: null }),
			'stock.photo': async () => 'photo',
			'stock.photoRemove': async () => ({ stockItemId: 's' }),
			'todo.add': async () => ({ todoId: 't' }),
			'todo.tick': async () => ({ todoId: 't' }),
			'todo.edit': async () => ({ todoId: 't' }),
			'todo.untick': async () => ({ todoId: 't' }),
			'todo.remove': async () => ({ todoId: 't' }),
			'plan.add': async () => ({ planId: 'p' }),
			'plan.book': async () => ({ planId: 'p' }),
			'plan.done': async () => ({ planId: 'p' }),
			'plan.edit': async () => ({ planId: 'p' }),
			'plan.unbook': async () => ({ planId: 'p' }),
			'plan.reopen': async () => ({ planId: 'p' }),
			'plan.answerWhen': async () => ({ planId: 'p' }),
			'plan.again': async () => ({ planId: 'p' }),
			'plan.remove': async () => ({ planId: 'p' }),
			'tag.assign': async () => ({ tagId: 't' }),
			'circle.join': async () => ({ circleId: 'c' }),
			'relationship.add': async () => ({ relationshipId: 'r' }),
			'relationship.addMany': async (_actor, payload) => {
				if (payload.description === 'refuse otto') {
					throw new RelationshipsRefusedError([
						{
							targetId: 'otto',
							targetName: 'Otto Meier',
							reason: phrase('errors.relationship.duplicate')
						}
					]);
				}
				return { relationshipIds: ['r1', 'r2'] };
			},
			'contact.add': async () => ({ contactId: 'c' }),
			'journal.write': async () => ({
				entryId: 'e',
				anchorContactId: 'c',
				visibility: 'shared' as const
			}),
			'field.add': async () => ({ fieldId: 'f' }),
			'date.add': async () => ({ dateId: 'd' }),
			'contact.birthEstimate': async () => ({ contactId: 'c' }),
			'contact.editName': async () => ({ contactId: 'c' }),
			'contact.setJob': async () => ({ contactId: 'c' }),
			'contact.setDeath': async () => ({ contactId: 'c' }),
			'contact.setBirthday': async () => ({ contactId: 'c' }),
			'contact.archive': async () => ({ contactId: 'c' }),
			'contact.restore': async () => ({ contactId: 'c' }),
			'contact.remove': async () => ({ contactId: 'c' }),
			'contact.merge': async () => ({ contactId: 'c' }),
			'field.edit': async () => ({ fieldId: 'f' }),
			'field.remove': async () => ({ fieldId: 'f' }),
			'note.remove': async () => ({ noteId: 'n' }),
			'date.remove': async () => ({ dateId: 'd' }),
			'home.changeLine': async () => ({ homeId: 'h', changedFor: 1 }),
			'relationship.edit': async () => ({ relationshipId: 'r' }),
			'relationship.remove': async () => ({ relationshipId: 'r' }),
			'circle.leave': async () => ({ circleId: 'k' }),
			'tag.remove': async () => ({ tagId: 't' }),
			'gallery.add': async () => ({ contactId: 'c', visibility: 'shared' as const }),
			'gallery.photo': async () => 'photo',
			'circleGallery.add': async () => ({
				circleId: 'k',
				role: null,
				visibility: 'shared' as const
			}),
			'circleGallery.photo': async () => 'photo'
		}
	};
	return { deps, bodies };
}

// The spy keeps the logged failures off a green run's stderr and lets each case assert them.
let logged: unknown[][];
let errorSpy: ReturnType<typeof spyOn>;
beforeEach(() => {
	logged = [];
	errorSpy = spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
		logged.push(args);
	});
});
afterEach(() => errorSpy.mockRestore());

describe('receiveQueued', () => {
	it('applies each command in the order sent and answers each', async () => {
		const f = fakes();
		const answers = await receiveQueued(f.deps, actor, t, [
			moment(ids[0], 'first @Julia'),
			moment(ids[1], 'second @Julia')
		]);

		expect(answers).toEqual([
			{ id: ids[0], status: 'applied', result },
			{ id: ids[1], status: 'applied', result }
		]);
		expect(f.bodies).toEqual(['first @Julia', 'second @Julia']);
	});

	it('says when a command was already applied, so a phone can tell a resend from a first save', async () => {
		const f = fakes();
		await receiveQueued(f.deps, actor, t, [moment(ids[0], 'once @Julia')]);
		const [again] = await receiveQueued(f.deps, actor, t, [moment(ids[0], 'once @Julia')]);

		expect(again).toEqual({ id: ids[0], status: 'applied', result, repeated: true });
		expect(f.bodies).toEqual(['once @Julia']);
	});

	it('refuses one command in the member’s words and still applies the others', async () => {
		const f = fakes();
		const answers = await receiveQueued(f.deps, actor, t, [
			moment(ids[0], 'nobody here'),
			moment(ids[1], 'after @Julia')
		]);

		expect(answers[0]).toEqual({
			id: ids[0],
			status: 'refused',
			reason: 'Mention at least one person with @ so the moment has a place to go.'
		});
		expect(answers[1]).toMatchObject({ id: ids[1], status: 'applied' });
		expect(f.bodies).toEqual(['after @Julia']);
	});

	it('names each refused person of a batch, so the form can mark them (docs/dev/02 §2.4)', async () => {
		const f = fakes();
		const [answer] = await receiveQueued(f.deps, actor, t, [
			{
				id: ids[0],
				type: 'relationship.addMany',
				payload: {
					contactId: 'anna',
					typeChoice: 'forward:parent_child',
					status: 'current',
					description: 'refuse otto',
					links: [
						{ targetId: 'lio', sinceDate: null },
						{ targetId: 'otto', sinceDate: null }
					]
				},
				issuedAt: 500
			}
		]);

		expect(answer).toEqual({
			id: ids[0],
			status: 'refused',
			reason: 'Otto Meier: That relationship already exists.',
			refusals: [{ targetId: 'otto', reason: 'That relationship already exists.' }]
		});
	});

	it('refuses what it cannot read, naming it by its id when there is one', async () => {
		const f = fakes();
		const answers = await receiveQueued(f.deps, actor, t, [
			{ ...moment(ids[0]), type: 'contact.delete' },
			'garbage',
			moment(ids[1])
		]);

		expect(answers[0]).toMatchObject({ id: ids[0], status: 'refused' });
		expect(answers[1]).toMatchObject({ id: '', status: 'refused' });
		expect(answers[2]).toMatchObject({ id: ids[1], status: 'applied' });
	});

	it('answers failed for our own error, so the phone keeps the command and tries later', async () => {
		const f = fakes();
		const answers = await receiveQueued(f.deps, actor, t, [
			moment(ids[0], 'crash @Julia'),
			moment(ids[1])
		]);

		expect(answers).toEqual([
			{ id: ids[0], status: 'failed' },
			{ id: ids[1], status: 'applied', result }
		]);
		expect(logged).toHaveLength(1); // logged here, where it happened
	});
});

describe('readBatch', () => {
	const commands = [moment(ids[0])];

	it('reads the commands of a batch this build wrote', () => {
		expect(
			readBatch({ schemaVersion: COMMAND_SCHEMA_VERSION, memberId: 'u1', commands }, 'u1')
		).toEqual({
			ok: true,
			commands
		});
	});

	it('reads a batch from a build before versions, whose commands have the same shape', () => {
		expect(readBatch({ commands }, 'u1')).toEqual({ ok: true, commands });
	});

	it('leaves a batch from a newer build alone, so the phone keeps it rather than lose its new fields', () => {
		expect(readBatch({ schemaVersion: COMMAND_SCHEMA_VERSION + 1, commands }, 'u1')).toEqual({
			ok: false,
			code: 'schemaAhead'
		});
	});

	it('does not read a batch another member kept, with or without a version', () => {
		const other = { ok: false, code: 'otherMember' } as const;
		expect(
			readBatch({ schemaVersion: COMMAND_SCHEMA_VERSION, memberId: 'u2', commands }, 'u1')
		).toEqual(other);
		expect(readBatch({ memberId: 'u2', commands }, 'u1')).toEqual(other);
	});

	it('refuses what is not a batch', () => {
		expect(readBatch({ memberId: 7, commands }, 'u1')).toEqual({
			ok: false,
			code: 'invalidBatch'
		});
		expect(readBatch(null, 'u1')).toEqual({ ok: false, code: 'invalidBatch' });
		expect(readBatch({ commands: 'x' }, 'u1')).toEqual({ ok: false, code: 'invalidBatch' });
		expect(readBatch({ schemaVersion: '1', commands }, 'u1')).toEqual({
			ok: false,
			code: 'invalidBatch'
		});
		expect(
			readBatch(
				{ commands: Array.from({ length: MAX_COMMAND_BATCH + 1 }, () => commands[0]) },
				'u1'
			)
		).toEqual({
			ok: false,
			code: 'invalidBatch'
		});
	});
});
