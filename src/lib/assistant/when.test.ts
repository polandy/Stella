import { describe, expect, it } from 'bun:test';
import { createTranslator } from '../i18n/translate';
import { awaitsBirthday, distanceOf, fullDay, givenDay, resolveWhen, type Lies } from './when';

// Every row of the table in docs/dev/features/2.28-assistant.md §2.28.4, against today = Monday, 21 December 2026.

const TODAY = '2026-12-21';
const day = (words: string | null, lies: Lies = 'behind', today = TODAY, birthday?: string) =>
	resolveWhen(words, today, lies, birthday ?? null).day;

describe('resolveWhen: a relative day or span', () => {
	it.each([
		['heute', '2026-12-21'],
		['today', '2026-12-21'],
		['gestern', '2026-12-20'],
		['yesterday', '2026-12-20'],
		['vorgestern', '2026-12-19'],
		['the day before yesterday', '2026-12-19'],
		['vor drei Tagen', '2026-12-18'],
		['three days ago', '2026-12-18'],
		['vor einer Woche', '2026-12-14'],
		['in two weeks', '2027-01-04'],
		['morgen', '2026-12-22'],
		['übermorgen', '2026-12-23']
	])('counts %p from today', (words, expected) => {
		expect(day(words)).toBe(expected);
	});

	it('crosses the year', () => {
		expect(day('vorgestern', 'behind', '2027-01-01')).toBe('2026-12-30');
		expect(day('in zwei Wochen', 'ahead', '2026-12-31')).toBe('2027-01-14');
	});

	it('wins over an occasion in the same phrase, which is still named', () => {
		expect(resolveWhen('heute zum Geburtstag', TODAY, 'behind', '1995-01-08')).toEqual({
			day: '2026-12-21',
			month: null,
			occasion: 'birthday'
		});
	});
});

describe('resolveWhen: a span counted from a relative day', () => {
	it.each([
		['heute vor einer Woche', '2026-12-14'],
		['today a week ago', '2026-12-14'],
		['gestern vor einer Woche', '2026-12-13'],
		['heute in zwei Wochen', '2027-01-04'],
		['morgen in einer Woche', '2026-12-29'],
		['heute vor zwei Jahren', '2024-12-21'],
		['one year ago yesterday', '2025-12-20']
	])('adds both up for %p', (words, expected) => {
		expect(day(words)).toBe(expected);
	});

	it.each([
		['heute letztes Jahr', '2025-12-21'],
		['today last year', '2025-12-21'],
		['gestern letztes Jahr', '2025-12-20'],
		['heute nächstes Jahr', '2027-12-21']
	])('moves the relative day by the year named in %p', (words, expected) => {
		expect(day(words)).toBe(expected);
	});

	it.each([
		'vor einem halben Jahr zu Weihnachten',
		'half a year ago at Christmas',
		'a year and a half ago at Christmas',
		'two months ago at Christmas',
		'a couple of years ago at Christmas'
	])('names no day for %p, so a gift is dated today', (words) => {
		expect(day(words)).toBeNull();
		expect(givenDay(words, TODAY, null)).toEqual({ day: TODAY, years: [] });
	});

	it.each([
		'vor einem Vierteljahr zu Weihnachten',
		'vor einem viertel Jahr zu Weihnachten',
		'vor einem Dreivierteljahr zu Weihnachten',
		'a quarter of a year ago at Christmas',
		'three quarters of a year ago at Christmas',
		'a quarter year ago at Christmas',
		'a year and a quarter ago at Christmas',
		'vor anderthalb Jahr zu Weihnachten',
		'vor eineinhalb Jahr zu Weihnachten',
		'vor zweieinhalb Wochen zu Weihnachten',
		'vor 1½ Jahr zu Weihnachten',
		'vor einem Jahr und einem halben zu Weihnachten',
		'vor einem Jahr und einem Viertel zu Weihnachten',
		'vor einem Halbjahr zu Weihnachten',
		'vor einer halben Woche zu Weihnachten',
		'vor einem halben Tag zu Weihnachten',
		'vor einer Viertelwoche zu Weihnachten',
		'vor anderthalb Tagen zu Weihnachten',
		'vor zweieinhalb Monaten zu Weihnachten',
		'vor einer Woche und einer halben zu Weihnachten',
		'vor einem Tag und einem halben zu Weihnachten',
		'vor einem Vierteljahrhundert zu Weihnachten',
		'vor 2,5 Wochen zu Weihnachten',
		'half a week ago at Christmas',
		'half of a week ago at Christmas',
		'a week and a half ago at Christmas',
		'a day and a quarter ago at Christmas',
		'two and a half days ago at Christmas',
		'a half day ago at Christmas',
		'a quarter of a century ago at Christmas',
		'1 1/2 weeks ago at Christmas',
		'2.5 weeks ago at Christmas'
	])('names no day for a part of a span, as in %p', (words) => {
		expect(day(words)).toBeNull();
		expect(givenDay(words, TODAY, null)).toEqual({ day: TODAY, years: [] });
	});

	it.each([
		['gestern vor anderthalb Stunden', 'behind', '2026-12-20'],
		['gestern vor einer halben Stunde', 'behind', '2026-12-20'],
		['yesterday, an hour and a half ago', 'behind', '2026-12-20'],
		['gestern vor einem Tag und einer halben Stunde', 'behind', '2026-12-19'],
		['gestern vor einem Tag und einer Viertelstunde', 'behind', '2026-12-19'],
		['gestern vor einem Tag und einem Viertelstündchen', 'behind', '2026-12-19'],
		['morgen für eineinhalb Stunden', 'ahead', '2026-12-22'],
		['morgen für ½ Stunde', 'ahead', '2026-12-22'],
		['gestern um halb drei', 'behind', '2026-12-20'],
		['morgen halbtags', 'ahead', '2026-12-22']
	] as const)('keeps the day beside a part of an hour in %p', (words, lies, expected) => {
		expect(day(words, lies)).toBe(expected);
	});

	it('lets a year written beside a part of a span date it', () => {
		expect(day('Weihnachten 2024, vor einem Vierteljahr')).toBe('2024-12-24');
	});

	it('lets a year written beside a span it cannot count date it', () => {
		expect(day('Weihnachten 2024, vor ein paar Jahren')).toBe('2024-12-24');
		expect(day('am 3.5.24, vor einem halben Jahr')).toBe('2024-05-03');
	});

	it('is today for a span it cannot count', () => {
		for (const words of ['heute vor einem Monat', 'gestern vor ein paar Jahren'])
			expect({ words, day: givenDay(words, TODAY, null).day }).toEqual({ words, day: TODAY });
	});
});

