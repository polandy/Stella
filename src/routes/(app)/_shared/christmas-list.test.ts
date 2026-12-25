import { describe, expect, it } from 'bun:test';
import { addDays } from '#lib/dates/month.js';
import { christmasFrom } from '#lib/gifts/idea-list.js';
import { markGiftBought } from '#lib/server/domain/gifts/bought.js';
import { addGift } from '#lib/server/domain/gifts/gifts.js';
import { takeOffOccasionList } from '#lib/server/domain/gifts/occasion-list.js';
import { createServices } from '#lib/server/services/app-services.js';
import { demoServicesWiring } from '#lib/server/testing/demo-services.js';
import { MEMBER, routeEvent } from '#lib/server/testing/index.js';
import { readChristmasList } from './christmas-list';

// The list both Home's row and the Christmas card count (docs/dev/features/2.25-gifts.md §2.25.18), on a day handed in.

const TODAY = '2050-12-10';
const EVE = christmasFrom(TODAY).date;

function setup() {
	const wiring = demoServicesWiring((sqlite) => sqlite.exec('DELETE FROM gift'));
	const services = createServices(wiring);
	const member = wiring.sqlite
		.query<{ id: string; householdId: string }, []>(
			`SELECT u.id, u.household_id AS householdId FROM user u LIMIT 1`
		)
		.get()!;
	const people = wiring.sqlite
		.query<{ id: string }, [string]>(
			`SELECT id FROM contact WHERE household_id = ? AND archived_at IS NULL AND visibility = 'shared' ORDER BY id LIMIT 3`
		)
		.all(member.householdId);
	const user = { ...MEMBER, id: member.id, householdId: member.householdId };
	const actor = { userId: user.id, householdId: user.householdId };
	const gift = {
		state: 'idea' as const,
		title: 'Scarf',
		visibility: 'shared' as const,
		note: null,
		url: null,
		givenOn: null,
		occasion: null
	};
	const givenLastYear = (contactId: string) =>
		addGift(services.gifts.giftDeps, actor, {
			...gift,
			contactId,
			state: 'given',
			givenOn: addDays(EVE, -365),
			occasion: 'christmas'
		});
	const idea = (contactId: string) =>
		addGift(services.gifts.giftDeps, actor, {
			...gift,
			contactId,
			when: { kind: 'on_date', on: EVE }
		});
	const read = () => {
		const { locals } = routeEvent<{ locals: App.Locals }>({ services, user });
		return readChristmasList(locals, TODAY);
	};
	return { wiring, services, user, actor, people, givenLastYear, idea, read };
}

describe('readChristmasList', () => {
	it('a person given to last Christmas and without an idea counts as nothing', async () => {
		const { people, givenLastYear, read } = setup();
		await givenLastYear(people[0]!.id);
		const list = await read();
		expect(list).toMatchObject({ eve: EVE, daysUntil: 14 });
		expect(list.people).toMatchObject([{ contactId: people[0]!.id, state: 'nothing' }]);
		expect(list.counts).toEqual({ ready: 0, toBuy: 0, nothing: 1 });
	});

	it('counts ready, to buy and nothing side by side', async () => {
		const { services, actor, people, givenLastYear, idea, read } = setup();
		const { giftId } = await idea(people[0]!.id);
		await markGiftBought(services.gifts.giftDeps, actor, {
			contactId: people[0]!.id,
			giftId,
			bought: true
		});
		await idea(people[1]!.id);
		await givenLastYear(people[2]!.id);
		expect((await read()).counts).toEqual({ ready: 1, toBuy: 1, nothing: 1 });
	});

	it('a person taken off is not counted', async () => {
		const { services, user, people, givenLastYear, read } = setup();
		await givenLastYear(people[0]!.id);
		await takeOffOccasionList(services.gifts.occasionListDeps, user, {
			occasion: 'christmas',
			contactId: people[0]!.id
		});
		const list = await read();
		expect(list.people).toEqual([]);
		expect(list.counts).toEqual({ ready: 0, toBuy: 0, nothing: 0 });
	});

	it('nobody gives zero counts and no name', async () => {
		const list = await setup().read();
		expect(list.people).toEqual([]);
		expect(list.counts).toEqual({ ready: 0, toBuy: 0, nothing: 0 });
	});

	it('an archived person is not counted', async () => {
		const { wiring, people, givenLastYear, read } = setup();
		await givenLastYear(people[0]!.id);
		await givenLastYear(people[1]!.id);
		wiring.sqlite.query('UPDATE contact SET archived_at = 1 WHERE id = ?').run(people[0]!.id);
		const list = await read();
		expect(list.people.map((p) => p.contactId)).toEqual([people[1]!.id]);
		expect(list.counts.nothing).toBe(1);
	});
});
