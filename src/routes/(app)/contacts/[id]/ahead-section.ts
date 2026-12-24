import { PERSON_DATE_DAYS } from '#lib/calendar/person-ahead.js';
import { todayFor } from '#lib/dates/today.js';
import { upcomingDates } from '#lib/server/domain/dates/upcoming.js';
import { readyGifts } from '#lib/server/domain/gifts/bought.js';
import { countOpenIdeas, type GiftDeps } from '#lib/server/domain/gifts/gifts.js';
import type { PersonRead } from './read-person-page';
import type { SectionInput } from './sections/input';

/** This person's next dates with their gift line, as *Next with …* lists them; muted ones left out, as on Home. */
export async function aheadSection(
	{
		read,
		contact,
		viewer
	}: {
		read: Pick<PersonRead, 'dateSources'>;
		contact: { id: string };
		viewer: SectionInput['viewer'];
	},
	{
		gifts
	}: {
		gifts: { giftDeps: Pick<GiftDeps, 'gifts' | 'ownPeople' | 'kinship' | 'contacts' | 'clock'> };
	}
) {
	const dates = upcomingDates(
		read.dateSources.filter((source) => source.contactId === contact.id),
		todayFor(gifts.giftDeps.clock),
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
