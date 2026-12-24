import { beforeEach, describe, expect, test } from 'bun:test';
import { markGiftBought } from '#lib/server/domain/gifts/bought.js';
import { fakeGifts } from '#lib/server/domain/gifts/gifts.fixture.js';
import { addGift, type GiftDeps } from '#lib/server/domain/gifts/gifts.js';
import type { UpcomingSource } from '#lib/server/domain/dates/upcoming.js';
import { fakeKinship, fakeOwnPeople } from '#lib/server/domain/shared/idea-on-person.fixture.js';
import { aheadSection } from './ahead-section';

const ACTOR = { userId: 'julia', householdId: 'h1' };
const VIEWER = { id: 'julia', householdId: 'h1' };
const HILDE = 'hilde';
const NOW = Date.UTC(2050, 5, 15, 9);

let deps: GiftDeps;
let counter: number;

beforeEach(() => {
	counter = 0;
	deps = {
		gifts: fakeGifts(() => null),
		ownPeople: fakeOwnPeople(),
		kinship: fakeKinship(),
		contacts: {
			async findByIdVisibleTo(_viewer, id) {
				return { id, birthDate: null, birthDatePrecision: null } as never;
			}
		},
		ids: { next: () => `gift-${++counter}` },
		clock: { now: () => NOW }
	};
});

function source(label: string, date: string, over: Partial<UpcomingSource> = {}): UpcomingSource {
	return {
		dateId: label,
		contactId: HILDE,
		contactName: 'Hilde',
		avatarPhotoId: null,
		isDeceased: false,
		kind: 'custom',
		label,
		date,
		recursYearly: true,
		remind: true,
		derived: false,
		...over
	};
}

const ahead = (dateSources: UpcomingSource[]) =>
	aheadSection(
		{ read: { dateSources }, contact: { id: HILDE }, viewer: VIEWER },
		{ gifts: { giftDeps: deps } }
	);

const noteIdea = (title: string) =>
	addGift(deps, ACTOR, {
		contactId: HILDE,
		state: 'idea',
		title,
		note: null,
		url: null,
		givenOn: null,
		occasion: null,
		visibility: 'shared'
	});

describe('aheadSection', () => {
	test('a muted date and another person’s date are left out', async () => {
		const { datesAhead } = await ahead([
			source('Name day', '2000-06-20'),
			source('Muted day', '2000-06-21', { remind: false }),
			source('Someone else', '2000-06-22', { contactId: 'otto' })
		]);
		expect(datesAhead.map((date) => date.label)).toEqual(['Name day']);
	});

	test('a date row carries the open idea count and the ready gifts', async () => {
		await noteIdea('Scarf');
		await noteIdea('Book');
		const { giftId } = await noteIdea('Kite');
		await markGiftBought(deps, ACTOR, { contactId: HILDE, giftId, bought: true });
		const { datesAhead } = await ahead([source('Name day', '2000-06-20')]);
		expect(datesAhead).toMatchObject([{ giftIdeas: 2, readyGifts: ['Kite'] }]);
	});

	test('a date past the horizon is left out', async () => {
		expect((await ahead([source('Far', '2000-08-15')])).datesAhead).toEqual([]);
	});
});
