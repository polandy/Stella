import { monthOf } from './when';

const NUMBER = /\b\d{1,3}\b/g;
const AGE_UNIT = /^\s*(jahre?n?|years?|yrs?)(?!\p{L})/iu;
const TO = String.raw`\s*(?:[-–—]|bis|to(?!\p{L}))\s*`;
/** The minutes of *3 Uhr 30*, unless an age unit or a birthday word claims the number. */
const UHR_MINUTES = String.raw`[0-5]?\d(?!\d|-?jährig|\s*(?:jahre?n?|years?|yrs?)(?!\p{L})|\.\s*\p{L}*(?:geburtstag|wiegenfest|geburi))`;
const UHR = String.raw`uhr(?:\s*${UHR_MINUTES})?`;
/** *3.05* reads as a day and month, so only a word can make it a time. */
const DAY_MONTH = String.raw`(?:0?[1-9]|[12]\d|3[01])\.(?:0[1-9]|1[0-2])(?!\d)`;
/** *h* and the like after an hour; *am* is apart, being German too. */
const TIME_WORD = String.raw`\s*(?:uhr|h|pm|[ap]\.m\.|o['’]clock)(?!\p{L})`;
/** A spaced *am* is German too, so it counts only where no date or word follows. */
const AM = String.raw`(?:am(?!\p{L})|\s+am(?!\s*[\p{L}\d]))`;
/** What makes the number before it a clock time: *14 Uhr*, *14h*, *14:30*, *2pm*. */
const CLOCK = String.raw`(?:${UHR}|\d\s*h(?:\d{2})?|\d\s*[ap]\.m\.|\d\s*pm|\d\s*am|o['’]clock|\d:\d{2}|\b(?<!\d\.)(?!${DAY_MONTH})\d{1,2}\.\d{2})`;
const leadingTo = (leads: string[]) => new RegExp(leads.map((lead) => `${lead}$`).join('|'), 'iu');
const UNIT = String.raw`\s*min(?:uten|utes?|s)?\.?`;
const FROM = String.raw`(?:vor|nach|ab|past)`;
/** *7 to 8 kids* is a range, so these need a usual count of minutes or their unit. */
const TOWARDS = String.raw`(?:(?:5|10|20|25|five|ten|twenty(?:-five)?)(?:${UNIT})?|\d{1,2}${UNIT})\s+(?:to|before|after)`;
const HOUR_WORD = String.raw`(?:eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?!\p{L})`;
/** What may lead up to an hour's digits: *halb*, *viertel nach*, *10 vor*, *kurz nach*. */
const SPOKEN = [
	String.raw`\b(?:(?:drei)?viertel(?:\s+(?:vor|nach|ab))?|halb|half(?:\s+past)?|quarter\s+(?:past|to))\s+`,
	String.raw`\b(?:\d{1,2}|fünf|zehn|zwanzig|five|ten|twenty(?:-five)?)(?:${UNIT})?\s+${FROM}\s+`,
	String.raw`\b${TOWARDS}\s+`,
	String.raw`\b(?:kurz|gleich|knapp)\s+(?:vor|nach)\s+`,
	String.raw`\b(?:shortly|just)\s+(?:before|after)\s+`
];
/** An hour however it is said: *14:30*, *2am*, *2 o'clock*, *halb 3*. */
const HOUR = String.raw`(?:${SPOKEN.join('|')}){0,2}\d{1,2}(?:[.:h]\d{2})?(?:\s*(?:${UHR}|h|am|pm|[ap]\.m\.|o['’]clock))?`;
const TIME_BEFORE = leadingTo([
	String.raw`\b(?:um|at|gegen)\s+`,
	...SPOKEN,
	// *und* joins two hours only here: a plain "and" may stand before an age.
	String.raw`\b(?:zwischen|between)\s+(?:${HOUR}\s*(?:und|and)\s+)?`,
	String.raw`\d[.:]`
]);
/** The second end of a range, which an age unit overrules: *15 Uhr - 7 Jahre*. */
const RANGE_END_BEFORE = leadingTo([
	`${CLOCK}${TO}`,
	`(?:${SPOKEN.join('|')}){1,2}\\d{1,2}${TO}`,
	String.raw`\b(?:um|at|gegen|zwischen|between)\s+${HOUR}${TO}`
]);
/** The hour, the minutes from one, or the start of a range that ends in one: *14-16 Uhr*. */
const TIME_AFTER = new RegExp(
	[
		String.raw`^[.:]\d`,
		String.raw`^(?:${TO}\d{1,2})?${TIME_WORD}`,
		String.raw`^${TO}(?!${DAY_MONTH}(?!${TIME_WORD}|${AM}))\d{1,2}[.:]\d`,
		String.raw`^\s*am${TO}\d{1,2}(?![\d.])`,
		String.raw`^${TO}\d{1,2}${AM}`
	].join('|'),
	'iu'
);
/** *7 nach zwei Jahren* counts a span, not an hour. */
const SPAN = String.raw`(?:jahre?n?|monate?n?|wochen?|tage?n?|stunden?|years?|months?|weeks?|days?|hours?)(?!\p{L})`;
/** Minutes from an hour, read from their own digits on. */
const MINUTES = new RegExp(
	String.raw`^(?:\d{1,2}(?:${UNIT})?\s+${FROM}|${TOWARDS})\s+(?:(?:halb|viertel)\s+)?(?:\d{1,2}(?!\d)|${HOUR_WORD})(?!\s*${SPAN})`,
	'iu'
);
const AFTER_UHR = /\d\s*uhr\s*$/iu;
const IS_UHR_MINUTES = new RegExp(`^${UHR_MINUTES}`, 'iu');
/** The end of *2 to 4 am*; alone, a number before *am* may be the age. */
const AFTER_RANGE_DASH = leadingTo([String.raw`\d${TO}`]);
const SPACED_AM = new RegExp(String.raw`^(?=\s)${AM}`, 'iu');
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

