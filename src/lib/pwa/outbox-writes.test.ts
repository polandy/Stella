import { describe, expect, it } from 'bun:test';
import type { JsonCommand } from '../commands/commands';
import { hold, queue, takeBatch, type OutboxItem } from './outbox';
import { outboxWrites } from './outbox-writes';

const moment = (id: string): JsonCommand => ({
	id,
	type: 'moment.capture',
	payload: { body: id, entryDate: '2026-09-27', visibility: 'shared', newPeople: [] },
	issuedAt: 1
});
const first = moment('a');
const batch = [first, moment('b')];

/** A device store holding `batch` as taken for a send; its next `fail()` writes are refused. */
function takenStore() {
	let items: OutboxItem[] = batch.reduce<OutboxItem[]>(
		(list, command) => queue(list, { command, memberId: 'm', savedAt: 1 }),
		[]
	);
	items = takeBatch(items, 'm', 10).items;
	let failing = 0;
	const errors: unknown[] = [];
	const writes = outboxWrites({
		async update(change) {
			const next = change(items);
			if (failing > 0) {
				failing--;
				throw new Error('quota');
			}
			return (items = next);
		},
		read: async () => items,
		failed: (error) => errors.push(error)
	});
	return {
		writes,
		errors,
		fail: (times = 1) => (failing = times),
		states: () => items.map((item) => item.state)
	};
}

describe('outboxWrites', () => {
	it('puts back what a send left out', async () => {
		const store = takenStore();
		await store.writes.putBackUnsent([first]);
		expect(store.states()).toEqual(['pending', 'sending']);
		expect(store.writes.needsSend(true)).toBe(false);
		expect(store.errors).toEqual([]);
	});

	it('owes a put back that could not be written, reports it and writes it with the next change', async () => {
		const store = takenStore();
		store.fail();
		await store.writes.putBackUnsent(batch);
		expect(store.states()).toEqual(['sending', 'sending']);
		expect(store.writes.needsSend(true)).toBe(true);
		expect(store.errors).toEqual([new Error('quota')]);

		await store.writes.apply((items) => items);
		expect(store.states()).toEqual(['pending', 'pending']);
		expect(store.writes.needsSend(true)).toBe(false);
	});

	it('writes what it owes before the change, which can then open the item', async () => {
		const store = takenStore();
		store.fail();
		await store.writes.putBackUnsent(batch);
		await store.writes.apply((items) => hold(items, 'a') ?? items);
		expect(store.states()).toEqual(['held', 'pending']);
	});

	it('goes on owing while the writes fail', async () => {
		const store = takenStore();
		store.fail(2);
		await store.writes.putBackUnsent(batch);
		await expect(store.writes.apply((items) => items)).rejects.toThrow('quota');
		expect(store.writes.needsSend(true)).toBe(true);
		await store.writes.apply((items) => items);
		expect(store.states()).toEqual(['pending', 'pending']);
	});

	it('does not take back again what a later send has taken', async () => {
		const store = takenStore();
		store.fail();
		await store.writes.putBackUnsent(batch);
		const taking = store.writes.apply((items) => takeBatch(items, 'm', 10).items);
		const after = store.writes.apply((items) => items);
		await Promise.all([taking, after]);
		expect(store.states()).toEqual(['sending', 'sending']);
	});

	it('asks for a send on another page only while the store never opened or it owes', () => {
		const store = takenStore();
		expect(store.writes.needsSend(false)).toBe(true);
		expect(store.writes.needsSend(true)).toBe(false);
	});

	it('still reads the list when what it owes cannot be written, and goes on owing', async () => {
		const store = takenStore();
		store.fail(2);
		await store.writes.putBackUnsent(batch);

		expect((await store.writes.current()).map((item) => item.state)).toEqual([
			'sending',
			'sending'
		]);
		expect(store.errors).toEqual([new Error('quota'), new Error('quota')]);
		expect(store.writes.needsSend(true)).toBe(true);
	});

	it('writes what it owes when the list is read again, and only reads otherwise', async () => {
		const store = takenStore();
		store.fail();
		// A read writes nothing, so the refused write is still to come.
		expect((await store.writes.current()).map((item) => item.state)).toEqual([
			'sending',
			'sending'
		]);
		await store.writes.putBackUnsent(batch);
		expect((await store.writes.current()).map((item) => item.state)).toEqual([
			'pending',
			'pending'
		]);
	});
});
