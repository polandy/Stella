import { isRealCalendarDay } from '../dates/calendar';
import { sinceLabel, type DateLanguage } from '../dates/labels';

// The model hands over the words of time, Stella works out the day (docs/dev/02 §2.28.4).

export type Occasion = 'birthday' | 'christmas' | 'anniversary';

/** What the day is for: a thing that happened, a thing still to do, or a yearly day. */
export type Lies = 'behind' | 'ahead' | 'yearly';

export interface ResolvedWhen {
	/** `YYYY-MM-DD`; `--MM-DD` for a yearly day without a year; null when the words name none. */
	day: string | null;
	/** `YYYY-MM` when only a month is named. */
	month: string | null;
	occasion: Occasion | null;
}

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');
const msOf = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** 29 February in a year without one is the 28th. */
const real = (iso: string) =>
	Number.isNaN(msOf(iso)) || isoOf(msOf(iso)) !== iso ? iso.replace('-02-29', '-02-28') : iso;
const shifted = (iso: string, days: number) => isoOf(msOf(iso) + days * DAY_MS);

const MONTHS: readonly RegExp[] = [
	/^(januar|january|jan|jänner)$/,
	/^(februar|february|feb)$/,
	/^(märz|maerz|march|mar|mrz)$/,
	/^(april|apr)$/,
	/^(mai|may)$/,
	/^(juni|june|jun)$/,
	/^(juli|july|jul)$/,
	/^(august|aug)$/,
	/^(september|sept|sep)$/,
	/^(oktober|october|okt|oct)$/,
	/^(november|nov)$/,
	/^(dezember|december|dez|dec)$/
];
export const monthOf = (word: string) => MONTHS.findIndex((month) => month.test(word)) + 1;
const WEEKDAYS: readonly RegExp[] = [
	/^(sonntag|sunday)s?$/,
	/^(montag|monday)s?$/,
	/^(dienstag|tuesday)s?$/,
	/^(mittwoch|wednesday)s?$/,
	/^(donnerstag|thursday)s?$/,
	/^(freitag|friday)s?$/,
	/^(samstag|sonnabend|saturday)s?$/
];
const NUMBERS: Record<string, number> = {
	ein: 1,
	eine: 1,
	einem: 1,
	einer: 1,
	one: 1,
	a: 1,
	an: 1,
	zwei: 2,
	two: 2,
	drei: 3,
	three: 3,
	vier: 4,
	four: 4,
	fünf: 5,
	five: 5,
	sechs: 6,
	six: 6,
	sieben: 7,
	seven: 7,
	acht: 8,
	eight: 8,
	neun: 9,
	nine: 9,
	zehn: 10,
	ten: 10
};
const numberOf = (word: string) =>
	/^\d{1,3}$/.test(word) ? Number(word) : (NUMBERS[word] ?? null);

/** Gregorian Easter Sunday (Butcher). */
function easter(year: number): string {
	const a = year % 19,
		b = Math.floor(year / 100),
		c = year % 100;
	const d = Math.floor(b / 4),
		e = b % 4,
		f = Math.floor((b + 8) / 25),
		g = Math.floor((b - f + 1) / 3);
	const h = (19 * a + b - d - g + 15) % 30,
		i = Math.floor(c / 4),
		k = c % 4;
	const l = (32 + 2 * e + 2 * i - h - k) % 7,
		m = Math.floor((a + 11 * h + 22 * l) / 451);
	const month = Math.floor((h + l - 7 * m + 114) / 31);
	return `${year}-${pad(month)}-${pad(((h + l - 7 * m + 114) % 31) + 1)}`;
}

const CHRISTMAS = /weihnacht|christmas|xmas|heilig(e[rnm]?)?\s*abend/;
const SECOND_DAY =
	/(\b(zweite[rnm]?|second)|\b2(\.|nd))\s*(weihnachts(feier)?tag|christmas day|day of christmas)/;

