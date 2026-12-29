import { describe, expect, it } from 'bun:test';
import { discardOrSay, discardRefusal } from './discard-refusal';
import { queue, takeBatch } from './outbox';

const command = {
	id: 'a',
	type: 'moment.capture' as const,
	payload: {
		body: 'a',
		entryDate: '2026-09-27',
		visibility: 'shared' as const,
		newPeople: []
	},
	issuedAt: 1
};

describe('discardRefusal', () => {
	it('says an entry still on the device is being sent', () => {
		const items = takeBatch(queue([], { command, memberId: 'm', savedAt: 1 }), 'm', 1).items;
		expect(discardRefusal(items, 'a')).toBe('home.outbox.discardTooLate');
	});

	it('does not claim that of an entry the device no longer holds', () => {
		expect(discardRefusal([], 'a')).toBe('home.outbox.discardGone');
	});
});

describe('discardOrSay', () => {
	const sending = takeBatch(queue([], { command, memberId: 'm', savedAt: 1 }), 'm', 1).items;

	async function said(isDiscarded: boolean, mine: typeof sending): Promise<string[]> {
		const keys: string[] = [];
		const asked: string[] = [];
		await discardOrSay(
			{ mine, discard: async (id) => (asked.push(id), isDiscarded) },
			'a',
			(key) => keys.push(key)
		);
		expect(asked).toEqual(['a']);
		return keys;
	}

	it('says nothing when the entry is dropped', async () => {
		expect(await said(true, [])).toEqual([]);
	});

	it('says why when it is on its way', async () => {
		expect(await said(false, sending)).toEqual(['home.outbox.discardTooLate']);
	});

	it('says why when it has left the device', async () => {
		expect(await said(false, [])).toEqual(['home.outbox.discardGone']);
	});
});