/** A German article or possessive before *2.* counts something, unless that is the birthday. */
const COUNTING_BEFORE =
	/(?<!\p{L})(der|die|das|des|dem|den|ein(e[mnrs]?)?|([mds]ein|ihr|unser|euer|eur)(e[mnrs]?)?|im|zum|zur|beim|vom)\s+$/iu;
const COUNTED_AFTER = /^\.\s*(?!\p{L}*(?:geburtstag|wiegenfest|geburi))\p{L}/iu;

const isOrdinal = (before: string, after: string): boolean =>
	ORDINAL_AFTER.test(after) || (COUNTING_BEFORE.test(before) && COUNTED_AFTER.test(after));

/** *7 ab 3. Mai* or *ab 1.9.* starts on a date, not at an hour. */
const isMinutes = (said: string): boolean => {
	const found = MINUTES.exec(said);
	if (!found) return false;
	const rest = said.slice(found[0].length);
	return !isDayOfMonth(rest) && !/^\.\s*\d{1,2}\./.test(rest);
};

const isTimeOrOrdinal = (before: string, digits: string, after: string): boolean =>
	isMinutes(digits + after) ||
	(AFTER_UHR.test(before) && IS_UHR_MINUTES.test(digits + after)) ||
	TIME_BEFORE.test(before) ||
	(RANGE_END_BEFORE.test(before) && !AGE_UNIT.test(after)) ||
	TIME_AFTER.test(after) ||
	(AFTER_RANGE_DASH.test(before) && SPACED_AM.test(after)) ||
	isOrdinal(before, after);

/** The age a birthday's words state: the first number their day reads the same without. */
export function ageIn(text: string, dayOf: (said: string) => string | null): number | null {
	const day = dayOf(text);
	const found = [...text.matchAll(NUMBER)].find(({ 0: digits, index }) => {
		const before = text.slice(0, index);
		const after = text.slice(index + digits.length);
		if (isShortYear(before, digits, after) || isDayOfMonth(after)) return false;
		if (isTimeOrOrdinal(before, digits, after)) return false;
		return dayOf(before + after) === day;
	});
	return found ? Number(found[0]) : null;
}