describe('resolveWhen: a year counted from this one', () => {
	it.each([
		['vor zwei Jahren zu Weihnachten', TODAY, '2024-12-24'],
		['Weihnachten vor 2 Jahren', TODAY, '2024-12-24'],
		['two years ago at Christmas', TODAY, '2024-12-24'],
		['vor einem Jahr zu Ostern', TODAY, '2025-04-20'],
		['letztes Jahr zu Weihnachten', '2026-12-27', '2025-12-24'],
		['im letzten Jahr an Weihnachten', '2026-12-27', '2025-12-24'],
		['last year at Christmas', '2026-12-27', '2025-12-24'],
		['vorletztes Jahr zu Weihnachten', '2026-12-27', '2024-12-24'],
		['the year before last at Christmas', TODAY, '2024-12-24'],
		['nächstes Jahr zu Weihnachten', TODAY, '2027-12-24'],
		['in zwei Jahren zu Weihnachten', TODAY, '2028-12-24'],
		['letztes Jahr am 14.11.', TODAY, '2025-11-14'],
		['letztes Jahr am 3. Mai', TODAY, '2025-05-03']
	])('dates %p, written on %p, in that year', (words, today, expected) => {
		expect(day(words, 'behind', today)).toBe(expected);
	});

	it('holds for a birthday and a bare month', () => {
		expect(day('vor zwei Jahren zum Geburtstag', 'behind', TODAY, '1995-01-08')).toBe('2024-01-08');
		expect(resolveWhen('letztes Jahr im März', TODAY, 'behind', null).month).toBe('2025-03');
	});

	it('reads 29 February a year back as the 28th', () => {
		expect(day('heute vor einem Jahr', 'behind', '2028-02-29')).toBe('2027-02-28');
	});

	it('leaves no year open', () => {
		expect(givenDay('letztes Jahr zu Weihnachten', '2026-12-27', null)).toEqual({
			day: '2025-12-24',
			years: []
		});
	});

	it('names no day without one, or without a number of years', () => {
		for (const words of [
			'letztes Jahr',
			'vor zwei Jahren',
			'vor vielen Jahren zu Weihnachten',
			'letztes Jahr am Freitag'
		])
			expect({ words, day: day(words) }).toEqual({ words, day: null });
	});

	it('is not taken from a last wedding anniversary', () => {
		expect(day('am letzten Jahrestag, 14.11.')).toBe('2026-11-14');
	});
});

