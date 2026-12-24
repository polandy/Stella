import { describe, expect, it } from 'bun:test';
import { addDays } from '#lib/dates/month.js';
import type { UpcomingSource } from '#lib/server/domain/dates/upcoming.js';
import { fakeKinship } from '#lib/server/domain/shared/idea-on-person.fixture.js';
import { fixedClock } from '#lib/server/domain/testing/index.js';
import { routeEvent } from '#lib/server/testing/index.js';
import { readComing } from './coming-data';

// What `/coming` reads (docs/dev/design/screens/coming-up.md), on a day handed in.

const TODAY = '2050-06-15';

const birthday = (contactId: string, on: string): UpcomingSource => ({
	dateId: null,
	contactId,
	contactName: contactId,
	avatarPhotoId: null,
	isDeceased: false,
	kind: 'birthday',
	label: null,
	date: `1990-${on.slice(5)}`,
	recursYearly: true,
	remind: true,
	derived: true
});

interface Household {
	dates?: UpcomingSource[];
	ideas?: string[];
	bought?: { contactId: string; title: string }[];
	plans?: { id: string; when: unknown }[];
}

function read(today: string, { dates = [], ideas = [], bought = [], plans = [] }: Household) {
	const openPlan = (plan: { id: string; when: unknown }) => ({
		...plan,
		contactId: 'c1',
		contactName: 'Cleo',
		avatarPhotoId: null,
		title: plan.id,
		visibility: 'shared',
		hiddenFromPerson: false,
		doneOn: null,
		bookedAt: null,
		createdAt: 0,
		birth: null
	});
	const gifts = {
		listOpenIdeaWhensVisibleTo: async () =>
			ideas.map((contactId) => ({ contactId, when: null, birth: null })),
		listBoughtVisibleTo: async () =>
			bought.map((gift) => ({
				...gift,
				giverContactId: null,
				giverIsHousehold: false,
				giverLeftName: null,
				coGivers: []
			})),
		listPlannedVisibleTo: async () => []
	};
	const services = {
		records: { importantDates: { listSourcesVisibleTo: async () => dates } },
		todos: { todoDeps: { todos: { listOpenVisibleTo: async () => [] } } },
		household: { memberDeps: { members: { listAuthors: async () => [] } } },
		plans: {
			planDeps: { plans: { listOpenVisibleTo: async () => plans.map(openPlan) } }
		},
		relationships: {
			familyReadDeps: {
				family: { loadVisibleGraphWithKinship: async () => ({ graph: { nodes: [], edges: [] } }) }
			}
		},
		gifts: {
			occasionListDeps: {
				occasionList: { entries: async () => [] },
				contacts: { findByIdVisibleTo: async () => null }
			},
			giftDeps: {
				gifts: { ...gifts, listGivenForOccasionVisibleTo: async () => [] },
				contacts: { findByIdVisibleTo: async () => null },
				ownPeople: { membersOwnPeople: async () => [] },
				kinship: fakeKinship(),
				clock: fixedClock(Date.parse(`${today}T12:00:00Z`))
			}
		}
	};
	const { locals } = routeEvent<{ locals: App.Locals }>({ services: services as never });
	return readComing(locals, today);
}

describe('readComing', () => {
	it('lists every date of the next 90 days, more than Home’s five, and none beyond', async () => {
		const offsets = [1, 2, 3, 4, 5, 31, 90, 91];
		const data = await read(TODAY, {
			dates: offsets.map((n) => birthday(`in${n}`, addDays(TODAY, n)))
		});
		expect(data.upcoming.map((date) => date.daysUntil)).toEqual([1, 2, 3, 4, 5, 31, 90]);
	});

	it('gives a date the person’s open ideas and bought gifts', async () => {
		const data = await read(TODAY, {
			dates: [birthday('c1', addDays(TODAY, 3))],
			ideas: ['c1', 'c1'],
			bought: [{ contactId: 'c1', title: 'Kite' }]
		});
		expect(data.upcoming).toMatchObject([{ giftIdeas: 2, readyGifts: ['Kite'] }]);
	});

	it('names Christmas once it is near, and not before', async () => {
		expect((await read('2050-12-15', {})).christmas).toMatchObject({ daysUntil: 9 });
		expect((await read(TODAY, {})).christmas).toBeNull();
	});

	it('counts the days left to the month’s last', async () => {
		expect((await read(TODAY, {})).daysLeftInMonth).toBe(15);
	});

	it('places an outing of the running month on its last day, so it is not overdue', async () => {
		const data = await read(TODAY, {
			plans: [{ id: 'june', when: { kind: 'in_month', on: '2050-06' } }]
		});
		expect(data.plans.coming.map((row) => row.on)).toEqual(['2050-06-30']);
	});
});