/** Named days by the words that name them; Christmas is the 24th, the evening presents are given (docs/dev/02 §2.25.6). */
const NAMED: readonly { words: RegExp; on: (year: number) => string; occasion: Occasion | null }[] =
	[
		{ words: SECOND_DAY, on: (y) => `${y}-12-26`, occasion: 'christmas' },
		{
			words: /weihnachts(feier)?tag|christmas day/,
			on: (y) => `${y}-12-25`,
			occasion: 'christmas'
		},
		{ words: CHRISTMAS, on: (y) => `${y}-12-24`, occasion: 'christmas' },
		{ words: /nikolaus|samichlaus|st\.? nicholas/, on: (y) => `${y}-12-06`, occasion: null },
		{ words: /silvester|new year.?s eve/, on: (y) => `${y}-12-31`, occasion: null },
		{ words: /neujahr|new year/, on: (y) => `${y}-01-01`, occasion: null },
		{ words: /ostern|easter/, on: easter, occasion: null }
	];

/** The one of last, this and next year's days nearest to today; a day still to do is never one gone by. */
function nearest(on: (year: number) => string, today: string, lies: Lies): string {
	const year = Number(today.slice(0, 4));
	const days = [year - 1, year, year + 1].map(on).filter((day) => lies !== 'ahead' || day >= today);
	const away = (day: string) => Math.abs(msOf(day) - msOf(today));
	return days.reduce((best, day) => (away(day) < away(best) ? day : best));
}

const LAST = /\b(letzt\w*|vergangen\w*|vorig\w*|last|previous)\b/;
const NEXT = /\b(nächst\w*|kommend\w*|next|coming)\b/;

const RELATIVE_DAYS: readonly (readonly [RegExp, number])[] = [
	[/\b(vorgestern|day before yesterday)\b/, -2],
	[/\b(gestern|yesterday)\b/, -1],
	[/(übermorgen|day after tomorrow)/, 2],
	[/\b(heute|today|tonight|jetzt gerade)\b/, 0],
	[/^(morgen|tomorrow)\b|\b(bis morgen|by tomorrow)\b/, 1]
];

const SPAN = /(?:^|\s)(vor|in)?\s*(\S+)\s+(tag|woche|jahr|day|week|year)(?:en|e|s|n)?\b\s*(ago)?/;
/** A month or year span without a number Stella can count; months are never counted. */
const UNCOUNTED = /\b(vor|in)\s+(\S+\s+){0,3}?(monat(en)?|jahren)\b|\b(months?|years?) ago\b/;
/** A day or longer, in either language; a part of an hour does not move the day. */
const UNIT = String.raw`(?:(?:tag|monat|jahr)(?:es|en|e|s|n)?|wochen?|jahr(?:hundert|zehnt)(?:es|en|e|s)?|(?:day|week|month|year|decade)s?|century|centuries)\b`;
/** Halves and quarters, which Stella cannot count: before the unit (*eine halbe Woche*) or after it (*a week and a half*). */
const PART_SPAN = new RegExp(
	[
		String.raw`(?:anderthalb[\s-]*|halb(?:e[mnrs]?)?[\s-]+|halb(?=jahr|monat)|viertel[\s-]*|(?:[½¼¾]|\b[13]\/[24]|\d[.,](?:5|25|75))[\s-]*)${UNIT}`,
		String.raw`\b(?:half|quarters?)[\s-]+(?:of )?(?:(?:a|an) )?${UNIT}`,
		String.raw`\b${UNIT} (?:and (?:a )?(?:half|quarter)|und (?:ein(?:e|em|en|er|es)? )?(?:halb|viertel)(?![\s-]*st[uü]nd)\w*)\b(?![\s-]*(?:an? )?(?:stunde|hour))`
	].join('|')
);
/** A year written out, or closing a date: it dates the words whatever span stands beside it. */
const SAID_YEAR = /\b(19|20)\d{2}\b|\b\d{1,2}\.\s?\d{1,2}\.\s?\d{2}\b/;

/** The span the words count from today, in days or in years; negative lies behind. */
function spanOf(said: string): { days: number } | { years: number } | null {
	const [, lead, word = '', unit = '', ago] = SPAN.exec(said) ?? [];
	const count = numberOf(word);
	if (count === null || !(lead || ago)) return null;
	const signed = lead === 'in' ? count : -count;
	if (/jahr|year/.test(unit)) return { years: signed };
	return { days: signed * (/woche|week/.test(unit) ? 7 : 1) };
}

