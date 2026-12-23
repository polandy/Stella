import { beforeEach, describe, expect, it } from 'bun:test';
import { fakeOwnPeople } from '#lib/server/domain/shared/idea-on-person.fixture.js';
import { fakeGifts } from '#lib/server/domain/gifts/gifts.fixture.js';
import { markGiftBought } from '#lib/server/domain/gifts/bought.js';
import { addGift, type GiftDeps } from '#lib/server/domain/gifts/gifts.js';
import type { UpcomingSource } from '#lib/server/domain/dates/upcoming.js';
import { readChristmas } from './christmas-summary';

const ANDY = { userId: 'andy', householdId: 'h1' };
const VIEWER = { id: 'andy', householdId: 'h1' };
const BIRTH = { value: '2018-03-14', precision: 'full' } as const;

let deps: GiftDeps;
let counter: number;
let reads: number;

beforeEach(() => {
	counter = 0;
	reads = 0;
	const gifts = fakeGifts(() => BIRTH);
	const listPlannedVisibleTo = gifts.listPlannedVisibleTo.bind(gifts);
	gifts.listPlannedVisibleTo = async (viewer) => {
		reads++;
		return listPlannedVisibleTo(viewer);
	};
	deps = {
		gifts,
		ownPeople: fakeOwnPeople(),
		contacts: {
			async findByIdVisibleTo(_viewer, id) {
				return { id, birthDate: BIRTH.value, birthDatePrecision: BIRTH.precision } as never;
			}
		},
		ids: { next: () => `gift-${++counter}` },
		clock: { now: () => Date.UTC(2050, 11, 1, 9) }
	};
});

const idea = (contactId: string, extra: Record<string, unknown> = {}) =>
	addGift(deps, ANDY, {
		contactId,
		state: 'idea',
		title: `Sled ${contactId}`,
		note: null,
		url: null,
		givenOn: null,
		occasion: null,
		visibility: 'shared',
		...extra
	});

const birthday = (contactId: string, value: string): UpcomingSource => ({
	dateId: null,
	contactId,
	contactName: contactId,
	avatarPhotoId: null,
	isDeceased: false,
	kind: 'birthday',
	label: null,
	date: value,
	recursYearly: true,
	remind: true,
	derived: true
});

describe('readChristmas', () => {
	it('reads nothing and is null fifteen days before Christmas Eve', async () => {
		await idea('hilde');
		expect(await readChristmas(deps, VIEWER, [], '2050-12-09')).toBeNull();
		expect(reads).toBe(0);
	});

	it('counts the recipients of this Christmas Eve from fourteen days before', async () => {
		await idea('hilde');
		const { giftId } = await idea('otto');
		await markGiftBought(deps, ANDY, { contactId: 'otto', giftId, bought: true });
		expect(await readChristmas(deps, VIEWER, [], '2050-12-10')).toEqual({
			date: '2050-12-24',
			daysUntil: 14,
			people: 2,
			ready: 1,
			toBuy: 1,
			nothing: 0,
			firstWithNothing: null
		});
	});

	it('does not count a gift another member keeps private', async () => {
		await idea('hilde');
		await addGift(
			deps,
			{ userId: 'sam', householdId: 'h1' },
			{
				contactId: 'otto',
				state: 'idea',
				title: 'Secret',
				note: null,
				url: null,
				givenOn: null,
				occasion: null,
				visibility: 'private'
			}
		);
		expect(await readChristmas(deps, VIEWER, [], '2050-12-10')).toMatchObject({
			people: 1,
			toBuy: 1
		});
		expect(
			await readChristmas(deps, { id: 'sam', householdId: 'h1' }, [], '2050-12-10')
		).toMatchObject({ people: 2, toBuy: 2 });
	});

	it('leaves out a person whose birthday comes first', async () => {
		await idea('hilde');
		await idea('otto');
		const found = await readChristmas(deps, VIEWER, [birthday('otto', '1990-12-15')], '2050-12-10');
		expect(found).toMatchObject({ people: 1, toBuy: 1 });
	});

	it('has daysUntil 0 on Christmas Eve', async () => {
		expect(await readChristmas(deps, VIEWER, [], '2050-12-24')).toEqual({
			date: '2050-12-24',
			daysUntil: 0,
			people: 0,
			ready: 0,
			toBuy: 0,
			nothing: 0,
			firstWithNothing: null
		});
	});

	it('is null on 25 December', async () => {
		await idea('hilde');
		expect(await readChristmas(deps, VIEWER, [], '2050-12-25')).toBeNull();
		expect(reads).toBe(0);
	});
});