describe('resolveWhen: a year, letzte and nächste', () => {
	it('takes the year said', () => {
		expect(day('Weihnachten 2024')).toBe('2024-12-24');
		expect(day('am 3.5.2025')).toBe('2025-05-03');
		expect(day('3. Mai 2025')).toBe('2025-05-03');
		expect(day('2025-05-03')).toBe('2025-05-03');
	});

	it('takes the last occasion before today and the next one after it', () => {
		expect(day('letzte Weihnachten')).toBe('2025-12-24');
		expect(day('last Christmas')).toBe('2025-12-24');
		expect(day('nächste Weihnachten')).toBe('2026-12-24');
		expect(day('letzte Weihnachten', 'behind', '2026-12-24')).toBe('2025-12-24');
		expect(day('nächste Weihnachten', 'behind', '2026-12-24')).toBe('2027-12-24');
	});
});

describe('resolveWhen: a named occasion', () => {
	it.each([
		['2026-12-21', '2026-12-24'],
		['2027-03-03', '2026-12-24'],
		['2027-08-01', '2027-12-24'],
		['2026-12-24', '2026-12-24'],
		['2027-01-02', '2026-12-24']
	])('is the Christmas nearest to %p, before or after', (today, expected) => {
		for (const words of ['zu Weihnachten', 'for Christmas', 'an Heiligabend'])
			expect(resolveWhen(words, today, 'behind', null)).toEqual({
				day: expected,
				month: null,
				occasion: 'christmas'
			});
	});

	it('is the 25th only when the words say the day', () => {
		expect(day('am Weihnachtstag')).toBe('2026-12-25');
		expect(day('on Christmas Day')).toBe('2026-12-25');
	});

	it.each([
		'am zweiten Weihnachtstag',
		'zweiter Weihnachtstag',
		'am 2. Weihnachtstag',
		'am zweiten Weihnachtsfeiertag',
		'2. Weihnachtsfeiertag',
		'on the second Christmas Day',
		'2nd Christmas Day',
		'on the second day of Christmas'
	])('takes %p as the 26th', (words) => {
		expect(resolveWhen(words, TODAY, 'behind', null)).toEqual({
			day: '2026-12-26',
			month: null,
			occasion: 'christmas'
		});
	});

	it.each([
		'am Weihnachtsfeiertag',
		'am ersten Weihnachtsfeiertag',
		'1. Weihnachtsfeiertag',
		'am 12. Weihnachtstag'
	])('takes %p as the 25th', (words) => {
		expect(resolveWhen(words, TODAY, 'behind', null)).toEqual({
			day: '2026-12-25',
			month: null,
			occasion: 'christmas'
		});
	});

	it.each([
		'Heiligabend',
		'Heiliger Abend',
		'am Heiligen Abend',
		'ein Heiliger Abend',
		'am Heiligenabend',
		'on Christmas Eve'
	])('takes %p as Christmas Eve, a Christmas', (words) => {
		expect(resolveWhen(words, TODAY, 'behind', null)).toEqual({
			day: '2026-12-24',
			month: null,
			occasion: 'christmas'
		});
	});

	it('counts the year said with the second day', () => {
		expect(day('letztes Jahr am zweiten Weihnachtstag')).toBe('2025-12-26');
	});

	it('knows Easter, New Year and St Nicholas', () => {
		expect(day('zu Ostern', 'behind', '2027-04-10')).toBe('2027-03-28');
		expect(day('at Easter', 'behind', '2026-04-01')).toBe('2026-04-05');
		expect(day('zum Nikolaus')).toBe('2026-12-06');
		expect(day('zu Neujahr')).toBe('2027-01-01');
		expect(day('an Silvester')).toBe('2026-12-31');
	});

	it('is the person’s birthday nearest to today, across the year', () => {
		expect(day('zum Geburtstag', 'behind', TODAY, '1987-12-20')).toBe('2026-12-20');
		expect(day('zum Geburtstag', 'behind', TODAY, '1995-01-08')).toBe('2027-01-08');
		expect(day('for her birthday', 'behind', TODAY, '--01-08')).toBe('2027-01-08');
	});

	it('names a birthday without a day while the person’s is not known', () => {
		expect(resolveWhen('zum Geburtstag', TODAY, 'behind', null)).toEqual({
			day: null,
			month: null,
			occasion: 'birthday'
		});
	});

	it('is the next one, never one gone by, for a thing still to do', () => {
		expect(day('für Weihnachten', 'ahead', '2027-03-03')).toBe('2027-12-24');
		expect(day('für Weihnachten', 'ahead', '2026-12-24')).toBe('2026-12-24');
	});
});

