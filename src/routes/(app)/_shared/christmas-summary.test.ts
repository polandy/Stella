import { describe, expect, it } from 'bun:test';
import { addDays } from '#lib/dates/month.js';
import { christmasFrom } from '#lib/gifts/idea-list.js';
import { addGift } from '#lib/server/domain/gifts/gifts.js';
import { createServices } from '#lib/server/services/app-services.js';
import { demoServicesWiring } from '#lib/server/testing/demo-services.js';
import { MEMBER, routeEvent } from '#lib/server/testing/index.js';
import { readChristmas } from './christmas-summary';

// Home's Christmas row counts everybody on the list, from fourteen days before Christmas Eve.

function setup() {
	const wiring = demoServicesWiring((sqlite) => sqlite.exec('DELETE FROM gift'));
	const services = createServices(wiring);
	const member = wiring.sqlite
		.query<{ id: string; householdId: string }, []>(
			`SELECT u.id, u.household_id AS householdId FROM user u LIMIT 1`
		)
		.get()!;
	const people = wiring.sqlite
		.query<{ id: string; firstName: string }, [string]>(
			`SELECT id, COALESCE(NULLIF(TRIM(first_name), ''), display_name) AS firstName FROM contact WHERE household_id = ? AND archived_at IS NULL AND visibility = 'shared' ORDER BY id LIMIT 2`
		)
		.all(member.householdId);
	const user = { ...MEMBER, id: member.id, householdId: member.householdId };
	let reads = 0;
	const listOccasionEntries = services.gifts.occasionListDeps.occasionList.entries;
	services.gifts.occasionListDeps.occasionList.entries = async (...args) => {
		reads++;
		return listOccasionEntries.apply(services.gifts.occasionListDeps.occasionList, args);
	};
	const givenLastYear = (contactId: string, eve: string) =>
		addGift(
			services.gifts.giftDeps,
			{ userId: user.id, householdId: user.householdId },
			{
				contactId,
				state: 'given',
				title: 'Scarf',
				visibility: 'shared',
				note: null,
				url: null,
				givenOn: addDays(eve, -365),
				occasion: 'christmas'
			}
		);
	const read = (today: string) => {
		const { locals } = routeEvent<{ locals: App.Locals }>({ services, user });
		return readChristmas(locals, today);
	};
	return { people, givenLastYear, read, reads: () => reads };
}

describe('readChristmas', () => {
	it('fifteen days before Christmas Eve the list is not read', async () => {
		const { read, reads } = setup();
		expect(await read('2050-12-09')).toBeNull();
		expect(reads()).toBe(0);
	});

	it('is null on 25 December', async () => {
		expect(await setup().read('2050-12-25')).toBeNull();
	});

	it('counts a person without any idea and names the first with nothing', async () => {
		const { people, givenLastYear, read } = setup();
		await givenLastYear(people[0]!.id, christmasFrom('2050-12-10').date);
		expect(await read('2050-12-10')).toMatchObject({
			date: '2050-12-24',
			daysUntil: 14,
			people: 1,
			ready: 0,
			toBuy: 0,
			nothing: 1,
			firstWithNothing: people[0]!.firstName
		});
	});

	it('nobody on the list gives zeros and no name, on Christmas Eve itself', async () => {
		expect(await setup().read('2050-12-24')).toEqual({
			date: '2050-12-24',
			daysUntil: 0,
			people: 0,
			ready: 0,
			toBuy: 0,
			nothing: 0,
			firstWithNothing: null
		});
	});
});
