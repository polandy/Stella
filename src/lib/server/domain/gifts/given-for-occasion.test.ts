import { describe, expect, it } from 'bun:test';
import { listGiftsGivenForOccasion, type GivenGift } from './gifts';
import { fakeGifts } from './gifts.fixture';

describe('listGiftsGivenForOccasion', () => {
	it('the use-case hands the viewer, the occasion and the day to the port', async () => {
		const viewer = { id: 'andy', householdId: 'h1' };
		const answer: GivenGift[] = [];
		const asked: unknown[] = [];
		const gifts = fakeGifts(() => null);
		gifts.listGivenForOccasionVisibleTo = async (...args) => {
			asked.push(args);
			return answer;
		};

		const found = await listGiftsGivenForOccasion({ gifts }, viewer, {
			occasion: 'christmas',
			since: '2049-05-11'
		});

		expect(found).toBe(answer);
		expect(asked).toEqual([[viewer, 'christmas', '2049-05-11']]);
	});
});
