import { PERSON_DATE_DAYS } from '#lib/calendar/person-ahead.js';
import { todayFor } from '#lib/dates/today.js';
import { systemClock } from '#lib/server/clock.js';
import { upcomingDates } from '#lib/server/domain/dates/upcoming.js';
import { readyGifts } from '#lib/server/domain/gifts/bought.js';
import { countOpenIdeas } from '#lib/server/domain/gifts/gifts.js';
import type { AppServices } from '#lib/server/services/app-services.js';
import type { SectionInput } from './sections/input';

/** This person's next dates with their gift line, as *Next with …* lists them; muted ones left out, as on Home. */
export async function aheadSection(
	{ read, contact, viewer }: SectionInput,
	{ gifts }: Pick<AppServices, 'gifts'>
) {
	const dates = upcomingDates(
		read.dateSources.filter((source) => source.contactId === contact.id),
		todayFor(systemClock),
		{ horizonDays: PERSON_DATE_DAYS, limit: Number.POSITIVE_INFINITY }
	);
	const people = dates.length === 0 ? [] : [contact.id];
	const [ideas, ready] = await Promise.all([
		countOpenIdeas(gifts.giftDeps, viewer, people),
		readyGifts(gifts.giftDeps, viewer, people)
	]);
	return {
		datesAhead: dates.map((date) => ({
			...date,
			giftIdeas: ideas.get(contact.id) ?? 0,
			readyGifts: ready.get(contact.id) ?? []
		}))
	};
}
