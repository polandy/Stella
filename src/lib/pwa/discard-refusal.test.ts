import { describe, expect, it } from 'bun:test';
import { discardRefusal } from './discard-refusal';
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