describe('resolveWhen: a day and month, a bare month', () => {
	it('is the last one for a thing that happened, today included', () => {
		expect(day('am 14.11.')).toBe('2026-11-14');
		expect(day('am 21. Dezember')).toBe('2026-12-21');
		expect(day('on 22 December')).toBe('2025-12-22');
		expect(resolveWhen('im November', TODAY, 'behind', null).month).toBe('2026-11');
		expect(resolveWhen('im März', '2027-01-02', 'behind', null).month).toBe('2026-03');
	});

	it('is the next one for a to-do or an outing, today included', () => {
		expect(day('am 5. Januar', 'ahead')).toBe('2027-01-05');
		expect(day('am 21.12.', 'ahead')).toBe('2026-12-21');
		expect(resolveWhen('im März', TODAY, 'ahead', null)).toEqual({
			day: null,
			month: '2027-03',
			occasion: null
		});
	});

	it('keeps a yearly day without a year', () => {
		expect(day('12. September', 'yearly')).toBe('--09-12');
		expect(day('12. September 2009', 'yearly')).toBe('2009-09-12');
	});

	it('drops the year Stella would have added to a yearly day, but keeps one that is said', () => {
		expect(day('heute', 'yearly')).toBe('--12-21');
		expect(day('gestern', 'yearly')).toBe('--12-20');
		expect(day('letzten Samstag', 'yearly')).toBe('--12-19');
		expect(day('an Weihnachten', 'yearly')).toBe('--12-24');
		expect(day('Weihnachten 2019', 'yearly')).toBe('2019-12-24');
		// Easter is another day every year.
		expect(day('an Ostern', 'yearly')).toBeNull();
	});

	it('reads 29 February as the 28th in a year without one', () => {
		expect(day('am 29. Februar', 'behind', '2027-03-10')).toBe('2027-02-28');
		expect(day('am 29.2.', 'behind', '2028-03-10')).toBe('2028-02-29');
		expect(day('zum Geburtstag', 'behind', '2027-03-10', '2012-02-29')).toBe('2027-02-28');
	});
});

describe('resolveWhen: a weekday', () => {
	it('is the last one before today, or the next one after it for a thing to do', () => {
		expect(day('am Freitag')).toBe('2026-12-18');
		expect(day('bis Freitag', 'ahead')).toBe('2026-12-25');
		// Today is a Monday: a Monday is a week away on either side.
		expect(day('am Montag')).toBe('2026-12-14');
		expect(day('am Montag', 'ahead')).toBe('2026-12-28');
	});

	it('follows letzten and nächsten first', () => {
		expect(day('nächsten Freitag')).toBe('2026-12-25');
		expect(day('letzten Samstag', 'ahead')).toBe('2026-12-19');
	});
});

describe('resolveWhen: nothing to resolve', () => {
	it.each([null, '', '  ', 'irgendwann', 'neulich beim Kaffee'])('names no day for %p', (words) => {
		expect(resolveWhen(words, TODAY, 'behind', null)).toEqual({
			day: null,
			month: null,
			occasion: null
		});
	});
});

