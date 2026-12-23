import { daysBetween } from '#lib/dates/month.js';
import { todayFor } from '#lib/dates/today.js';
import { requireViewer } from '#lib/server/auth/guards.js';
import { systemClock } from '#lib/server/clock.js';
import { upcomingDates } from '#lib/server/domain/dates/upcoming.js';
import { readyGifts } from '#lib/server/domain/gifts/bought.js';
import { countOpenIdeas } from '#lib/server/domain/gifts/gifts.js';
import { monthEnd } from '#lib/when/resolve.js';
import { readChristmas } from '../_shared/christmas-summary';
import { dateRemindingActions } from '../_shared/date-reminding';
import { householdPlanActions, readHomePlans } from '../_shared/household-plans';
import { householdTodoActions, readHouseholdTodos } from '../_shared/household-todos';
import type { Actions, PageServerLoad } from './$types';

/** How far ahead the page lists dates (docs/dev/design/screens/coming-up.md). */
const HORIZON_DAYS = 90;

export const load: PageServerLoad = async ({ locals }) => {
	const viewer = requireViewer(locals);
	const day = todayFor(systemClock);
	const [dateSources, todos, plans] = await Promise.all([
		locals.services.records.importantDates.listSourcesVisibleTo(viewer),
		readHouseholdTodos(locals),
		// No date lines here: every dated outing is a row of its own.
		readHomePlans(locals, [], day)
	]);
	const dates = upcomingDates(dateSources, day, {
		horizonDays: HORIZON_DAYS,
		limit: Number.POSITIVE_INFINITY
	});
	const people = dates.map((date) => date.contactId);
	const [ideas, ready, christmas] = await Promise.all([
		countOpenIdeas(locals.services.gifts.giftDeps, viewer, people),
		readyGifts(locals.services.gifts.giftDeps, viewer, people),
		readChristmas(locals.services.gifts.giftDeps, viewer, dateSources, day)
	]);

	return {
		today: day,
		daysLeftInMonth: daysBetween(day, monthEnd(day.slice(0, 7))),
		todos,
		upcoming: dates.map((date) => ({
			...date,
			giftIdeas: ideas.get(date.contactId) ?? 0,
			readyGifts: ready.get(date.contactId) ?? []
		})),
		plans: { asking: plans.asking, coming: plans.every },
		christmas
	};
};

export const actions = {
	...householdTodoActions('/coming'),
	...householdPlanActions('/coming'),
	...dateRemindingActions(() => '/coming')
} satisfies Actions;
