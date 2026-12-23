import { monthOf } from './when';

const NUMBER = /\b\d{1,3}\b/g;
const AGE_UNIT = /^\s*(jahre?n?|years?|yrs?)(?!\p{L})/iu;
const TIME_BEFORE = /(\b(um|at|gegen)\s+|\d[.:])$/i;
const TIME_AFTER = /^([.:]\d|\s*(uhr|h|pm|[ap]\.m\.|o['’]clock)(?!\p{L}))/iu;
/** Only before what is counted: any other word may start the next sentence. */
const ORDINAL_AFTER = /^\.\s*(klasse|kindergartenjahr|schuljahr|lehrjahr|mal)(?!\p{L})/iu;

/** Two digits after a month's name with no unit, or digits after an apostrophe, are a year cut short. */
const isShortYear = (before: string, digits: string, after: string): boolean =>
	/['’]$/.test(before) ||
	(digits.length === 2 &&
		!AGE_UNIT.test(after) &&
		monthOf(/(\p{L}+)\.?\s*$/u.exec(before.toLowerCase())?.[1] ?? '') > 0);

/** *3. Mai* is the day, even where a second 3 would leave the date readable without it. */
const isDayOfMonth = (after: string): boolean =>
	monthOf(/^\.\s*(\p{L}+)/u.exec(after.toLowerCase())?.[1] ?? '') > 0;

const isTimeOrOrdinal = (before: string, after: string): boolean =>
	TIME_BEFORE.test(before) || TIME_AFTER.test(after) || ORDINAL_AFTER.test(after);

/** The age a birthday's words state: the first number their day reads the same without. */
export function ageIn(text: string, dayOf: (said: string) => string | null): number | null {
	const day = dayOf(text);
	const found = [...text.matchAll(NUMBER)].find(({ 0: digits, index }) => {
		const before = text.slice(0, index);
		const after = text.slice(index + digits.length);
		if (isShortYear(before, digits, after) || isDayOfMonth(after)) return false;
		if (isTimeOrOrdinal(before, after)) return false;
		return dayOf(before + after) === day;
	});
	return found ? Number(found[0]) : null;
}
