import { describe, expect, it } from 'bun:test';
import type { Command } from '../../../commands/commands';
import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';
import { createTranslator } from '../../../i18n/translate';
import type { CapturedMoment } from '../moments/moments';
import { PartiallyAppliedError } from './partially-applied';
import {
	CLAIM_STALE_AFTER_MS,
	CommandFailedError,
	dispatchCommand,
	type CommandActor,
	type CommandDeps,
	type CommandReceipt,
	type CommandReceiptRepository
} from './dispatch';

const t = createTranslator('en');
const actor: CommandActor = { userId: 'u1', householdId: 'h1', locale: 'en' };

const captured: CapturedMoment = {
	entryId: 'e1',
	anchorContactId: 'julia',
	mentionedContactIds: [],
	createdContactIds: [],
	linkSuggestion: null
};

/** What the capture handler answers: the moment, plus the visibility a later photo needs. */
const result = { ...captured, visibility: 'shared' as const };

const moment = (id = 'cmd1'): Command => ({
	id,
	type: 'moment.capture',
	payload: {
		body: 'Coffee with @Julia',
		entryDate: '2026-09-27',
		visibility: 'shared',
		newPeople: []
	},
	issuedAt: 500
});

class Refused extends TranslatableError {
	constructor() {
		super(phrase('errors.moment.needsPerson'), 'Refused');
	}
}

