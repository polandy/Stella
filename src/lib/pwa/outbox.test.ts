import { describe, expect, it } from 'bun:test';
import type { CommandAnswer, JsonCommand } from '../commands/commands';
import {
	discard,
	discardAllOf,
	hold,
	isKept,
	letGoOfClosed,
	putBack,
	queue,
	recallable,
	recover,
	refuseLostEdits,
	release,
	revise,
	settle,
	tabsHolding,
	takeBatch,
	unsend,
	type OutboxItem
} from './outbox';

// Nothing leaves until Stella confirms it or the member discards it, and an item being edited is never sent.

const moment = (id: string, body = `moment ${id}`): JsonCommand => ({
	id,
	type: 'moment.capture',
	payload: { body, entryDate: '2026-09-27', visibility: 'shared', newPeople: [] },
	issuedAt: 1
});

const add = (items: OutboxItem[], id: string, memberId = 'u1') =>
	queue(items, { command: moment(id), memberId, savedAt: 1 });

const states = (items: OutboxItem[]) => items.map((i) => [i.command.id, i.state]);

describe('queue and takeBatch', () => {
	it('puts back what a send leaves out before posting, unless it is held by then', () => {
		const sent = takeBatch(add(add(add([], 'a'), 'b'), 'c'), 'u1', 10).items;
		const after = putBack(hold(sent, 'b', 'tab-a', true)!, [moment('a'), moment('b')]);
		expect(states(after)).toEqual([
			['a', 'pending'],
			['b', 'held'],
			['c', 'sending']
		]);
		expect(after[0]!.unanswered).toBeUndefined();
	});

	it('sends a member’s pending items in the order they were written, and marks them in flight', () => {
		const items = add(add(add([], 'a'), 'b', 'u2'), 'c');
		const { items: after, batch } = takeBatch(items, 'u1', 10);

		expect(batch.map((c) => c.id)).toEqual(['a', 'c']);
		expect(states(after)).toEqual([
			['a', 'sending'],
			['b', 'pending'],
			['c', 'sending']
		]);
	});

	it('sends no more than the batch allows; the rest wait for the next round', () => {
		const items = add(add(add([], 'a'), 'b'), 'c');
		expect(takeBatch(items, 'u1', 2).batch.map((c) => c.id)).toEqual(['a', 'b']);
	});

	it('does not send an item that is being edited, or one Stella refused', () => {
		let items = add(add(add([], 'a'), 'b'), 'c');
		items = hold(items, 'a')!;
		items = settle(
			takeBatch(items, 'u1', 10).items,
			[
				{ id: 'b', status: 'refused', reason: 'nobody' },
				{ id: 'c', status: 'busy' }
			],
			0
		);
		expect(takeBatch(items, 'u1', 10).batch.map((c) => c.id)).toEqual(['c']);
	});
});

describe('settle', () => {
	it('lets go of what Stella applied, keeps what it refused with the reason, and retries the rest', () => {
		const sent = takeBatch(add(add(add(add([], 'a'), 'b'), 'c'), 'd'), 'u1', 10).items;
		const answers: CommandAnswer[] = [
			{ id: 'a', status: 'applied', result: {} },
			{ id: 'b', status: 'refused', reason: 'Julia was deleted' },
			{ id: 'c', status: 'failed' }
			// 'd' went unanswered.
		];
		const items = settle(sent, answers, 0);

		expect(states(items)).toEqual([
			['b', 'refused'],
			['c', 'pending'],
			['d', 'pending']
		]);
		expect(items[0].reason).toBe('Julia was deleted');
	});

	it('puts everything in flight back when the request never got an answer', () => {
		const sent = takeBatch(add(add([], 'a'), 'b'), 'u1', 1).items;
		expect(states(unsend(sent))).toEqual([
			['a', 'pending'],
			['b', 'pending']
		]);
	});
});