/** Years counted by name: *letztes Jahr*, never *letzten Jahrestag*. */
const NAMED_YEARS: readonly (readonly [RegExp, number])[] = [
	[/\bvorletzt\w*\s+jahr(es)?\b|\byear before last\b/, -2],
	[/\b(letzt\w*|vergangen\w*|vorig\w*|last|previous)\s+(jahr(es)?|year)\b/, -1],
	[/\b(nächst\w*|kommend\w*|next|coming)\s+(jahr(es)?|year)\b/, 1]
];

/** An occasion's day: the year meant, else the last or next one said, else the nearest. */
function occasionDay(
	on: (year: number) => string,
	said: string,
	today: string,
	lies: Lies,
	meant: string | null
): string {
	const year = meant ?? /\b(19|20)\d{2}\b/.exec(said)?.[0];
	if (year) return on(Number(year));
	const now = Number(today.slice(0, 4));
	if (LAST.test(said)) return on(now) < today ? on(now) : on(now - 1);
	if (NEXT.test(said)) return on(now) > today ? on(now) : on(now + 1);
	return nearest(on, today, lies);
}

const NOTHING: ResolvedWhen = { day: null, month: null, occasion: null };

/** The day and occasion the words of time name; `birthday` is the person's, for *zum Geburtstag*. */
export function resolveWhen(
	words: string | null,
	today: string,
	lies: Lies,
	birthday: string | null
): ResolvedWhen {
	const said = (words ?? '').toLowerCase().trim();
	if (!said) return NOTHING;
	const occasion: Occasion | null = CHRISTMAS.test(said)
		? 'christmas'
		: /geburtstag|birthday/.test(said)
			? 'birthday'
			: /hochzeitstag|jahrestag|anniversary/.test(said)
				? 'anniversary'
				: null;
	const at = (day: string | null, month: string | null = null): ResolvedWhen => ({
		day,
		month,
		occasion
	});
	/** A yearly day told from today or by an occasion says no year it began. */
	const yearless = (day: string) => (lies === 'yearly' ? `--${day.slice(5)}` : day);

	const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(said);
	if (iso) return at(iso[0]);
	const part = PART_SPAN.test(said);
	const span = part ? null : spanOf(said);
	if (!SAID_YEAR.test(said) && (part || (span === null && UNCOUNTED.test(said)))) return at(null);
	const spanYears = span && 'years' in span ? span.years : null;
	const spanDays = span && 'days' in span ? span.days : null;
	const years = spanYears ?? NAMED_YEARS.find(([phrase]) => phrase.test(said))?.[1] ?? null;
	// Relative days come before an occasion: *heute zum Geburtstag* is today.
	const offset = RELATIVE_DAYS.find(([word]) => word.test(said))?.[1] ?? null;
	if (offset !== null || spanDays !== null) {
		const counted = shifted(today, (offset ?? 0) + (spanDays ?? 0));
		if (years === null) return at(yearless(counted));
		return at(real(`${Number(counted.slice(0, 4)) + years}${counted.slice(4)}`));
	}

	const year = Number(today.slice(0, 4));
	// A counted year wins over one written beside it, so `givenDay` finds no year open.
	const meant = years === null ? null : String(year + years);
	/** A day and month said, with its year or the one its kind asks for. */
	const dated = (day: number, month: number, saidYear: string | undefined) => {
		const on = (y: number) => real(`${y}-${pad(month)}-${pad(day)}`);
		if (saidYear) return on(saidYear.length === 2 ? 2000 + Number(saidYear) : Number(saidYear));
		if (lies === 'yearly') return `--${pad(month)}-${pad(day)}`;
		if (lies === 'ahead') return on(year) >= today ? on(year) : on(year + 1);
		return on(year) <= today ? on(year) : on(year - 1);
	};
	const numeric = /\b(\d{1,2})\.\s?(\d{1,2})\.(?:\s?(\d{4}|\d{2}))?/.exec(said);
	if (numeric) return at(dated(Number(numeric[1]), Number(numeric[2]), meant ?? numeric[3]));
	const tokens = said.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
	const monthAt = tokens.findIndex((token) => monthOf(token) > 0);
	const saidYear = meant ?? tokens.find((token) => /^(19|20)\d{2}$/.test(token));
	if (monthAt >= 0) {
		const month = monthOf(tokens[monthAt] ?? '');
		const near = [tokens[monthAt - 1], tokens[monthAt + 1]]
			.map((token) => /^(\d{1,2})(st|nd|rd|th)?$/.exec(token ?? '')?.[1])
			.find((token) => token !== undefined);
		if (near) return at(dated(Number(near), month, saidYear));
		const on = (y: number) => `${y}-${pad(month)}`;
		const thisMonth = today.slice(0, 7);
		const chosen = saidYear
			? on(Number(saidYear))
			: lies === 'ahead'
				? on(year) >= thisMonth
					? on(year)
					: on(year + 1)
				: on(year) <= thisMonth
					? on(year)
					: on(year - 1);
		return at(null, chosen);
	}

	const named = NAMED.find(({ words: name }) => name.test(said));
	if (named) {
		const day = occasionDay(named.on, said, today, lies, meant);
		if (lies !== 'yearly' || meant || SAID_YEAR.test(said)) return at(day);
		// Easter moves, so it is no day of every year.
		return at(named.on === easter ? null : yearless(day));
	}

	const weekday = tokens
		.map((token) => WEEKDAYS.findIndex((day) => day.test(token)))
		.find((d) => d >= 0);
	if (weekday !== undefined && years === null) {
		const now = new Date(msOf(today)).getUTCDay();
		const back = (now - weekday + 7) % 7 || 7;
		const ahead = (weekday - now + 7) % 7 || 7;
		const forward = NEXT.test(said) || (lies === 'ahead' && !LAST.test(said));
		return at(yearless(shifted(today, forward ? ahead : -back)));
	}
	// After the weekday: *am Samstag zum Geburtstag* was given on Saturday, whoever it is for.
	if (occasion === 'birthday' && birthday)
		return at(occasionDay((y) => real(`${y}-${birthday.slice(-5)}`), said, today, lies, meant));
	return at(null);
}

