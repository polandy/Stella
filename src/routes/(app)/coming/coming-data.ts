import { urgencyDay } from '#lib/calendar/urgency-day.js';
import { daysBetween } from '#lib/dates/month.js';
import { requireViewer } from '#lib/server/auth/guards.js';
import { upcomingDates } from '#lib/server/domain/dates/upcoming.js';
import { readyGifts } from '#lib/server/domain/gifts/bought.js';
import { countOpenIdeas } from '#lib/server/domain/gifts/gifts.js';
import { monthEnd } from '#lib/when/resolve.js';
import type { RequestEvent } from '@sveltejs/kit';
import { readChristmas } from '../_shared/christmas-summary';
import { readHomePlans } from '../_shared/household-plans';
import { readHouseholdTodos } from '../_shared/household-todos';

/** How far ahead the page lists dates (docs/dev/design/screens/coming-up.md). */
const HORIZON_DAYS = 90;

/** What `/coming` shows on `day`. */
export async function readComing(locals: RequestEvent['locals'], day: string) {
	const viewer = requireViewer(locals);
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
		plans: {
			asking: plans.asking,
			coming: plans.every.map((row) => ({ ...row, on: urgencyDay(row.plan.when!, row, day) }))
		},
		christmas
	};
}