function fakes(handler: () => Promise<CapturedMoment> = async () => captured) {
	const receipts = new Map<string, CommandReceipt>();
	let now = 1_000;
	let applied = 0;
	let linkBatches = 0;
	let completeFails: Error | null = null;
	const repo: CommandReceiptRepository = {
		async find(id) {
			return receipts.get(id) ?? null;
		},
		async claim(r) {
			const existing = receipts.get(r.id);
			// A copy, as a row read back from the store is.
			if (existing) return { ...existing };
			receipts.set(r.id, { ...r, status: 'pending', result: null });
			return null;
		},
		async reclaim(id, claimedAt, at) {
			const r = receipts.get(id);
			if (!r || r.status !== 'pending' || r.claimedAt !== claimedAt) return false;
			r.claimedAt = at;
			return true;
		},
		async complete(id, result) {
			if (completeFails) throw completeFails;
			const r = receipts.get(id)!;
			r.status = 'applied';
			r.result = result;
		},
		async release(id) {
			receipts.delete(id);
		},
		async pruneBefore() {
			return 0;
		}
	};
	const deps: CommandDeps = {
		receipts: repo,
		clock: { now: () => now },
		handlers: {
			'moment.capture': async () => {
				applied++;
				return { ...(await handler()), visibility: 'shared' as const };
			},
			'moment.photo': async () => 'photo',
			'note.add': async () => ({ noteId: 'n' }),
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
			'relationship.addMany': async () => {
				linkBatches++;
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
			'journal.edit': async () => ({ entryId: 'e' }),
			'journal.remove': async () => ({ entryId: 'e' }),
			'note.edit': async () => ({ noteId: 'n' }),
			'contact.describe': async () => ({ contactId: 'c' }),
			'contact.setGender': async () => ({ contactId: 'c' }),
			'circle.create': async () => ({ circleId: 'k' }),
			'circle.rename': async () => ({ circleId: 'k' }),
			'circle.setRole': async () => ({ circleId: 'k' }),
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
	return {
		deps,
		receipts,
		applied: () => applied,
		linkBatches: () => linkBatches,
		failComplete: (err: Error | null) => (completeFails = err),
		advance: (ms: number) => (now += ms)
	};
}

describe('dispatchCommand', () => {
	it('applies a new command and keeps its result under its id', async () => {
		const f = fakes();
		const outcome = await dispatchCommand(f.deps, actor, moment());

		expect(outcome).toEqual({ status: 'applied', result, repeated: false });
		expect(f.applied()).toBe(1);
		expect(f.receipts.get('cmd1')).toMatchObject({
			memberId: 'u1',
			householdId: 'h1',
			type: 'moment.capture',
			status: 'applied',
			result
		});
	});

	it('answers a resend with the first result and applies nothing again', async () => {
		const f = fakes();
		await dispatchCommand(f.deps, actor, moment());
		const again = await dispatchCommand(f.deps, actor, moment());

		expect(again).toEqual({ status: 'applied', result, repeated: true });
		expect(f.applied()).toBe(1);
	});

	it('refuses with the reason and releases the claim, so a corrected command can be resent', async () => {
		let refuse = true;
		const f = fakes(async () => {
			if (refuse) throw new Refused();
			return captured;
		});

		const outcome = await dispatchCommand(f.deps, actor, moment());
		expect(outcome.status).toBe('refused');
		if (outcome.status === 'refused')
			expect(outcome.reason(t)).toContain('Mention at least one person');
		expect(f.receipts.has('cmd1')).toBe(false);
		// The refusal itself travels along, so an edge can react to its kind, not its wording.
		if (outcome.status === 'refused') expect(outcome.error).toBeInstanceOf(Refused);

		refuse = false;
		expect(await dispatchCommand(f.deps, actor, moment())).toMatchObject({
			status: 'applied',
			repeated: false
		});
		expect(f.applied()).toBe(2);
	});

	it('releases the claim and rethrows an unexpected failure, which is ours rather than the member’s', async () => {
		const diskFull = new Error('disk full');
		const f = fakes(async () => {
			throw diskFull;
		});
		const thrown = await dispatchCommand(f.deps, actor, moment()).catch((err: unknown) => err);

		// Named by the command it broke, so the log says what the member was doing.
		expect(thrown).toBeInstanceOf(CommandFailedError);
		expect(thrown).toMatchObject({ commandType: 'moment.capture', commandId: 'cmd1' });
		expect((thrown as CommandFailedError).cause).toBe(diskFull);
		expect(f.receipts.has('cmd1')).toBe(false);
	});

	it('keeps the claim when the handler fails after part of it committed, so a resend creates nothing twice', async () => {
		const linkFailed = new Error('plan link failed');
		const f = fakes(async () => {
			throw new PartiallyAppliedError(linkFailed);
		});
		const thrown = await dispatchCommand(f.deps, actor, moment()).catch((err: unknown) => err);

		expect(thrown).toBeInstanceOf(CommandFailedError);
		expect((thrown as CommandFailedError).cause).toBe(linkFailed);
		expect(f.receipts.get('cmd1')?.status).toBe('pending');
		expect(await dispatchCommand(f.deps, actor, moment())).toEqual({ status: 'busy' });
		expect(f.applied()).toBe(1);
	});

	it('refuses an id another member already used, without applying anything', async () => {
		const f = fakes();
		await dispatchCommand(f.deps, actor, moment());
		const other = await dispatchCommand(
			f.deps,
			{ userId: 'u2', householdId: 'h1', locale: 'en' },
			moment()
		);

		expect(other.status).toBe('refused');
		if (other.status === 'refused') expect(other.reason(t)).toContain('already');
		expect(f.applied()).toBe(1);
	});

	it('says busy while the same command is still being applied, rather than claiming it is done', async () => {
		let finish!: (m: CapturedMoment) => void;
		let entered!: () => void;
		const inside = new Promise<void>((resolve) => (entered = resolve));
		const f = fakes(() => {
			entered();
			return new Promise((resolve) => (finish = resolve));
		});

		const first = dispatchCommand(f.deps, actor, moment());
		// Positive signal: the first run has claimed the id and is inside its handler.
		await inside;
		expect(f.receipts.get('cmd1')?.status).toBe('pending');
		expect(await dispatchCommand(f.deps, actor, moment())).toEqual({ status: 'busy' });

		finish(captured);
		expect(await first).toMatchObject({ status: 'applied', repeated: false });
		expect(f.applied()).toBe(1);
	});

	it('takes over a claim left pending too long, preferring a possible duplicate to a lost moment', async () => {
		const f = fakes();
		// A claim whose run never finished — the process stopped between claiming and completing.
		f.receipts.set('cmd1', {
			id: 'cmd1',
			memberId: 'u1',
			householdId: 'h1',
			type: 'moment.capture',
			status: 'pending',
			result: null,
			claimedAt: 1_000
		});

		expect(await dispatchCommand(f.deps, actor, moment())).toEqual({ status: 'busy' });
		f.advance(CLAIM_STALE_AFTER_MS + 1);
		expect(await dispatchCommand(f.deps, actor, moment())).toMatchObject({
			status: 'applied',
			repeated: false
		});
		expect(f.applied()).toBe(1);
	});
});

describe('dispatchCommand, when the receipt book fails', () => {
	const pendingSince = (claimedAt: number): CommandReceipt => ({
		id: 'cmd1',
		memberId: 'u1',
		householdId: 'h1',
		type: 'moment.capture',
		status: 'pending',
		result: null,
		claimedAt
	});

	it('names the command when its result cannot be kept, and keeps the claim, since the change is made', async () => {
		const f = fakes();
		const locked = new Error('database is locked');
		f.failComplete(locked);

		const thrown = await dispatchCommand(f.deps, actor, moment()).catch((err: unknown) => err);

		expect(thrown).toBeInstanceOf(CommandFailedError);
		expect(thrown).toMatchObject({ commandType: 'moment.capture', commandId: 'cmd1' });
		expect((thrown as CommandFailedError).cause).toBe(locked);
		// Released, a resend would apply it a second time at once; pending, it is busy until stale.
		expect(f.receipts.get('cmd1')?.status).toBe('pending');
		expect(await dispatchCommand(f.deps, actor, moment())).toEqual({ status: 'busy' });
		expect(f.applied()).toBe(1);
	});

	it('applies it again once that claim is stale: at least once in the crash window (ADR-075)', async () => {
		const f = fakes();
		f.failComplete(new Error('database is locked'));
		await dispatchCommand(f.deps, actor, moment()).catch(() => undefined);
		f.failComplete(null);
		f.advance(CLAIM_STALE_AFTER_MS + 1);

		expect(await dispatchCommand(f.deps, actor, moment())).toEqual({
			status: 'applied',
			result,
			repeated: false
		});
		expect(f.applied()).toBe(2);
	});

	it('lets one of two runs take over an abandoned claim, and tells the other it is busy', async () => {
		const f = fakes();
		f.receipts.set('cmd1', pendingSince(1_000));
		f.advance(CLAIM_STALE_AFTER_MS + 1);

		const outcomes = await Promise.all([
			dispatchCommand(f.deps, actor, moment()),
			dispatchCommand(f.deps, actor, moment())
		]);

		expect(outcomes.map((o) => o.status).sort()).toEqual(['applied', 'busy']);
		expect(f.applied()).toBe(1);
	});

	it('says busy without applying when the takeover is lost to another run', async () => {
		const f = fakes();
		f.receipts.set('cmd1', pendingSince(1_000));
		f.advance(CLAIM_STALE_AFTER_MS + 1);
		f.deps.receipts.reclaim = async () => false;

		expect(await dispatchCommand(f.deps, actor, moment())).toEqual({ status: 'busy' });
		expect(f.applied()).toBe(0);
	});
});

describe('dispatchCommand, and when a command was issued', () => {
	const stock: Command = {
		id: 'cmd3',
		type: 'stock.add',
		payload: {
			title: 'Kite',
			note: null,
			url: null,
			value: null,
			count: 1,
			ageFrom: null,
			ageTo: null,
			boughtOn: null,
			boughtAt: null,
			storedAt: null,
			ean: null,
			description: null,
			visibility: 'shared'
		},
		issuedAt: 700
	};

	it('tells the handler of a stock add, and no other', async () => {
		const f = fakes();
		const told: unknown[][] = [];
		f.deps.handlers['stock.add'] = async (...args) => {
			told.push(args);
			return { stockItemId: 's', raisedBy: null };
		};
		f.deps.handlers['moment.capture'] = async (...args) => {
			told.push(args);
			return result;
		};
		await dispatchCommand(f.deps, actor, stock);
		await dispatchCommand(f.deps, actor, moment());
		expect(told).toEqual([
			[actor, stock.payload, 700],
			[actor, moment().payload]
		]);
	});
});

describe('dispatchCommand, for several links at once', () => {
	const links = (id = 'cmd2'): Command => ({
		id,
		type: 'relationship.addMany',
		payload: {
			contactId: 'lio',
			typeChoice: 'reverse:parent_child',
			status: 'current',
			description: null,
			untilDate: null,
			parentKind: null,
			links: [
				{ targetId: 'anna', sinceDate: '2015-04-12' },
				{ targetId: 'bert', sinceDate: null }
			]
		},
		issuedAt: 600
	});

	it('applies the whole batch as one command, and a resend answers the same links without writing again', async () => {
		const f = fakes();
		expect(await dispatchCommand(f.deps, actor, links())).toEqual({
			status: 'applied',
			result: { relationshipIds: ['r1', 'r2'] },
			repeated: false
		});
		expect(await dispatchCommand(f.deps, actor, links())).toEqual({
			status: 'applied',
			result: { relationshipIds: ['r1', 'r2'] },
			repeated: true
		});
		expect(f.linkBatches()).toBe(1);
		expect(f.receipts.get('cmd2')).toMatchObject({
			type: 'relationship.addMany',
			status: 'applied'
		});
	});
});