describe('givenDay', () => {
	const given = (words: string, today = TODAY, birthday: string | null = null) =>
		givenDay(words, today, birthday);

	it('offers the year found, the one before and the one after for an occasion', () => {
		expect(given('zu Weihnachten')).toEqual({
			day: '2026-12-24',
			years: ['2025-12-24', '2026-12-24']
		});
		expect(given('zu Weihnachten', '2027-03-03')).toEqual({
			day: '2026-12-24',
			years: ['2025-12-24', '2026-12-24', '2027-12-24']
		});
	});

	it('leaves out a day more than 366 days ahead, and keeps one exactly that far', () => {
		// 24 December 2028 is 366 days after 24 December 2027, 2028 being a leap year.
		expect(given('zu Weihnachten', '2027-12-24').years).toEqual([
			'2026-12-24',
			'2027-12-24',
			'2028-12-24'
		]);
		expect(given('zu Weihnachten', '2027-12-23').years).toEqual(['2026-12-24', '2027-12-24']);
	});

	it('offers years for a day without a year, a birthday and a movable feast, each on its own day', () => {
		expect(given('am 14.11.').years).toEqual(['2025-11-14', '2026-11-14', '2027-11-14']);
		expect(given('zum Geburtstag', TODAY, '1995-01-08').years).toEqual([
			'2026-01-08',
			'2027-01-08'
		]);
		expect(given('zu Ostern', '2027-04-10').years).toEqual(['2026-04-05', '2027-03-28']);
		expect(given('am 29. Februar', '2028-03-10').years).toEqual([
			'2027-02-28',
			'2028-02-29',
			'2029-02-28'
		]);
	});

	it('offers none where no year is open: a relative day, a weekday, a year said', () => {
		for (const words of ['gestern', 'heute zum Geburtstag', 'am Freitag', '3.5.2025'])
			expect({ words, years: given(words, TODAY, '1995-01-08').years }).toEqual({
				words,
				years: []
			});
		expect(given('Weihnachten 2024')).toEqual({ day: '2024-12-24', years: [] });
	});

	it('is today, without years, for words that do not resolve and a birthday not known', () => {
		for (const words of ['irgendwann', '', 'zum Geburtstag', 'am 45.13.', '31. Februar'])
			expect({ words, ...given(words) }).toEqual({ words, day: TODAY, years: [] });
	});

	it('dates a bare month on its first day, the month that is running today', () => {
		expect(given('im November')).toEqual({
			day: '2026-11-01',
			years: ['2025-11-01', '2026-11-01', '2027-11-01']
		});
		expect(given('im Dezember')).toEqual({
			day: TODAY,
			years: ['2025-12-01', TODAY, '2027-12-01']
		});
	});
});

describe('a weekday beside a birthday', () => {
	// A known and a candidate recipient are dated with their birthday, a searched one waits for it.
	it('dates the gift on the weekday for every kind of recipient', () => {
		for (const words of [
			'am Samstag zum Geburtstag',
			'on Saturday for the birthday',
			'am Samstag zum Geburtstag 2024'
		]) {
			for (const birthday of [null, '1995-01-08', '--12-19'])
				expect({ words, birthday, ...givenDay(words, TODAY, birthday) }).toEqual({
					words,
					birthday,
					day: '2026-12-19',
					years: []
				});
			expect(awaitsBirthday(words, TODAY)).toBe(false);
		}
	});

	it('leaves the day to the birthday where a year is counted', () => {
		const words = 'letztes Jahr am Samstag zum Geburtstag';
		expect(givenDay(words, TODAY, '1995-01-08').day).toBe('2025-01-08');
		expect(awaitsBirthday(words, TODAY)).toBe(true);
	});
});

describe('awaitsBirthday', () => {
	it('is so only where the words name a birthday and no day of their own', () => {
		const waits = (words: string | null) => awaitsBirthday(words, TODAY);
		expect(['zum Geburtstag', 'for her birthday', 'zum Geburtstag 2024'].map(waits)).toEqual([
			true,
			true,
			true
		]);
		expect(
			[null, '', 'heute zum Geburtstag', 'im März zum Geburtstag', 'zu Weihnachten'].map(waits)
		).toEqual([false, false, false, false, false]);
	});
});

describe('how a proposed day reads', () => {
	const en = { t: createTranslator('en'), intlLocale: 'en-GB' };
	const de = { t: createTranslator('de'), intlLocale: 'de-DE' };

	it('is the full date with its weekday', () => {
		expect(fullDay(en, '2026-12-24')).toMatch(/^Thu,? 24 December 2026$/);
		expect(fullDay(de, '2026-12-24')).toBe('Do., 24. Dezember 2026');
	});

	it('says how far off it is, on either side of today', () => {
		expect(
			['2026-12-24', '2026-12-22', TODAY, '2026-12-20', '2026-12-18', '2025-12-24'].map((on) =>
				distanceOf(en, on, TODAY)
			)
		).toEqual(['in 3 days', 'tomorrow', 'today', 'yesterday', '3 days ago', '12 months ago']);
		expect(distanceOf(de, '2026-12-24', TODAY)).toBe('in 3 Tagen');
	});
});