describe('editing before it is sent', () => {
	it('holds an item while it is edited and replaces its content, keeping its id', () => {
		let items = add([], 'a');
		items = hold(items, 'a')!;
		expect(states(items)).toEqual([['a', 'held']]);

		items = revise(items, 'a', { ...moment('a').payload, body: 'better @Julia' }, 'new-id')!;
		expect(items[0].command.id).toBe('a');
		expect(items[0].command.payload).toMatchObject({ body: 'better @Julia' });
		expect(items[0].state).toBe('pending');
	});

	it('gives a refused item a fresh id when it is corrected, so it is a new command', () => {
		let items = settle(
			takeBatch(add([], 'a'), 'u1', 10).items,
			[{ id: 'a', status: 'refused', reason: 'nobody' }],
			0
		);
		items = revise(hold(items, 'a')!, 'a', { ...moment('a').payload, body: 'with @Julia' }, 'a2')!;

		expect(items[0].command.id).toBe('a2');
		expect(items[0].state).toBe('pending');
		expect(items[0].reason).toBeNull();
	});

	it('returns a held item to where it was when the edit is abandoned', () => {
		let items = settle(
			takeBatch(add(add([], 'a'), 'b'), 'u1', 10).items,
			[
				{ id: 'a', status: 'refused', reason: 'nobody' },
				{ id: 'b', status: 'failed' }
			],
			0
		);
		items = release(release(hold(hold(items, 'a')!, 'b')!, 'a'), 'b');
		expect(states(items)).toEqual([
			['a', 'refused'],
			['b', 'pending']
		]);
	});

	it('will not hold or discard an item that is on its way, so an edit cannot be lost in flight', () => {
		const sent = takeBatch(add([], 'a'), 'u1', 10).items;
		expect(hold(sent, 'a')).toBeNull();
		expect(discard(sent, 'a')).toBeNull();
		expect(revise(sent, 'a', moment('a').payload, 'x')).toBeNull();
	});

	it('holds an item taken for a send that has not left yet, but none whose photos are being sent', () => {
		const sent = takeBatch(add(add([], 'a'), 'b'), 'u1', 10).items;
		expect(states(hold(sent, 'a', 'tab-a', true)!)).toEqual([
			['a', 'held'],
			['b', 'sending']
		]);
		expect(hold([{ ...sent[0]!, delivered: true }], 'a', 'tab-a', true)).toBeNull();
		expect(hold(sent, 'gone', 'tab-a', true)).toBeNull();
	});

	it('discards an item the member no longer wants', () => {
		expect(states(discard(add(add([], 'a'), 'b'), 'a')!)).toEqual([['b', 'pending']]);
	});
});

describe('an edit made after a send went unanswered', () => {
	const EARLIER = 'Stella already had an earlier version';
	const edited = (items: OutboxItem[], id: string) =>
		revise(hold(items, id)!, id, { ...moment(id).payload, body: 'fixed @Julia' }, `${id}-new`)!;
	/** One round whose answers went through `refuseLostEdits` first, as the adapter sends them. */
	const round = (items: OutboxItem[], answers: CommandAnswer[]) => {
		const sent = takeBatch(items, 'u1', 10).items;
		return settle(sent, refuseLostEdits(sent, answers, EARLIER), 0);
	};

	it('is refused when Stella answers that it already had the command, so the edit is not lost', () => {
		let items = unsend(takeBatch(add([], 'a'), 'u1', 10).items);
		items = edited(items, 'a');
		expect(items[0].command.id).toBe('a');

		items = round(items, [{ id: 'a', status: 'applied', result: {}, repeated: true }]);
		expect(states(items)).toEqual([['a', 'refused']]);
		expect(items[0].reason).toBe(EARLIER);
	});

	it('goes through when the first send never reached Stella', () => {
		let items = unsend(takeBatch(add([], 'a'), 'u1', 10).items);
		items = round(edited(items, 'a'), [{ id: 'a', status: 'applied', result: {} }]);
		expect(items).toEqual([]);
	});

	it('is not refused when it was edited before it ever went out', () => {
		const items = round(edited(add([], 'a'), 'a'), [
			{ id: 'a', status: 'applied', result: {}, repeated: true }
		]);
		expect(items).toEqual([]);
	});

	it('also counts a busy answer as one Stella may have taken', () => {
		let items = round(add([], 'a'), [{ id: 'a', status: 'busy' }]);
		items = round(edited(items, 'a'), [{ id: 'a', status: 'applied', result: {}, repeated: true }]);
		expect(states(items)).toEqual([['a', 'refused']]);
	});

	/** 'a' as Stella has it, edited, refused for that and edited again: now 'a-new'. */
	const savedAgain = () => {
		let items = unsend(takeBatch(add([], 'a'), 'u1', 10).items);
		items = round(edited(items, 'a'), [{ id: 'a', status: 'applied', result: {}, repeated: true }]);
		return edited(items, 'a');
	};
	const replaced = (items: OutboxItem[]) =>
		items.map(({ command }) => [
			command.id,
			'replaces' in command.payload ? command.payload.replaces : undefined
		]);

	it('names the version it replaces once the member saves the refused item again', () => {
		const items = savedAgain();
		expect(replaced(items)).toEqual([['a-new', 'a']]);
		expect(round(items, [{ id: 'a-new', status: 'applied', result: {} }])).toEqual([]);
	});

	it('still names it after another edit, and after a refusal for another reason', () => {
		const again = edited(savedAgain(), 'a-new');
		expect(replaced(again)).toEqual([['a-new', 'a']]);
		const refused = round(again, [{ id: 'a-new', status: 'refused', reason: 'nobody' }]);
		expect(replaced(edited(refused, 'a-new'))).toEqual([['a-new-new', 'a']]);
	});

	it('names the replacement instead once Stella has that one too', () => {
		let items = edited(unsend(takeBatch(savedAgain(), 'u1', 10).items), 'a-new');
		items = round(items, [{ id: 'a-new', status: 'applied', result: {}, repeated: true }]);
		expect(replaced(edited(items, 'a-new'))).toEqual([['a-new-new', 'a-new']]);
	});

	it('names nothing when Stella refused an item it never had', () => {
		const items = round(add([], 'a'), [{ id: 'a', status: 'refused', reason: 'nobody' }]);
		expect(replaced(edited(items, 'a'))).toEqual([['a-new', undefined]]);
	});
});

