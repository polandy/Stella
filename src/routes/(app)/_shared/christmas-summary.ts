import { christmasFrom } from '#lib/gifts/idea-list.js';
import type { RequestEvent } from '@sveltejs/kit';
import { readChristmasList } from './christmas-list';

/** Home names Christmas from this many days before Christmas Eve. */
const NAMED_FROM_DAYS = 14;

/** Christmas Eve's gift state for *This week*, or null while it is further off. */
export async function readChristmas(locals: RequestEvent['locals'], today: string) {
	const { date, daysUntil } = christmasFrom(today);
	if (daysUntil > NAMED_FROM_DAYS) return null;
	const { people, counts } = await readChristmasList(locals, today);
	return {
		date,
		daysUntil,
		people: people.length,
		...counts,
		firstWithNothing: people.find((person) => person.state === 'nothing')?.firstName ?? null
	};
}