/** Whether the words name a birthday and no day of their own, so only the recipient's record can date them. */
export function awaitsBirthday(words: string | null, today: string): boolean {
	const { day, month, occasion } = resolveWhen(words, today, 'behind', null);
	return occasion === 'birthday' && day === null && month === null;
}

/** No year is offered whose day lies further ahead than this. */
const FURTHEST_AHEAD = 366;

/** A given gift's day and the days a year before and after it, empty when the words leave no year open. */
export interface GivenDay {
	day: string;
	years: string[];
}

/** The day a gift was given by its words of time: a bare month is its first day, the running one today; no words, and words that name no real day, are today. */
export function givenDay(words: string | null, today: string, birthday: string | null): GivenDay {
	const on = (said: string): string | null => {
		const { day, month } = resolveWhen(said, today, 'behind', birthday);
		const found = day ?? (month === today.slice(0, 7) ? today : month && `${month}-01`);
		return found && isRealCalendarDay(found) ? found : null;
	};
	const day = on(words ?? '');
	if (day === null) return { day: today, years: [] };
	const year = Number(day.slice(0, 4));
	// A year added to the words moves the day only where they leave the year open.
	const days = [year - 1, year, year + 1].flatMap((y) => on(`${words} ${y}`) ?? []);
	const open = new Set(days).size > 1;
	const latest = shifted(today, FURTHEST_AHEAD);
	return { day, years: open ? days.filter((other) => other <= latest) : [] };
}

/** The full date with its weekday: *Thu, 24 December 2026*. */
export function fullDay({ intlLocale }: DateLanguage, day: string): string {
	return new Date(day).toLocaleDateString(intlLocale, {
		timeZone: 'UTC',
		weekday: 'short',
		day: 'numeric',
		month: 'long',
		year: 'numeric'
	});
}

/** How far the day is from today: *in 3 days*, *yesterday*, *a year ago*. */
export function distanceOf(lang: DateLanguage, day: string, today: string): string {
	const ahead = Math.round((msOf(day) - msOf(today)) / DAY_MS);
	if (ahead === 1) return lang.t('common.tomorrow');
	if (ahead > 1) return lang.t('dates.inDays', { days: ahead });
	return sinceLabel(lang, day, today) ?? '';
}

/** The last day of a `YYYY-MM`: something to do *im März* is due when March ends. */
export function endOf(month: string): string {
	const [year = 0, number = 0] = month.split('-').map(Number);
	return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
}