describe('recover', () => {
	it('picks up where a closed app left off: nothing stays in flight or held', () => {
		let items = settle(takeBatch(add(add(add([], 'a'), 'b'), 'c'), 'u1', 1).items, [], 0);
		items = takeBatch(items, 'u1', 1).items; // 'a' is in flight again
		items = hold(items, 'b')!;
		items = [...items, { ...items[2], command: moment('d'), state: 'refused', reason: 'nobody' }];
		items = hold(items, 'd')!;

		expect(states(recover(items))).toEqual([
			['a', 'pending'],
			['b', 'pending'],
			['c', 'pending'],
			['d', 'refused']
		]);
	});
});

describe('an item another tab has open for editing', () => {
	const heldInA = () => hold(add(add([], 'a'), 'b'), 'a', 'tab-a')!;

	it('stays open when this tab starts, so that edit can still be saved', () => {
		const started = recover(heldInA(), new Set(['tab-a']));
		expect(states(started)).toEqual([
			['a', 'held'],
			['b', 'pending']
		]);
		expect(takeBatch(started, 'u1', 10).batch.map((c) => c.id)).toEqual(['b']);
		const edited = { ...moment('a').payload, body: 'corrected @Julia' };
		const [saved] = revise(started, 'a', edited, 'fresh')!;
		expect(saved).toMatchObject({ state: 'pending', command: { id: 'a', payload: edited } });
		expect(saved?.heldBy).toBeUndefined();
	});

	it('goes back to waiting once that tab has closed', () => {
		const [item] = recover(heldInA(), new Set(['tab-b']));
		expect(item?.state).toBe('pending');
		expect(item?.heldBy).toBeUndefined();
	});

	it('is let go without touching what is on its way', () => {
		const items = takeBatch(heldInA(), 'u1', 10).items;
		expect(states(letGoOfClosed(items, new Set()))).toEqual([
			['a', 'pending'],
			['b', 'sending']
		]);
	});

	it('names the tabs waited for, each once', () => {
		const items = hold(heldInA(), 'b', 'tab-a')!;
		expect(tabsHolding(items)).toEqual(['tab-a']);
		expect(tabsHolding(add([], 'c'))).toEqual([]);
	});

	it('is not named any more when that tab closes the edit', () => {
		expect(release(heldInA(), 'a')[0]?.heldBy).toBeUndefined();
	});
});

describe('isKept', () => {
	it('tells a kept moment from a kept note, and remembers who a note is about', () => {
		const note: JsonCommand = {
			id: 'n',
			type: 'note.add',
			payload: { contactId: 'julia', body: 'x', visibility: 'shared', isPinned: false },
			issuedAt: 1
		};
		const [m, n] = queue(add([], 'a'), {
			command: note,
			memberId: 'u1',
			savedAt: 1,
			about: 'Julia'
		});
		expect(isKept(m, 'moment.capture')).toBe(true);
		expect(isKept(n, 'moment.capture')).toBe(false);
		expect(isKept(n, 'note.add')).toBe(true);
		expect(n.about).toBe('Julia');
		expect(m.about).toBeNull();
	});
});

describe('discardAllOf', () => {
	it('throws away one member’s items when they sign out and ask to, and nobody else’s', () => {
		const items = add(add(add([], 'a'), 'b', 'u2'), 'c');
		expect(states(discardAllOf(items, 'u1'))).toEqual([['b', 'pending']]);
	});

	it('cannot recall what is already on its way', () => {
		const items = takeBatch(add(add([], 'a'), 'b'), 'u1', 1).items;
		expect(states(discardAllOf(items, 'u1'))).toEqual([['a', 'sending']]);
	});
});

describe('recallable', () => {
	it('is what can still be taken back on this device: waiting or refused, not on its way', () => {
		const items = add(add([], 'a'), 'b');
		const { items: sending } = takeBatch(items.slice(0, 1), 'u1', 1);
		const refused = settle(
			takeBatch(add([], 'c'), 'u1', 1).items,
			[{ id: 'c', status: 'refused', reason: 'no' }],
			0
		);

		expect(recallable(items[1]!)).toBe(true);
		expect(recallable(sending[0]!)).toBe(false);
		expect(recallable(refused[0]!)).toBe(true);
		expect(recallable(hold(add([], 'd'), 'd')![0]!)).toBe(false);
	});
});
